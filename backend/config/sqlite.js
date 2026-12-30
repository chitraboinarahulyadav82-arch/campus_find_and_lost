'use strict';

const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const env = require('./env');

let dbInstance = null;

/**
 * Ensures parent directory for the SQLite file exists asynchronously.
 */
async function ensureDbDirectory() {
  const dir = path.dirname(env.sqliteDbPath);
  await fs.promises.mkdir(dir, { recursive: true });
}

/**
 * Opens the SQLite database connection and enables relational foreign keys & WAL mode.
 * Returns a Promise that resolves with the sqlite3.Database instance.
 */
async function connectSqlite() {
  if (dbInstance) return dbInstance;

  await ensureDbDirectory();

  dbInstance = await new Promise((resolve, reject) => {
    const db = new sqlite3.Database(env.sqliteDbPath, (err) => {
      if (err) return reject(err);
      return resolve(db);
    });
  });

  // Enforce foreign key constraints and improve concurrency
  await runAsync('PRAGMA foreign_keys = ON;');
  await runAsync('PRAGMA journal_mode = WAL;');
  await runAsync('PRAGMA busy_timeout = 5000;');

  return dbInstance;
}

/**
 * Returns the active SQLite database instance (throws if not initialized).
 */
function getDb() {
  if (!dbInstance) {
    throw new Error('SQLite database is not initialized. Call connectSqlite() first.');
  }
  return dbInstance;
}

/**
 * Promise wrapper for db.run (INSERT, UPDATE, DELETE) with parameterized values.
 * Resolves to { lastID, changes }.
 */
function runAsync(sql, params = []) {
  const db = getDb();
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(err) {
      if (err) return reject(err);
      return resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

/**
 * Promise wrapper for db.get (single row SELECT).
 */
function getAsync(sql, params = []) {
  const db = getDb();
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      return resolve(row || null);
    });
  });
}

/**
 * Promise wrapper for db.all (multi-row SELECT).
 */
function allAsync(sql, params = []) {
  const db = getDb();
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      return resolve(rows || []);
    });
  });
}

/**
 * Promise wrapper for db.exec (multi-statement SQL scripts like schema creation).
 */
function execAsync(sql) {
  const db = getDb();
  return new Promise((resolve, reject) => {
    db.exec(sql, (err) => {
      if (err) return reject(err);
      return resolve();
    });
  });
}

/**
 * Executes an async callback inside a SQLite transaction (BEGIN / COMMIT / ROLLBACK).
 */
async function withTransaction(callback) {
  await runAsync('BEGIN TRANSACTION;');
  try {
    const result = await callback();
    await runAsync('COMMIT;');
    return result;
  } catch (err) {
    try {
      await runAsync('ROLLBACK;');
    } catch (_) {
      // Ignore rollback errors if transaction already aborted
    }
    throw err;
  }
}

/**
 * Closes SQLite connection cleanly during graceful shutdown.
 */
async function closeSqlite() {
  if (!dbInstance) return;
  const db = dbInstance;
  dbInstance = null;
  await new Promise((resolve, reject) => {
    db.close((err) => {
      if (err) return reject(err);
      return resolve();
    });
  });
}

/**
 * Health check helper for SQLite status reporting.
 */
async function checkSqliteHealth() {
  try {
    if (!dbInstance) return { connected: false, error: 'Not initialized' };
    const row = await getAsync('SELECT 1 AS ok;');
    return { connected: row?.ok === 1, path: env.sqliteDbPath };
  } catch (err) {
    return { connected: false, error: err.message };
  }
}

module.exports = {
  connectSqlite,
  getDb,
  runAsync,
  getAsync,
  allAsync,
  execAsync,
  withTransaction,
  closeSqlite,
  checkSqliteHealth,
};
