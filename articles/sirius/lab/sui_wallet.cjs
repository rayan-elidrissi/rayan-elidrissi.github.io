/** Test wallet and observer for a private Sui network, over gRPC. Independent of the SIRIUS code. */
const { SuiGrpcClient } = require('@mysten/sui/grpc');
const { Inputs } = require('@mysten/sui/transactions');
const { Ed25519Keypair } = require('@mysten/sui/keypairs/ed25519');
const { requestSuiFromFaucetV2, getFaucetHost } = require('@mysten/sui/faucet');

const SUI = '0x2::sui::SUI';
const node = new SuiGrpcClient({ network: 'localnet', baseUrl: process.env.SUI_GRPC_URL || 'http://127.0.0.1:9000' });
const pause = ms => new Promise(r => setTimeout(r, ms));
const plain = v => {
  const k = v.kind.oneofKind;
  if (k === 'structValue') return Object.fromEntries(Object.entries(v.kind.structValue.fields).map(([n, x]) => [n, plain(x)]));
  return k === 'listValue' ? v.kind.listValue.values.map(plain) : k === 'nullValue' ? null : v.kind[k];
};
const failure = effects => (effects.status.success ? null : effects.status.error.description);

/** Fields of an object as the node displays them. Byte vectors are base64. */
async function fields(objectId) {
  const { response } = await node.ledgerService.getObject({ objectId, readMask: { paths: ['json'] } });
  return plain(response.object.json);
}

async function shared(objectId) {
  const { response } = await node.ledgerService.getObject({ objectId, readMask: { paths: ['owner'] } });
  return Inputs.SharedObjectRef({ objectId, initialSharedVersion: response.object.owner.version, mutable: true });
}

/** Waits until the node has recorded the transaction. */
async function recorded(digest, timeout = 15000) {
  for (const end = Date.now() + timeout; ; await pause(50)) {
    try {
      const { response } = await node.ledgerService.getTransaction({ digest, readMask: { paths: ['digest', 'effects'] } });
      return response.transaction.effects;
    } catch (e) {
      if (e.code !== 'NOT_FOUND' || Date.now() > end) throw e;
    }
  }
}

async function newPerson() {
  const keys = new Ed25519Keypair();
  await requestSuiFromFaucetV2({ host: getFaucetHost('localnet'), recipient: keys.toSuiAddress() });
  for (let i = 0; i < 150; i++, await pause(100))
    if ((await node.core.getCoins({ address: keys.toSuiAddress(), coinType: SUI })).objects.length) return keys;
  throw new Error('no coins from the faucet');
}

/** Completes and signs. Without a budget it simulates first, as a wallet does, and throws if that fails. */
async function sign(tx, keys, budget) {
  const sender = keys.toSuiAddress();
  tx.setSender(sender);
  tx.setGasPrice((await node.core.getReferenceGasPrice()).referenceGasPrice);
  tx.setGasPayment((await node.core.getCoins({ address: sender, coinType: SUI })).objects.map(c => ({ objectId: c.id, version: c.version, digest: c.digest })));
  tx.setGasBudget(budget ?? 5_000_000_000);
  if (!budget) {
    const { response } = await node.transactionExecutionService.simulateTransaction({
      transaction: { bcs: { value: await tx.build() } },
      readMask: { paths: ['transaction.effects'] },
    });
    const { effects } = response.transaction;
    if (failure(effects)) throw new Error(`Dry run failed: ${failure(effects)}`);
    tx.setGasBudget(effects.gasUsed.computationCost + effects.gasUsed.storageCost + 2_000_000n);
  }
  return keys.signTransaction(await tx.build());
}

/** Signs, publishes and waits. Returns the created objects. */
async function run(tx, keys) {
  const { bytes, signature } = await sign(tx, keys);
  const { response } = await node.transactionExecutionService.executeTransaction({
    transaction: { bcs: { value: Buffer.from(bytes, 'base64') } },
    signatures: [{ bcs: { value: Buffer.from(signature, 'base64') }, signature: { oneofKind: undefined } }],
    readMask: { paths: ['digest', 'effects'] },
  });
  const { digest, effects } = response.transaction;
  if (failure(effects)) throw new Error(failure(effects));
  await recorded(digest);
  return effects.changedObjects.filter(c => c.idOperation === 2).map(c => ({ id: c.objectId, type: c.objectType }));
}

module.exports = { node, fields, shared, recorded, failure, newPerson, sign, run };
