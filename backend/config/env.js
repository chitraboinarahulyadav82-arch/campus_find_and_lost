'use strict';

const path = require('path');
const dotenv = require('dotenv');

// Load environment variables from project root .env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const ROOT_DIR = path.resolve(__dirname, '../..');

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: parseInt(process.env.PORT, 10) || 5000,
  corsOrigin: process.env.CORS_ORIGIN || '*',
  jwtSecret: process.env.JWT_SECRET || 'campusfind_dev_secret_change_in_production_2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  bcryptSaltRounds: parseInt(process.env.BCRYPT_SALT_ROUNDS, 10) || 10,
  sqliteDbPath: path.resolve(
    ROOT_DIR,
    process.env.SQLITE_DB_PATH || './backend/database/campusfind.sqlite'
  ),
  mongoMode: (process.env.MONGODB_MODE || 'local').toLowerCase(),
  mongodbUri: (process.env.MONGODB_MODE || 'local').toLowerCase() === 'atlas'
    ? (process.env.MONGODB_ATLAS_URI || (/\.mongodb\.net(?=[:/,?]|$)/i.test(process.env.MONGODB_URI || '') ? process.env.MONGODB_URI : ''))
    : (process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/campusfind'),
  mongodbDbName: process.env.MONGODB_DB_NAME || ((process.env.MONGODB_MODE || 'local').toLowerCase() === 'atlas' ? 'CampusFindDB' : undefined),
  maxFileSizeBytes: (parseFloat(process.env.MAX_FILE_SIZE_MB) || 5) * 1024 * 1024,
  uploadDir: path.resolve(ROOT_DIR, process.env.UPLOAD_DIR || './uploads'),
  logDir: path.resolve(ROOT_DIR, process.env.LOG_DIR || './logs'),
  autoSeed: (process.env.AUTO_SEED || 'true').toLowerCase() === 'true',
  rootDir: ROOT_DIR,
};

module.exports = env;
