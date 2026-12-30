'use strict';

const { runAsync, allAsync, getAsync } = require('../config/sqlite');

/**
 * Creates a notification row in SQLite for a specific user.
 */
async function createNotification({
  userId,
  title,
  message,
  type = 'system',
  relatedReportId = null,
  relatedClaimId = null,
}) {
  if (!userId) return null;
  const result = await runAsync(
    `INSERT INTO notifications (user_id, title, message, type, related_report_id, related_claim_id)
     VALUES (?, ?, ?, ?, ?, ?);`,
    [userId, title, message, type, relatedReportId, relatedClaimId]
  );
  return result.lastID;
}

/**
 * Notifies all active users with the given roles (e.g., staff & admin when a claim is submitted).
 */
async function notifyRoles(roles, payload) {
  if (!Array.isArray(roles) || roles.length === 0) return;
  const placeholders = roles.map(() => '?').join(', ');
  const recipients = await allAsync(
    `SELECT u.id FROM users u
     INNER JOIN user_roles r ON u.role_id = r.id
     WHERE r.name IN (${placeholders}) AND u.is_active = 1;`,
    roles
  );

  await Promise.all(
    recipients.map((user) =>
      createNotification({
        ...payload,
        userId: user.id,
      })
    )
  );
}

/**
 * Lists notifications for a user with optional unread filter and joins to report codes.
 */
async function getUserNotifications(userId, { unreadOnly = false, limit = 50 } = {}) {
  const params = [userId];
  let where = 'WHERE n.user_id = ?';
  if (unreadOnly) {
    where += ' AND n.is_read = 0';
  }
  params.push(Math.min(parseInt(limit, 10) || 50, 100));

  const items = await allAsync(
    `SELECT n.*,
            r.report_code, r.title AS report_title, r.report_type,
            c.claim_code
     FROM notifications n
     LEFT JOIN reports r ON n.related_report_id = r.id
     LEFT JOIN claims c ON n.related_claim_id = c.id
     ${where}
     ORDER BY n.created_at DESC, n.id DESC
     LIMIT ?;`,
    params
  );

  const unreadRow = await getAsync(
    'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0;',
    [userId]
  );

  return {
    notifications: items.map((n) => ({ ...n, is_read: Boolean(n.is_read) })),
    unread_count: unreadRow?.count || 0,
  };
}

/**
 * Marks a single notification as read (ownership enforced).
 */
async function markNotificationRead(notificationId, userId) {
  const result = await runAsync(
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?;',
    [notificationId, userId]
  );
  return result.changes > 0;
}

/**
 * Marks all notifications for a user as read.
 */
async function markAllNotificationsRead(userId) {
  const result = await runAsync(
    'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0;',
    [userId]
  );
  return result.changes;
}

module.exports = {
  createNotification,
  notifyRoles,
  getUserNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};
