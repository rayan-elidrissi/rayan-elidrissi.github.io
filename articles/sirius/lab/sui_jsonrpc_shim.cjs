/**
 * Recent Sui nodes no longer answer JSON-RPC, the interface the hackathon version of SIRIUS uses.
 * This local server translates the few calls it makes into gRPC, so its code can be tested unchanged.
 *
 *   NODE_PATH=<Backend>/node_modules node sui_jsonrpc_shim.cjs [gRPC port, 9001] [JSON-RPC port, 9000]
 *
 * It decides nothing: every read, simulation and execution is done by the node, and
 * execution errors carry the node's own description.
 */
const http = require('http');
const { SuiGrpcClient } = require('@mysten/sui/grpc');
const { TransactionDataBuilder } = require('@mysten/sui/transactions');
const { normalizeSuiAddress } = require('@mysten/sui/utils');

const [from = 9001, to = 9000] = process.argv.slice(2).map(Number);
const node = new SuiGrpcClient({ network: 'localnet', baseUrl: `http://127.0.0.1:${from}` });
const bytes = b64 => Uint8Array.from(Buffer.from(b64, 'base64'));
const TX = ['digest', 'effects'];
const BYTE_FIELDS = ['head', 'parent', 'manifest_blob_id', 'merkle_root', 'sealed_rmk_blob_id'];

const plain = v => {
  switch (v.kind.oneofKind) {
    case 'structValue': return Object.fromEntries(Object.entries(v.kind.structValue.fields).map(([k, x]) => [k, plain(x)]));
    case 'listValue': return v.kind.listValue.values.map(plain);
    case 'nullValue': return null;
    default: return v.kind[v.kind.oneofKind];
  }
};

async function getObject(id, options = {}) {
  let object;
  try {
    ({ response: { object } } = await node.ledgerService.getObject({
      objectId: normalizeSuiAddress(id),
      readMask: { paths: ['object_id', 'version', 'digest', 'owner', 'object_type', 'json'] },
    }));
  } catch (e) {
    if (e.code === 'NOT_FOUND') return { error: { code: 'notExists', object_id: id } };
    throw e;
  }
  const data = { objectId: object.objectId, version: String(object.version), digest: object.digest, type: object.objectType };
  if (options?.showOwner) data.owner = object.owner.kind === 3 ? { Shared: { initial_shared_version: String(object.owner.version) } } : { AddressOwner: object.owner.address };
  if (options?.showContent && object.json) {
    const fields = plain(object.json);
    for (const k of BYTE_FIELDS) if (typeof fields[k] === 'string') fields[k] = [...Buffer.from(fields[k], 'base64')]; // JSON-RPC gave number arrays
    data.content = { dataType: 'moveObject', type: object.objectType, fields };
  }
  return { data };
}

function block(tx) {
  const { status, gasUsed, changedObjects } = tx.effects;
  const error = status.success ? undefined : status.error.description;
  const gas = Object.fromEntries(['computationCost', 'storageCost', 'storageRebate', 'nonRefundableStorageFee'].map(k => [k, String(gasUsed[k] ?? 0n)]));
  return {
    digest: tx.digest,
    effects: { messageVersion: 'v1', status: status.success ? { status: 'success' } : { status: 'failure', error }, gasUsed: gas, transactionDigest: tx.digest },
    objectChanges: changedObjects
      .filter(c => c.idOperation === 2) // CREATED
      .map(c => (c.objectType === 'package' ? { type: 'published', packageId: c.objectId } : { type: 'created', objectId: c.objectId, objectType: c.objectType })),
  };
}

const simulate = (data, checks) =>
  node.transactionExecutionService.simulateTransaction({
    transaction: { bcs: { value: data }, signatures: [] },
    checks,
    readMask: { paths: ['transaction.digest', 'transaction.effects', 'command_outputs'] },
  }).response;

const SCALARS = { 1: 'Address', 2: 'Bool', 3: 'U8', 4: 'U16', 5: 'U32', 6: 'U64', 7: 'U128', 8: 'U256' };
function signature(body) {
  if (SCALARS[body.type]) return SCALARS[body.type];
  if (body.type === 9) return { Vector: signature(body.typeParameterInstantiation[0]) };
  const [address, module, name] = body.typeName.split('::');
  return { Struct: { address: address.replace(/^0x0+(?=.)/, '0x'), module, name, typeArguments: body.typeParameterInstantiation.map(signature) } };
}

const methods = {
  sui_getObject: getObject,
  sui_multiGetObjects: (ids, options) => Promise.all(ids.map(id => getObject(id, options))),
  suix_getReferenceGasPrice: async () => (await node.core.getReferenceGasPrice()).referenceGasPrice,
  suix_getBalance: async owner => ({ coinType: '0x2::sui::SUI', totalBalance: (await node.core.getBalance({ address: owner, coinType: '0x2::sui::SUI' })).balance.balance }),
  suix_getCoins: async owner => {
    const { objects } = await node.core.getCoins({ address: owner, coinType: '0x2::sui::SUI' });
    return { data: objects.map(c => ({ coinType: '0x2::sui::SUI', coinObjectId: c.id, version: c.version, digest: c.digest, balance: c.balance })), hasNextPage: false };
  },
  sui_getNormalizedMoveFunction: async (packageId, moduleName, name) => {
    const { function: f } = (await node.movePackageService.getFunction({ packageId, moduleName, name })).response;
    const parameters = f.parameters.map(p => {
      const type = signature(p.body);
      return p.reference === 1 ? { Reference: type } : p.reference === 2 ? { MutableReference: type } : type;
    });
    return { visibility: 'Public', isEntry: false, typeParameters: [], parameters, return: [] };
  },
  sui_dryRunTransactionBlock: async data => block((await simulate(bytes(data))).transaction),
  sui_devInspectTransactionBlock: async (sender, kind) => {
    const tx = TransactionDataBuilder.fromKindBytes(bytes(kind));
    tx.sender = sender;
    tx.gasConfig = { owner: sender, payment: [], price: '1000', budget: '50000000000' };
    const { transaction, commandOutputs } = await simulate(tx.build(), 1);
    return { ...block(transaction), results: commandOutputs.map(c => ({ returnValues: c.returnValues.map(r => [[...r.value.value], r.value.name]) })) };
  },
  sui_executeTransactionBlock: async (data, signatures) => {
    const { response } = await node.transactionExecutionService.executeTransaction({
      transaction: { bcs: { value: bytes(data) } },
      signatures: [signatures].flat().map(s => ({ bcs: { value: bytes(s) }, signature: { oneofKind: undefined } })),
      readMask: { paths: TX },
    });
    return block(response.transaction);
  },
  sui_getTransactionBlock: async digest => block((await node.ledgerService.getTransaction({ digest, readMask: { paths: TX } })).response.transaction),
  'rpc.discover': async () => ({ info: { version: (await node.ledgerService.getServiceInfo({})).response.server } }),
};

http.createServer(async (req, res) => {
  let body = '';
  for await (const part of req) body += part;
  const { id, method, params } = JSON.parse(body);
  let answer;
  try {
    if (!methods[method]) throw new Error(`not translated: ${method}`);
    answer = { result: await methods[method](...params) };
  } catch (e) {
    if (process.env.DEBUG) console.log(method, e.stack);
    answer = { error: { code: -32000, message: decodeURIComponent(e.message) } };
  }
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ jsonrpc: '2.0', id, ...answer }));
}).listen(to, '127.0.0.1', () => console.log(`JSON-RPC on ${to}, gRPC on ${from}`));
