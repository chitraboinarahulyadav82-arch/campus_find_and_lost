'use strict';
const mongoose = require('mongoose');
const env = require('../backend/config/env');
async function main() {
  await mongoose.connect(env.mongodbUri);
  try {
    const items = await mongoose.connection.db.collection('items').updateMany(
      { $or: [{ createdAt: { $exists: false } }, { modifiedAt: { $exists: false } }] },
      [{ $set: { createdAt: { $ifNull: ['$createdAt', '$created_at'] }, modifiedAt: { $ifNull: ['$modifiedAt', '$updated_at'] } } }]);
    const logs = await mongoose.connection.db.collection('activityLogs').updateMany(
      { createdAt: { $exists: false } }, [{ $set: { createdAt: '$created_at' } }]);
    console.log('Backfilled timestamps:', { items: items.modifiedCount, logs: logs.modifiedCount });
  } finally { await mongoose.disconnect(); }
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
