/** Publishes a contract compiled with `sui move build --dump-bytecode-as-base64` and prints its package id. */
const fs = require('fs');
const { Transaction } = require('@mysten/sui/transactions');
const { newPerson, run } = require('./sui_wallet.cjs');
(async () => {
  const text = fs.readFileSync(process.argv[2], 'utf8');
  const { modules, dependencies } = JSON.parse(text.slice(text.indexOf('{"modules"')));
  const keys = await newPerson();
  const tx = new Transaction();
  tx.transferObjects([tx.publish({ modules, dependencies })], keys.toSuiAddress());
  console.log((await run(tx, keys)).find(c => c.type === 'package').id);
})().catch(e => { console.error(e.stack); process.exit(1); });
