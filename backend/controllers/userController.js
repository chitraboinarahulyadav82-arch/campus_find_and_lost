'use strict';

const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { getAsync, allAsync, runAsync } = require('../config/sqlite');
const { cleanText } = require('../utils/sanitizer');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { logActivity } = require('../services/activityService');

const getUsers = asyncHandler(async (req, res) => {
  const { role = 'all', search = '', status = 'all' } = req.query;
  const conditions = [];
  const params = [];

  if (role && role !== 'all') {
    conditions.push('r.name = ?');
    params.push(role);
  }
  if (status === 'active') conditions.push('u.is_active = 1');
  if (status === 'inactive') conditions.push('u.is_active = 0');
  if (search && search.trim()) {
    const like = `%${search.trim().toLowerCase()}%`;
    conditions.push(
      '(LOWER(u.full_name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(COALESCE(u.student_or_staff_id, \'\')) LIKE ? OR LOWER(COALESCE(u.department, \'\')) LIKE ?)'
    );
    params.push(like, like, like, like);
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const users = await allAsync(
    `SELECT u.id, u.full_name, u.email, u.student_or_staff_id, u.department, u.phone,
            u.is_active, u.created_at, u.updated_at, r.name AS role, r.display_name AS role_display,
            (SELECT COUNT(*) FROM reports rep WHERE rep.user_id = u.id AND rep.is_deleted = 0) AS reports_count,
            (SELECT COUNT(*) FROM claims cl WHERE cl.claimant_id = u.id) AS claims_count
     FROM users u
     INNER JOIN user_roles r ON u.role_id = r.id
     ${whereSql}
     ORDER BY u.created_at DESC;`,
    params
  );

  res.status(200).json({
    success: true,
    data: users.map((u) => ({ ...u, is_active: Boolean(u.is_active) })),
    count: users.length,
  });
});

const getUserById = asyncHandler(async (req, res) => {
  const targetId = Number(req.params.id);
  if (req.user.role !== 'admin' && req.user.id !== targetId) {
    throw ApiError.forbidden('You can only view your own user account.');
  }

  const user = await getAsync(
    `SELECT u.id, u.full_name, u.email, u.student_or_staff_id, u.department, u.phone,
            u.is_active, u.created_at, u.updated_at, r.name AS role, r.display_name AS role_display
     FROM users u
     INNER JOIN user_roles r ON u.role_id = r.id
     WHERE u.id = ?;`,
    [targetId]
  );
  if (!user) throw ApiError.notFound('User not found.');

  res.status(200).json({
    success: true,
    data: { ...user, is_active: Boolean(user.is_active) },
  });
});

const createUserByAdmin = asyncHandler(async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const roleName = req.body.role || 'staff';
  const password = req.body.password || 'Campus@123';

  if (!email || !req.body.full_name) {
    throw ApiError.badRequest('Full name and email are required.');
  }

  const roleRow = await getAsync('SELECT id FROM user_roles WHERE name = ?;', [roleName]);
  if (!roleRow) throw ApiError.badRequest('Invalid user role.');

  const hash = await bcrypt.hash(password, env.bcryptSaltRounds);
  const insert = await runAsync(
    `INSERT INTO users (full_name, email, password_hash, role_id, student_or_staff_id, department, phone)
     VALUES (?, ?, ?, ?, ?, ?, ?);`,
    [
      cleanText(req.body.full_name),
      email,
      hash,
      roleRow.id,
      cleanText(req.body.student_or_staff_id || '') || null,
      cleanText(req.body.department || '') || null,
      cleanText(req.body.phone || '') || null,
    ]
  );

  const created = await getAsync(
    `SELECT u.id, u.full_name, u.email, u.student_or_staff_id, u.department, u.phone,
            u.is_active, u.created_at, r.name AS role, r.display_name AS role_display
     FROM users u INNER JOIN user_roles r ON u.role_id = r.id WHERE u.id = ?;`,
    [insert.lastID]
  );

  await logActivity({
    actor: req.user,
    action: 'USER_CREATED_BY_ADMIN',
    entityType: 'user',
    entityId: created.id,
    description: `Admin created ${created.role} account for ${created.full_name} (${created.email})`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    message: `${created.role_display} account created successfully.`,
    data: { ...created, is_active: Boolean(created.is_active) },
  });
});

const updateUser = asyncHandler(async (req, res) => {
  const targetId = Number(req.params.id);
  const isAdmin = req.user.role === 'admin';

  if (!isAdmin && req.user.id !== targetId) {
    throw ApiError.forbidden('You can only update your own profile.');
  }

  const existing = await getAsync(
    `SELECT u.*, r.name AS role FROM users u INNER JOIN user_roles r ON u.role_id = r.id WHERE u.id = ?;`,
    [targetId]
  );
  if (!existing) throw ApiError.notFound('User not found.');

  let nextRoleId = existing.role_id;
  if (req.body.role && isAdmin) {
    const roleRow = await getAsync('SELECT id FROM user_roles WHERE name = ?;', [req.body.role]);
    if (!roleRow) throw ApiError.badRequest('Invalid role specified.');
    nextRoleId = roleRow.id;
  }

  const nextActive =
    isAdmin && req.body.is_active !== undefined ? (req.body.is_active ? 1 : 0) : existing.is_active;

  await runAsync(
    `UPDATE users
     SET full_name = ?, department = ?, phone = ?, student_or_staff_id = ?,
         role_id = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?;`,
    [
      req.body.full_name ? cleanText(req.body.full_name) : existing.full_name,
      req.body.department !== undefined ? cleanText(req.body.department) || null : existing.department,
      req.body.phone !== undefined ? cleanText(req.body.phone) || null : existing.phone,
      req.body.student_or_staff_id !== undefined
        ? cleanText(req.body.student_or_staff_id) || null
        : existing.student_or_staff_id,
      nextRoleId,
      nextActive,
      targetId,
    ]
  );

  const updated = await getAsync(
    `SELECT u.id, u.full_name, u.email, u.student_or_staff_id, u.department, u.phone,
            u.is_active, u.created_at, u.updated_at, r.name AS role, r.display_name AS role_display
     FROM users u INNER JOIN user_roles r ON u.role_id = r.id WHERE u.id = ?;`,
    [targetId]
  );

  await logActivity({
    actor: req.user,
    action: isAdmin && req.user.id !== targetId ? 'USER_UPDATED_BY_ADMIN' : 'PROFILE_UPDATED',
    entityType: 'user',
    entityId: targetId,
    description: `${req.user.full_name} updated profile for ${updated.full_name}`,
    ipAddress: req.ip,
  });

  res.status(200).json({
    success: true,
    message: 'User details updated successfully.',
    data: { ...updated, is_active: Boolean(updated.is_active) },
  });
});

const deleteUser = asyncHandler(async (req, res) => {
  const targetId = Number(req.params.id);
  if (req.user.id === targetId) {
    throw ApiError.badRequest('Administrators cannot delete their own currently logged-in account.');
  }

  const target = await getAsync('SELECT id, full_name, email FROM users WHERE id = ?;', [targetId]);
  if (!target) throw ApiError.notFound('User not found.');

  await runAsync('DELETE FROM users WHERE id = ?;', [targetId]);

  await logActivity({
    actor: req.user,
    action: 'USER_DELETED',
    entityType: 'user',
    entityId: targetId,
    description: `Admin removed user ${target.full_name} (${target.email})`,
    ipAddress: req.ip,
    severity: 'warning',
  });

  res.status(200).json({
    success: true,
    message: 'User removed successfully.',
  });
});

module.exports = {
  getUsers,
  getUserById,
  createUserByAdmin,
  updateUser,
  deleteUser,
};
