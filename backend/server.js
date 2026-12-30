'use strict';
const http = require('http');
const mongoose = require('mongoose');
const env = require('./config/env');
const { connectMongo, describeMongoError } = require('./config/mongoConnection');
const app = require('./app');
const { attachRealtime } = require('./services/liveStore');
const models = require('./models/live');
const { ensureDirectories } = require('./services/fileStreamService');
let server;
async function start() {
  await ensureDirectories();
  await connectMongo();
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== 'isdbgrid') throw new Error('MongoDB must run as a replica set or sharded cluster for atomic audit transactions.');
  await Promise.all(Object.values(models).filter(m => m && typeof m.init === 'function').map(m => m.init()));
  server = http.createServer(app);
  attachRealtime(server);
  server.listen(env.port, () => console.log('[CampusFind] http://localhost:' + env.port + ' | MongoDB (' + env.mongoMode + '): ' + mongoose.connection.name));
}
async function stop() {
  if (server) {
    server.close();
    server.closeAllConnections?.();
  }
  await mongoose.disconnect();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
start().catch(async err => {
  console.error('[Startup] MongoDB startup failed:', describeMongoError(err));
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
