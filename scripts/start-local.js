'use strict';

// Explicit local development entry point. The Atlas configuration in .env is unchanged.
process.env.MONGODB_MODE = 'local';
process.env.MONGODB_DB_NAME = 'campusfind';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/campusfind?replicaSet=campusfind-rs';
require('../backend/server');
