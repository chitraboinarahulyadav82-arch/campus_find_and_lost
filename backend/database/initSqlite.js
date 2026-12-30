'use strict';

const fs = require('fs');
const path = require('path');
const { connectSqlite, execAsync, runAsync, getAsync } = require('../config/sqlite');
const { DEFAULT_CATEGORIES, DEFAULT_LOCATIONS } = require('../config/constants');

/**
 * Reads sqliteSchema.sql asynchronously, executes schema DDL,
 * and inserts required lookup records (roles, default categories, default locations).
 */
async function initSqlite() {
  await connectSqlite();

  const schemaPath = path.join(__dirname, 'sqliteSchema.sql');
  const schemaSql = await fs.promises.readFile(schemaPath, 'utf8');
  await execAsync(schemaSql);

  // Ensure the three system roles exist
  const roles = [
    ['student', 'Student', 'Can report items, browse found items, submit and track claims'],
    ['staff', 'Staff', 'Can verify submitted claims, manage reports, and update recovery status'],
    ['admin', 'Administrator', 'Full system administration, analytics, users, categories, and audit logs'],
  ];

  for (const [name, displayName, description] of roles) {
    await runAsync(
      `INSERT OR IGNORE INTO user_roles (name, display_name, description) VALUES (?, ?, ?);`,
      [name, displayName, description]
    );
  }

  // Insert default categories idempotently
  for (const cat of DEFAULT_CATEGORIES) {
    await runAsync(
      `INSERT OR IGNORE INTO item_categories (name, description, icon) VALUES (?, ?, ?);`,
      [cat.name, cat.description, cat.icon]
    );
  }

  // Insert default campus locations idempotently
  for (const loc of DEFAULT_LOCATIONS) {
    await runAsync(
      `INSERT OR IGNORE INTO campus_locations (name, building, floor, description) VALUES (?, ?, ?, ?);`,
      [loc.name, loc.building, loc.floor, loc.description]
    );
  }

  const roleCount = await getAsync('SELECT COUNT(*) AS count FROM user_roles;');
  console.log(`[SQLite] Schema initialized (${roleCount.count} roles ready).`);
}

if (require.main === module) {
  initSqlite()
    .then(() => {
      console.log('[SQLite] Standalone initialization complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[SQLite] Initialization failed:', err);
      process.exit(1);
    });
}

module.exports = { initSqlite };
