'use strict';

const mongoose = require('mongoose');
const env = require('./env');

let connectionState = {
  connected: false,
  lastError: null,
  uri: env.mongodbUri,
};

mongoose.set('strictQuery', true);

mongoose.connection.on('connected', () => {
  connectionState.connected = true;
  connectionState.lastError = null;
  console.log('[MongoDB] Connected successfully.');
});

mongoose.connection.on('error', (err) => {
  connectionState.connected = false;
  connectionState.lastError = err.message;
  console.error('[MongoDB] Connection error:', err.message);
});

mongoose.connection.on('disconnected', () => {
  connectionState.connected = false;
  console.warn('[MongoDB] Disconnected.');
});

/**
 * Connects to MongoDB via Mongoose with clear diagnostics.
 * Masks credentials when logging MongoDB Atlas URIs.
 */
async function connectMongoDB() {
  if (mongoose.connection.readyState === 1) {
    connectionState.connected = true;
    return true;
  }

  const safeUri = env.mongodbUri.replace(/\/\/([^:]+):([^@]+)@/, '//$1:***@');
  try {
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 5000,
      autoIndex: true,
    });
    connectionState.connected = true;
    connectionState.lastError = null;
    console.log(`[MongoDB] Active database URI: ${safeUri}`);
    return true;
  } catch (err) {
    connectionState.connected = false;
    connectionState.lastError = err.message;
    console.error(`[MongoDB] Failed to connect (${safeUri}): ${err.message}`);
    console.error(
      '[MongoDB] Tip: Start local MongoDB (`mongod`) or configure a MongoDB Atlas URI in .env (MONGODB_URI).'
    );
    return false;
  }
}

function isMongoConnected() {
  return mongoose.connection.readyState === 1;
}

function checkMongoHealth() {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return {
    connected: mongoose.connection.readyState === 1,
    state: states[mongoose.connection.readyState] || 'unknown',
    database: mongoose.connection.name || null,
    error: connectionState.lastError,
  };
}

async function closeMongoDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
}

module.exports = {
  connectMongoDB,
  isMongoConnected,
  checkMongoHealth,
  closeMongoDB,
};
