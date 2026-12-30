'use strict';
const mongoose = require('mongoose');
async function main() {
  const c = await mongoose.createConnection('mongodb://127.0.0.1:27017/admin?directConnection=true',
    { serverSelectionTimeoutMS: 5000 }).asPromise();
  try {
    try {
      await c.db.admin().command({ replSetInitiate: { _id: 'campusfind-rs',
        members: [{ _id: 0, host: '127.0.0.1:27017' }] } });
      console.log('Replica set initialized.');
    } catch (err) {
      if (err.codeName !== 'AlreadyInitialized') throw err;
      console.log('Replica set already initialized.');
    }
    for (let i = 0; i < 30; i++) {
      const hello = await c.db.admin().command({ hello: 1 });
      if (hello.isWritablePrimary) { console.log('MongoDB primary is ready.'); return; }
      await new Promise(r => setTimeout(r, 1000));
    }
    throw new Error('Replica set did not elect a primary.');
  } finally { await c.close(); }
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
