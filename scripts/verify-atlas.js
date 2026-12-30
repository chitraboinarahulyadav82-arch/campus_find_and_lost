'use strict';

// Read-only verification. Does not create collections or insert documents.
const mongoose = require('mongoose');
const env = require('../backend/config/env');
const { connectMongo, describeMongoError } = require('../backend/config/mongoConnection');
const collections = ['users', 'items', 'claims', 'notifications', 'activityLogs', 'categories', 'locations'];

async function main() {
  if (env.mongoMode !== 'atlas') throw new Error('Set MONGODB_MODE=atlas before running this verifier.');
  await connectMongo();
  const db = mongoose.connection.db;
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name));
  console.log('Database:', db.databaseName);
  for (const name of collections) {
    if (!existing.has(name)) console.log(name + ': not created yet');
    else console.log(name + ': ' + await db.collection(name).countDocuments() + ' record(s)');
  }
  const reportCode = process.argv[2];
  if (reportCode) {
    const item = await db.collection('items').findOne({ report_code: reportCode }, { projection: { report_code: 1, title: 1 } });
    if (!item) throw new Error('No item found with the supplied report code.');
    console.log('Verified item:', item.report_code, '|', item.title);
  }
}
main().catch(err => { console.error(describeMongoError(err)); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
