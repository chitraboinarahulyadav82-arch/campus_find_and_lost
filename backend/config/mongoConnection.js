'use strict';

const mongoose = require('mongoose');
const env = require('./env');

function validateMongoConfig() {
  if (!['local', 'atlas'].includes(env.mongoMode)) {
    throw new Error('MONGODB_MODE must be local or atlas.');
  }
  if (env.mongoMode === 'atlas') {
    if (!env.mongodbUri) throw new Error('Set MONGODB_ATLAS_URI in .env to your Atlas connection string.');
    const authority = env.mongodbUri.match(/^mongodb(?:\+srv)?:\/\/([^/]+)(?:\/|$)/i)?.[1];
    const hosts = authority?.split('@').pop().split(',') || [];
    if (!hosts.length || !hosts.every(host => /^[a-z0-9.-]+\.mongodb\.net(?::\d+)?$/i.test(host))) {
      throw new Error('Atlas mode requires a MongoDB Atlas mongodb.net connection string.');
    }
    if (env.mongodbDbName !== 'CampusFindDB') throw new Error('Atlas mode requires MONGODB_DB_NAME=CampusFindDB.');
  }
}

async function connectMongo() {
  validateMongoConfig();
  return mongoose.connect(env.mongodbUri, {
    serverSelectionTimeoutMS: 8000,
    ...(env.mongodbDbName ? { dbName: env.mongodbDbName } : {}),
  });
}

function describeMongoError(err) {
  if (err.code === 18 || err.codeName === 'AuthenticationFailed') return 'MongoDB authentication failed. Check the Atlas database user and password.';
  if (err.name === 'MongoServerSelectionError') return 'MongoDB is unreachable. Check the Atlas hostname, network access allowlist and connectivity.';
  return String(err.message || 'MongoDB connection failed').replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[redacted MongoDB URI]');
}

module.exports = { connectMongo, validateMongoConfig, describeMongoError };
