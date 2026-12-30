'use strict';

const { getAsync, allAsync, runAsync } = require('../config/sqlite');
const { isMongoConnected, checkMongoHealth } = require('../config/mongodb');
const { checkSqliteHealth } = require('../config/sqlite');
const { ActivityLogs, ItemDetails, ItemImages } = require('../models');
const { queryActivityLogs, logActivity } = require('./activityService');

/**
 * Returns public real-time statistics for the Landing Page (no hardcoding).
 */
async function getPublicStats() {
  const [reportsSummary, usersCount, recoveredCount, categoriesCount] = await Promise.all([
    getAsync(
      `SELECT
         COUNT(*) AS total_reports,
         SUM(CASE WHEN report_type = 'lost' THEN 1 ELSE 0 END) AS total_lost,
         SUM(CASE WHEN report_type = 'found' THEN 1 ELSE 0 END) AS total_found,
         SUM(CASE WHEN status = 'Recovered' THEN 1 ELSE 0 END) AS total_recovered
       FROM reports WHERE is_deleted = 0;`
    ),
    getAsync('SELECT COUNT(*) AS count FROM users WHERE is_active = 1;'),
    getAsync(`SELECT COUNT(*) AS count FROM claims WHERE status = 'Approved';`),
    getAsync('SELECT COUNT(*) AS count FROM item_categories WHERE is_active = 1;'),
  ]);

  const totalReports = reportsSummary?.total_reports || 0;
  const totalRecovered = reportsSummary?.total_recovered || 0;

  return {
    total_reports: totalReports,
    total_lost: reportsSummary?.total_lost || 0,
    total_found: reportsSummary?.total_found || 0,
    total_recovered: totalRecovered,
    active_users: usersCount?.count || 0,
    approved_claims: recoveredCount?.count || 0,
    categories_count: categoriesCount?.count || 0,
    recovery_rate: totalReports > 0 ? Math.round((totalRecovered / totalReports) * 100) : 0,
  };
}

/**
 * Personalized Student Dashboard stats computed from live SQLite & MongoDB records.
 */
async function getStudentDashboard(userId) {
  const [myReports, myClaims, unreadNotifications, recentReports, recentClaims] = await Promise.all([
    getAsync(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN report_type = 'lost' THEN 1 ELSE 0 END) AS lost_count,
         SUM(CASE WHEN report_type = 'found' THEN 1 ELSE 0 END) AS found_count,
         SUM(CASE WHEN status = 'Recovered' THEN 1 ELSE 0 END) AS recovered_count
       FROM reports WHERE user_id = ? AND is_deleted = 0;`,
      [userId]
    ),
    getAsync(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending,
         SUM(CASE WHEN status = 'Approved' THEN 1 ELSE 0 END) AS approved
       FROM claims WHERE claimant_id = ?;`,
      [userId]
    ),
    getAsync('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0;', [userId]),
    allAsync(
      `SELECT r.id, r.report_code, r.report_type, r.title, r.status, r.event_date,
              r.primary_image_url, c.name AS category_name, l.name AS location_name
       FROM reports r
       INNER JOIN item_categories c ON r.category_id = c.id
       INNER JOIN campus_locations l ON r.location_id = l.id
       WHERE r.user_id = ? AND r.is_deleted = 0
       ORDER BY r.created_at DESC
       LIMIT 5;`,
      [userId]
    ),
    allAsync(
      `SELECT cl.id, cl.claim_code, cl.status, cl.created_at,
              r.report_code, r.title AS item_title, r.status AS item_status
       FROM claims cl
       INNER JOIN reports r ON cl.report_id = r.id
       WHERE cl.claimant_id = ?
       ORDER BY cl.created_at DESC
       LIMIT 5;`,
      [userId]
    ),
  ]);

  return {
    stats: {
      my_reports: myReports?.total || 0,
      my_lost: myReports?.lost_count || 0,
      my_found: myReports?.found_count || 0,
      my_recovered: myReports?.recovered_count || 0,
      my_claims: myClaims?.total || 0,
      pending_claims: myClaims?.pending || 0,
      approved_claims: myClaims?.approved || 0,
      unread_notifications: unreadNotifications?.count || 0,
    },
    recent_reports: recentReports,
    recent_claims: recentClaims,
  };
}

/**
 * Full Admin / Staff dashboard summary with chart-ready SQLite & MongoDB aggregations.
 */
async function getAdminDashboard() {
  const [
    userStats,
    reportStats,
    claimStats,
    byCategory,
    byLocation,
    byStatus,
    monthlyReports,
    recentReports,
    recentClaims,
    sqliteHealth,
  ] = await Promise.all([
    getAsync(
      `SELECT
         COUNT(*) AS total_users,
         SUM(CASE WHEN r.name = 'student' THEN 1 ELSE 0 END) AS students,
         SUM(CASE WHEN r.name = 'staff' THEN 1 ELSE 0 END) AS staff,
         SUM(CASE WHEN r.name = 'admin' THEN 1 ELSE 0 END) AS admins,
         SUM(CASE WHEN u.is_active = 1 THEN 1 ELSE 0 END) AS active_users
       FROM users u
       INNER JOIN user_roles r ON u.role_id = r.id;`
    ),
    getAsync(
      `SELECT
         COUNT(*) AS total_items,
         SUM(CASE WHEN report_type = 'lost' THEN 1 ELSE 0 END) AS lost_items,
         SUM(CASE WHEN report_type = 'found' THEN 1 ELSE 0 END) AS found_items,
         SUM(CASE WHEN status = 'Recovered' THEN 1 ELSE 0 END) AS recovered_items,
         SUM(CASE WHEN status = 'Verified' THEN 1 ELSE 0 END) AS verified_items,
         SUM(CASE WHEN status = 'Claim Pending' THEN 1 ELSE 0 END) AS claim_pending_items
       FROM reports WHERE is_deleted = 0;`
    ),
    getAsync(
      `SELECT
         COUNT(*) AS total_claims,
         SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending_claims,
         SUM(CASE WHEN status = 'Under Review' THEN 1 ELSE 0 END) AS under_review_claims,
         SUM(CASE WHEN status = 'Approved' THEN 1 ELSE 0 END) AS approved_claims,
         SUM(CASE WHEN status = 'Rejected' THEN 1 ELSE 0 END) AS rejected_claims
       FROM claims;`
    ),
    allAsync(
      `SELECT c.name, COUNT(r.id) AS count
       FROM item_categories c
       LEFT JOIN reports r ON r.category_id = c.id AND r.is_deleted = 0
       GROUP BY c.id
       ORDER BY count DESC, c.name ASC;`
    ),
    allAsync(
      `SELECT l.name, COUNT(r.id) AS count
       FROM campus_locations l
       LEFT JOIN reports r ON r.location_id = l.id AND r.is_deleted = 0
       GROUP BY l.id
       ORDER BY count DESC, l.name ASC
       LIMIT 8;`
    ),
    allAsync(
      `SELECT status, COUNT(*) AS count
       FROM reports WHERE is_deleted = 0
       GROUP BY status
       ORDER BY count DESC;`
    ),
    allAsync(
      `SELECT substr(event_date, 1, 7) AS month,
              SUM(CASE WHEN report_type = 'lost' THEN 1 ELSE 0 END) AS lost,
              SUM(CASE WHEN report_type = 'found' THEN 1 ELSE 0 END) AS found,
              SUM(CASE WHEN status = 'Recovered' THEN 1 ELSE 0 END) AS recovered
       FROM reports
       WHERE is_deleted = 0
       GROUP BY substr(event_date, 1, 7)
       ORDER BY month ASC
       LIMIT 12;`
    ),
    allAsync(
      `SELECT r.id, r.report_code, r.report_type, r.title, r.status, r.event_date,
              r.primary_image_url, c.name AS category_name, l.name AS location_name,
              u.full_name AS reporter_name
       FROM reports r
       INNER JOIN item_categories c ON r.category_id = c.id
       INNER JOIN campus_locations l ON r.location_id = l.id
       INNER JOIN users u ON r.user_id = u.id
       WHERE r.is_deleted = 0
       ORDER BY r.created_at DESC
       LIMIT 6;`
    ),
    allAsync(
      `SELECT cl.id, cl.claim_code, cl.status, cl.created_at,
              r.title AS item_title, r.report_code,
              u.full_name AS claimant_name
       FROM claims cl
       INNER JOIN reports r ON cl.report_id = r.id
       INNER JOIN users u ON cl.claimant_id = u.id
       ORDER BY cl.created_at DESC
       LIMIT 6;`
    ),
    checkSqliteHealth(),
  ]);

  let mongoCollections = { itemDetails: 0, itemImages: 0, activityLogs: 0 };
  if (isMongoConnected()) {
    const [d, i, a] = await Promise.all([
      ItemDetails.countDocuments({ isDeleted: false }),
      ItemImages.countDocuments(),
      ActivityLogs.countDocuments(),
    ]);
    mongoCollections = { itemDetails: d, itemImages: i, activityLogs: a };
  }

  const recentActivity = await queryActivityLogs({ page: 1, limit: 8 });

  const totalItems = reportStats?.total_items || 0;
  const recoveredItems = reportStats?.recovered_items || 0;

  return {
    summary: {
      total_users: userStats?.total_users || 0,
      students: userStats?.students || 0,
      staff: userStats?.staff || 0,
      admins: userStats?.admins || 0,
      active_users: userStats?.active_users || 0,
      total_items: totalItems,
      lost_items: reportStats?.lost_items || 0,
      found_items: reportStats?.found_items || 0,
      recovered_items: recoveredItems,
      verified_items: reportStats?.verified_items || 0,
      claim_pending_items: reportStats?.claim_pending_items || 0,
      recovery_rate: totalItems > 0 ? Math.round((recoveredItems / totalItems) * 100) : 0,
      total_claims: claimStats?.total_claims || 0,
      pending_claims: claimStats?.pending_claims || 0,
      under_review_claims: claimStats?.under_review_claims || 0,
      approved_claims: claimStats?.approved_claims || 0,
      rejected_claims: claimStats?.rejected_claims || 0,
    },
    charts: {
      by_category: byCategory,
      by_location: byLocation,
      by_status: byStatus,
      monthly: monthlyReports,
    },
    recent_reports: recentReports,
    recent_claims: recentClaims,
    recent_activity: recentActivity.logs,
    health: {
      sqlite: sqliteHealth,
      mongodb: { ...checkMongoHealth(), collections: mongoCollections },
    },
  };
}

/**
 * Exports all non-deleted reports with joins for CSV Transform Stream download.
 */
async function getAllReportsForExport() {
  return allAsync(
    `SELECT r.report_code, r.report_type, r.title, c.name AS category_name,
            l.name AS location_name, r.status, r.event_date,
            u.full_name AS reporter_name, u.email AS reporter_email,
            r.contact_info, r.short_description, r.created_at
     FROM reports r
     INNER JOIN item_categories c ON r.category_id = c.id
     INNER JOIN campus_locations l ON r.location_id = l.id
     INNER JOIN users u ON r.user_id = u.id
     WHERE r.is_deleted = 0
     ORDER BY r.created_at DESC;`
  );
}

/**
 * Category & Location management (Admin).
 */
async function createCategory({ name, description = '', icon = 'box' }, actor, ipAddress) {
  const result = await runAsync(
    `INSERT INTO item_categories (name, description, icon) VALUES (?, ?, ?);`,
    [name.trim(), description.trim(), icon.trim() || 'box']
  );
  await logActivity({
    actor,
    action: 'CATEGORY_CREATED',
    entityType: 'category',
    entityId: result.lastID,
    description: `${actor.full_name} added category "${name.trim()}"`,
    ipAddress,
  });
  return getAsync('SELECT * FROM item_categories WHERE id = ?;', [result.lastID]);
}

async function deleteCategory(id, actor, ipAddress) {
  const result = await runAsync('DELETE FROM item_categories WHERE id = ?;', [id]);
  if (result.changes > 0) {
    await logActivity({
      actor,
      action: 'CATEGORY_DELETED',
      entityType: 'category',
      entityId: id,
      description: `${actor.full_name} deleted category #${id}`,
      ipAddress,
      severity: 'warning',
    });
  }
  return result.changes > 0;
}

async function createLocation({ name, building = '', floor = '', description = '' }, actor, ipAddress) {
  const result = await runAsync(
    `INSERT INTO campus_locations (name, building, floor, description) VALUES (?, ?, ?, ?);`,
    [name.trim(), building.trim(), floor.trim(), description.trim()]
  );
  await logActivity({
    actor,
    action: 'LOCATION_CREATED',
    entityType: 'location',
    entityId: result.lastID,
    description: `${actor.full_name} added campus location "${name.trim()}"`,
    ipAddress,
  });
  return getAsync('SELECT * FROM campus_locations WHERE id = ?;', [result.lastID]);
}

async function deleteLocation(id, actor, ipAddress) {
  const result = await runAsync('DELETE FROM campus_locations WHERE id = ?;', [id]);
  if (result.changes > 0) {
    await logActivity({
      actor,
      action: 'LOCATION_DELETED',
      entityType: 'location',
      entityId: id,
      description: `${actor.full_name} deleted campus location #${id}`,
      ipAddress,
      severity: 'warning',
    });
  }
  return result.changes > 0;
}

module.exports = {
  getPublicStats,
  getStudentDashboard,
  getAdminDashboard,
  getAllReportsForExport,
  createCategory,
  deleteCategory,
  createLocation,
  deleteLocation,
};
