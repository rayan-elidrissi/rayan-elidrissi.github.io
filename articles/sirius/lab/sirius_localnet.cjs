/**
 * SIRIUS on a private Sui network that runs the real Move contract.
 *
 *   NODE_PATH=<Backend>/node_modules SUI_PACKAGE_ID=0x... node sirius_localnet.cjs <Backend/src> <out.json> <part>
 *
 * Parts, which can run side by side: the 20 orders, as {shared|separate}-{estimate|fixed}, then races and cost.
 *
 * The hackathon code still speaks JSON-RPC: start the node on 9001 with sui_jsonrpc_shim.cjs in front,
 * and set SUI_GRPC_URL=http://127.0.0.1:9001. The migrated code needs neither.
 *
 * Real: the Sui node, sirius.move, the transactions and their signatures, and the TypeScript
 * use cases, chain service, encryption and staging repository found in <Backend/src>.
 * Faked: Walrus and Seal (in memory), SQLite, and the wallet window (it signs without asking).
 */
process.env.SUI_NETWORK = 'localnet';
process.env.TS_NODE_COMPILER_OPTIONS = '{"module":"commonjs","target":"ES2020","esModuleInterop":true,"moduleResolution":"node"}';
process.env.TS_NODE_SKIP_PROJECT = 'true';
require('ts-node/register/transpile-only');
const fs = require('fs');
const path = require('path');
const { Transaction, TransactionDataBuilder } = require('@mysten/sui/transactions');
const { node, fields, shared, recorded, failure, newPerson, sign: signAsWallet } = require('./sui_wallet.cjs');

const [src, out, part = 'shared-estimate'] = process.argv.slice(2);
const load = file => require(path.resolve(src, file));
const { UploadFilesUseCase } = load('application/usecases/UploadFilesUseCase');
const { CommitUseCase } = load('application/usecases/CommitUseCase');
const { CloneUseCase } = load('application/usecases/CloneUseCase');
const { SuiChainService } = load('infrastructure/blockchain/SuiChainService');
const { EncryptionService } = load('infrastructure/crypto/EncryptionService');
const { LocalRepoIndexRepository } = load('infrastructure/repositories/LocalRepoIndexRepository');

const say = console.log.bind(console);
console.log = console.warn = console.error = () => undefined; // the services are talkative
const address = keys => keys.getPublicKey().toSuiAddress();
const PUSH_BUDGET = 50_000_000;

/** What useWallet.ts does: rebuild the call from the JSON, set the sender, sign. */
async function sign(keys, prepared, estimateGas) {
  const call = JSON.parse(Buffer.from(prepared.transactionBytes, 'base64').toString());
  const tx = new Transaction();
  const args = [];
  for (const { kind, value } of call.arguments)
    args.push(kind === 'object' ? tx.object(await shared(value)) : kind === 'address' ? tx.pure.address(value) : tx.pure.vector(kind.slice(7, -1), value));
  tx.moveCall({ target: call.target, arguments: args });
  try {
    // Without a budget the wallet simulates the call first, and a stale parent already fails there.
    return await signAsWallet(tx, keys, estimateGas ? undefined : PUSH_BUDGET);
  } catch (error) {
    throw Object.assign(error, { where: 'wallet' });
  }
}

function fakeStorage() {
  const blobs = new Map();
  let n = 0;
  return {
    blobs,
    walrus: {
      uploadBuffer: async data => {
        const blobId = `blob${++n}`;
        blobs.set(blobId, data);
        return { blobId };
      },
      downloadBlob: async id => {
        if (!blobs.has(id)) throw new Error(`Blob not found: "${id}"`);
        return blobs.get(id);
      },
    },
    seal: { sealKey: async key => ({ sealedBlob: key }), unsealKey: async key => ({ key }) },
  };
}

function fakePrisma() {
  const rows = [];
  let n = 0;
  const matches = (row, where) =>
    Object.entries(where).every(([k, v]) => (k === 'OR' ? v.some(w => matches(row, w)) : (row[k] ?? null) === v));
  return {
    localManifestEntry: {
      create: async ({ data }) => {
        const row = { ...data, id: `row${++n}`, createdAt: new Date() };
        rows.push(row);
        return row;
      },
      findMany: async ({ where }) => rows.filter(r => matches(r, where)),
      delete: async ({ where }) => rows.splice(rows.findIndex(r => r.id === where.id), 1)[0],
      deleteMany: async ({ where }) => {
        for (let i = rows.length - 1; i >= 0; i--) if (matches(rows[i], where)) rows.splice(i, 1);
      },
    },
    localCommitCache: { create: async ({ data }) => data },
  };
}

/** A repository on the network, written to by `people`. */
async function createWorld(people, sharedServer, estimateGas) {
  const { blobs, walrus, seal } = fakeStorage();
  const server = () => {
    const chain = new SuiChainService();
    const encryption = new EncryptionService();
    const staging = new LocalRepoIndexRepository(fakePrisma());
    return {
      chain,
      staging,
      upload: new UploadFilesUseCase(walrus, seal, chain, encryption, staging),
      commit: new CommitUseCase(walrus, chain, staging, seal, encryption, {}),
      clone: new CloneUseCase(walrus, chain, seal, encryption),
    };
  };
  const first = server();
  const servers = new Map(people.map((p, i) => [p, sharedServer || i === 0 ? first : server()]));
  const [owner, ...others] = people;
  const created = await first.chain.prepareCreateRepo({
    ownerAddress: address(owner),
    sealedRmkBlobId: 'key',
    initialWriters: others.map(address),
  });
  const signed = await sign(owner, created, true);
  const { repoObjectId, transactionHash } = await first.chain.executeCreateRepo({
    transactionBytes: signed.bytes,
    signature: signed.signature,
    signerAddress: address(owner),
  });
  await recorded(transactionHash);
  const send = async (p, prepared, { bytes, signature }) => {
    let result;
    try {
      result = await servers.get(p).commit.executeSignedTransaction(
        repoObjectId, prepared.parentCommitId, prepared.manifestBlobId, prepared.merkleRoot,
        bytes, signature, p.getPublicKey().toSuiPublicKey(), address(p)
      );
    } catch (error) {
      // A transaction refused by the contract still ran and paid gas. Wait for it, and say what the chain recorded.
      const digest = TransactionDataBuilder.getDigestFromBytes(Buffer.from(bytes, 'base64'));
      const failed = failure(await recorded(digest, 5000));
      if (failed) Object.assign(error, { where: 'contract', chain: failed });
      throw error;
    }
    if (!world.hurried) await recorded(result.transactionHash);
    return result;
  };
  const world = {
    stage: (p, filename, text) =>
      servers.get(p).upload.execute({
        repoObjectId,
        file: { buffer: Buffer.from(text), filename, mimeType: 'text/plain', size: text.length },
        callerAddress: address(p),
      }),
    prepare: p => servers.get(p).commit.execute({ repoObjectId, authorAddress: address(p) }),
    sign: (p, prepared) => sign(p, prepared, estimateGas),
    send,
    push: async (p, prepared) => send(p, prepared, await sign(p, prepared, estimateGas)),
    commit: async p => world.push(p, await world.prepare(p)),
    staged: async p => (await servers.get(p).staging.getStagedEntries(repoObjectId, address(p))).map(e => e.filename),
    /** Files of the manifest that the head on the chain points to, read without the SIRIUS code. */
    listed: async () => {
      const bytes = b64 => Buffer.from(b64, 'base64');
      const head = bytes((await fields(repoObjectId)).head).toString('hex');
      const manifest = bytes((await fields('0x' + head)).manifest_blob_id).toString();
      return [...new Set(JSON.parse(blobs.get(manifest).toString()).entries.map(e => e.filename))].sort().join();
    },
    head: () => first.chain.getHeadCommitId(repoObjectId),
    clone: async () => {
      const { files } = await first.clone.execute({ repoObjectId, callerAddress: address(owner) });
      return Object.fromEntries(files.map(f => [f.filename, f.plaintext.toString()]));
    },
  };
  return world;
}

const merge = (x, y) =>
  !x.length || !y.length ? [[...x, ...y]] : [...merge(x.slice(1), y).map(r => [x[0], ...r]), ...merge(x, y.slice(1)).map(r => [y[0], ...r])];
const ORDERS = merge(['A stage', 'A prepare', 'A push'], ['B stage', 'B prepare', 'B push']);

async function play([alice, bob], sharedServer, estimateGas, order, bobFile, errors) {
  const world = await createWorld([alice, bob], sharedServer, estimateGas);
  for (const name of ['a', 'b', 'c']) await world.stage(alice, name, `${name}1`);
  await world.commit(alice);
  const prepared = {}, accepted = [], refusals = [];
  for (const step of order) {
    const [who, action] = step.split(' ');
    const person = who === 'A' ? alice : bob;
    try {
      if (action === 'stage') await world.stage(person, who === 'A' ? 'a' : bobFile, `edit ${who}`);
      if (action === 'prepare') prepared[who] = await world.prepare(person);
      if (action === 'push' && prepared[who]) {
        await world.push(person, prepared[who]);
        accepted.push(who);
      }
    } catch (error) {
      refusals.push(error);
      errors.add(`${action}: ${error.where ?? 'server'}: ${error.message}${error.chain ? ` | chain: ${error.chain}` : ''}`.replace(/0x[0-9a-f]{20,}/g, '0x..').replace(/[0-9a-f]{64}/g, '..').slice(0, 330));
    }
  }
  const unseen = accepted.length === 2 && order.indexOf(`${accepted[1]} stage`) < order.indexOf(`${accepted[0]} push`);
  let erased = false;
  for (const [who, person, file] of [['A', alice, 'a'], ['B', bob, bobFile]])
    if (!accepted.includes(who) && !(await world.staged(person)).includes(file)) erased = true;
  return {
    orders: 1,
    silent_overwrite: +(unseen && bobFile === 'a'),
    staged_edit_erased: +erased,
    files_missing: +((await world.listed()) !== 'a,b,c'),
    orders_with_refusal: +(refusals.length > 0),
    refused_naming_a_file: refusals.filter(e => e.paths?.length).length,
    refused_in_wallet: refusals.filter(e => e.where === 'wallet').length,
    refused_by_contract: refusals.filter(e => e.where === 'contract').length,
    refused_by_contract_and_reported_as_409: refusals.filter(e => e.where === 'contract' && e.statusCode === 409).length,
    other_error: refusals.filter(e => !e.where && !e.paths).length,
    both_accepted: +(accepted.length === 2),
  };
}

/** Everyone prepares and signs on the same head, then all transactions leave at once. */
async function race(people, firstCommit) {
  const world = await createWorld(people, false, false);
  if (!firstCommit) {
    await world.stage(people[0], 'base', 'x');
    await world.commit(people[0]);
  }
  const ready = [];
  for (const [i, p] of people.entries()) {
    await world.stage(p, `file${i}`, `by ${i}`);
    const prepared = await world.prepare(p);
    ready.push([p, prepared, await world.sign(p, prepared)]);
  }
  const results = await Promise.allSettled(ready.map(args => world.send(...args)));
  const lost = results.filter(r => r.status === 'rejected').map(r => r.reason);
  // Those refused try again one after the other. Nothing may be missing in the end.
  for (const [i, p] of people.entries()) if (results[i].status === 'rejected') await world.commit(p).catch(() => undefined);
  const expected = [...(firstCommit ? [] : ['base']), ...people.map((_, i) => `file${i}`)].sort().join();
  return {
    rounds: 1,
    people: people.length,
    exactly_one_accepted: +(results.filter(r => r.status === 'fulfilled').length === 1),
    refused: lost.length,
    refused_as_409: lost.filter(e => e.statusCode === 409).length,
    all_files_present_after_retry: +((await world.listed()) === expected),
    messages: [...new Set(lost.map(e => e.message.replace(/0x[0-9a-f]{20,}/g, '0x..').slice(0, 300)))],
  };
}

const add = (total, one) => {
  for (const [k, v] of Object.entries(one)) total[k] = Array.isArray(v) ? [...new Set([...(total[k] ?? []), ...v])] : k === 'people' ? v : (total[k] ?? 0) + v;
  return total;
};
/** Runs jobs on several groups of people at once. Each group owns its coins, so groups do not disturb each other. */
async function spread(groups, jobs) {
  const results = [];
  let next = 0;
  await Promise.all(groups.map(async group => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await jobs[i](group);
    }
  }));
  return results;
}

(async () => {
  const t0 = Date.now();
  const groups = await Promise.all([...Array(4)].map(async () => { const g = []; for (let i = 0; i < (part === 'races' ? 5 : 2); i++) g.push(await newPerson()); return g; }));
  const report = { sui: (await node.ledgerService.getServiceInfo({})).response.server, interleavings: {}, races: {}, errors: {} };
  const [servers, gas] = part.split('-');
  if (gas) for (const shared of [servers === 'shared']) for (const estimate of [gas === 'estimate']) for (const bobFile of ['a', 'b']) {
    const errors = new Set();
    const name = `${shared ? 'one shared server' : 'one server each'}, ${bobFile === 'a' ? 'same file' : 'different files'}, ${estimate ? 'wallet estimates gas' : 'fixed gas budget'}`;
    const all = await spread(groups, ORDERS.slice(0, +(process.env.ORDERS ?? 20)).map(order => g => play(g, shared, estimate, order, bobFile, errors)));
    report.interleavings[name] = all.reduce(add, {});
    report.errors[name] = [...errors];
    say(name, JSON.stringify(report.interleavings[name]), ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  }
  if (part === 'races') for (const [name, people, first, rounds] of [['two people', 2, false, 40], ['five people', 5, false, 40], ['two people, first commit', 2, true, 20]]) {
    const all = await spread(groups, [...Array(rounds)].map(() => g => race(g.slice(0, people), first)));
    report.races[name] = all.reduce(add, {});
    say(name, JSON.stringify(report.races[name]), ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  }
  if (part === 'cost') {
  // One real commit: the round trip through the clone, its cost, and its delay on this machine.
  const world = await createWorld(groups[0].slice(0, 2), false, true);
  for (const name of ['a', 'b', 'c']) await world.stage(groups[0][0], name, `${name}1`);
  await world.commit(groups[0][0]);
  const delays = [], costs = [];
  for (let i = 0; i < 30; i++) {
    await world.stage(groups[0][0], 'a', `version ${i}`);
    const prepared = await world.prepare(groups[0][0]);
    const signed = await world.sign(groups[0][0], prepared);
    const start = performance.now();
    const { transactionHash } = await world.send(groups[0][0], prepared, signed);
    delays.push(performance.now() - start);
    const g = (await recorded(transactionHash)).gasUsed;
    costs.push({ computation: Number(g.computationCost), storage: Number(g.storageCost), rebate: Number(g.storageRebate), net: Number(g.computationCost) + Number(g.storageCost) - Number(g.storageRebate) });
  }
  const median = xs => [...xs].sort((a, b) => a - b)[xs.length >> 1];
  try { report.clone_reads_back = (await world.clone()).a === 'version 29'; } catch (e) { report.clone_reads_back = e.message; }
  report.gas_mist = Object.fromEntries(Object.keys(costs[0]).map(k => [k, median(costs.map(c => c[k]))]));
  report.delay_ms_this_machine = { median: Math.round(median(delays)), max: Math.round(Math.max(...delays)) };
  }
  if (part === 'cost') {
    // Read straight after publishing, without waiting: does the server see its own commit?
    const world = await createWorld(groups[1].slice(0, 2), true, true);
    world.hurried = true;
    let stale = 0, failed = 0;
    for (let i = 0; i < 30; i++) {
      try {
        await world.stage(groups[1][0], 'a', `version ${i}`);
        const { commitObjectId } = await world.commit(groups[1][0]);
        if ((await world.head()) !== commitObjectId.slice(2)) stale++;
      } catch (e) { failed++; report.hurried_error = e.message; }
    }
    report.read_straight_after_commit = { commits: 30, stale, failed };
  }
  report.seconds = Math.round((Date.now() - t0) / 1000);
  fs.writeFileSync(out, JSON.stringify(report, null, 1));
  say(JSON.stringify({ ...report, interleavings: undefined }, null, 1));
  process.exit(0);
})().catch(e => { say('FAILED', e.stack); process.exit(1); });
