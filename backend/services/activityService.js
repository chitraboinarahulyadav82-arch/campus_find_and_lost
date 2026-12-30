'use strict';

const { isMongoConnected } = require('../config/mongodb');
const { ActivityLogs } = require('../models');
const { escapeRegex } = require('../utils/sanitizer');

/**
 * Records an audit log entry in MongoDB `activity_logs` collection.
 * Non-blocking fallback ensures core requests succeed even if logging fails transiently.
 */
async function logActivity({
  actor = null,
  action,
  entityType = 'system',
  entityId = null,
  description,
  metadata = {},
  ipAddress = null,
  severity = 'info',
}) {
  if (!isMongoConnected()) return null;
  try {
    return await ActivityLogs.create({
      actorId: actor?.id || null,
      actorName: actor?.full_name || actor?.name || 'System',
      actorEmail: actor?.email || null,
      actorRole: actor?.role || 'system',
      action,
      entityType,
      entityId: entityId !== null && entityId !== undefined ? String(entityId) : null,
      description,
      metadata,
      ipAddress,
      severity,
    });
  } catch (err) {
    console.warn('[ActivityLog] Failed to write log:', err.message);
    return null;
  }
}

/**
 * Queries MongoDB activity logs with filtering, case-insensitive search, sorting, and pagination.
 */
async function queryActivityLogs({
  search = '',
  entityType = '',
  action = '',
  actorRole = '',
  severity = '',
  dateFrom = '',
  dateTo = '',
  page = 1,
  limit = 25,
} = {}) {
  if (!isMongoConnected()) {
    return { logs: [], total: 0, page: 1, limit: 25, pages: 0, mongoConnected: false };
  }

  const filter = {};
  if (entityType && entityType !== 'all') filter.entityType = entityType;
  if (action) filter.action = new RegExp(escapeRegex(action), 'i');
  if (actorRole && actorRole !== 'all') filter.actorRole = actorRole;
  if (severity && severity !== 'all') filter.severity = severity;

  if (dateFrom || dateTo) {
    filter.createdAt = {};
    if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
    if (dateTo) {
      const end = new Date(dateTo);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }

  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [
      { description: rx },
      { action: rx },
      { actorName: rx },
      { actorEmail: rx },
      { entityId: rx },
    ];
  }

  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
  const skip = (safePage - 1) * safeLimit;

  const [logs, total] = await Promise.all([
    ActivityLogs.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit).lean(),
    ActivityLogs.countDocuments(filter),
  ]);

  return {
    logs,
    total,
    page: safePage,
    limit: safeLimit,
    pages: Math.ceil(total / safeLimit),
    mongoConnected: true,
  };
}

module.exports = {
  logActivity,
  queryActivityLogs,
};
