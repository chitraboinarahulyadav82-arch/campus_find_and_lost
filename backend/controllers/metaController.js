'use strict';

const { allAsync, checkSqliteHealth } = require('../config/sqlite');
const { checkMongoHealth } = require('../config/mongodb');
const asyncHandler = require('../utils/asyncHandler');
const adminService = require('../services/adminService');
const itemService = require('../services/itemService');

const getCategories = asyncHandler(async (_req, res) => {
  const rows = await allAsync(
    `SELECT c.*,
            (SELECT COUNT(*) FROM reports r WHERE r.category_id = c.id AND r.is_deleted = 0) AS item_count
     FROM item_categories c
     WHERE c.is_active = 1
     ORDER BY c.name ASC;`
  );
  res.status(200).json({ success: true, data: rows });
});

const getLocations = asyncHandler(async (_req, res) => {
  const rows = await allAsync(
    `SELECT l.*,
            (SELECT COUNT(*) FROM reports r WHERE r.location_id = l.id AND r.is_deleted = 0) AS item_count
     FROM campus_locations l
     WHERE l.is_active = 1
     ORDER BY l.name ASC;`
  );
  res.status(200).json({ success: true, data: rows });
});

const getPublicOverview = asyncHandler(async (_req, res) => {
  const [stats, recent] = await Promise.all([
    adminService.getPublicStats(),
    itemService.listItems({ limit: 6, sort: 'newest' }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      stats,
      recent_items: recent.items,
    },
  });
});

const getHealth = asyncHandler(async (_req, res) => {
  const [sqlite] = await Promise.all([checkSqliteHealth()]);
  const mongodb = checkMongoHealth();
  res.status(200).json({
    success: true,
    status: sqlite.connected ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    databases: { sqlite, mongodb },
  });
});

module.exports = {
  getCategories,
  getLocations,
  getPublicOverview,
  getHealth,
};
