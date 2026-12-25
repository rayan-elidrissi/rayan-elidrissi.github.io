/**
 * Asks SuiChainService who may read and write a repository on the private network.
 *   NODE_PATH=<Backend>/node_modules SUI_PACKAGE_ID=0x... node sirius_permissions.cjs <Backend/src> [<other Backend/src>]
 */
process.env.SUI_NETWORK = 'localnet';
process.env.TS_NODE_COMPILER_OPTIONS = '{"module":"commonjs","target":"ES2020","esModuleInterop":true,"moduleResolution":"node"}';
process.env.TS_NODE_SKIP_PROJECT = 'true';
require('ts-node/register/transpile-only');
const path = require('path');
const { Transaction } = require('@mysten/sui/transactions');
const { Ed25519Keypair } = require('@mysten/sui/keypairs/ed25519');
const { newPerson, run, shared } = require('./sui_wallet.cjs');
const say = console.log.bind(console);
console.log = () => undefined;
(async () => {
  const call = async (name, args) => {
    const tx = new Transaction();
    tx.moveCall({ target: `${process.env.SUI_PACKAGE_ID}::repository::${name}`, arguments: await args(tx) });
    return run(tx, keys);
  };
  const keys = await newPerson();
  const owner = keys.toSuiAddress();
  const [writer, reader, stranger] = [1, 2, 3].map(() => new Ed25519Keypair().toSuiAddress());
  const [{ id }] = await call('create_repo', tx => [tx.pure.address(owner), tx.pure.vector('u8', [1]), tx.pure.vector('address', [writer])]);
  await call('grant_reader', async tx => [tx.object(await shared(id)), tx.pure.address(reader)]);
  for (const src of process.argv.slice(2)) {
    const { SuiChainService } = require(path.resolve(src, 'infrastructure/blockchain/SuiChainService'));
    const chain = new SuiChainService();
    for (const [name, who] of Object.entries({ owner, writer, reader, stranger })) say(src, name, 'isWriter', await chain.isWriter(id, who), 'isReader', await chain.isReader(id, who));
  }
  process.exit(0);
})().catch(e => { say(e.stack); process.exit(1); });
