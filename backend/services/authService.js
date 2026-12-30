'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { getAsync, runAsync } = require('../config/sqlite');
const { sha256 } = require('../utils/idGenerator');
const { cleanText } = require('../utils/sanitizer');
const ApiError = require('../utils/ApiError');
const { logActivity } = require('./activityService');
const { createNotification } = require('./notificationService');

function signUserToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      name: user.full_name,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, ...safe } = user;
  return {
    ...safe,
    is_active: Boolean(safe.is_active),
  };
}

async function registerStudent(payload, ipAddress = null) {
  const email = payload.email.trim().toLowerCase();
  const existing = await getAsync('SELECT id FROM users WHERE email = ? LIMIT 1;', [email]);
  if (existing) {
    throw ApiError.conflict('An account with this email address already exists.');
  }

  const studentId = payload.student_or_staff_id ? cleanText(payload.student_or_staff_id) : null;
  if (studentId) {
    const existingId = await getAsync(
      'SELECT id FROM users WHERE student_or_staff_id = ? LIMIT 1;',
      [studentId]
    );
    if (existingId) {
      throw ApiError.conflict('This Student/Staff ID is already registered.');
    }
  }

  const studentRole = await getAsync('SELECT id, name, display_name FROM user_roles WHERE name = ?;', ['student']);
  if (!studentRole) {
    throw ApiError.internal('System roles are not initialized.');
  }

  const passwordHash = await bcrypt.hash(payload.password, env.bcryptSaltRounds);

  const insertResult = await runAsync(
    `INSERT INTO users (full_name, email, password_hash, role_id, student_or_staff_id, department, phone)
     VALUES (?, ?, ?, ?, ?, ?, ?);`,
    [
      cleanText(payload.full_name),
      email,
      passwordHash,
      studentRole.id,
      studentId,
      cleanText(payload.department || '') || null,
      cleanText(payload.phone || '') || null,
    ]
  );

  const createdUser = await getAsync(
    `SELECT u.id, u.full_name, u.email, u.student_or_staff_id, u.department, u.phone,
            u.is_active, u.created_at, u.updated_at, r.name AS role, r.display_name AS role_display
     FROM users u
     INNER JOIN user_roles r ON u.role_id = r.id
     WHERE u.id = ?;`,
    [insertResult.lastID]
  );

  const token = signUserToken(createdUser);

  await createNotification({
    userId: createdUser.id,
    title: 'Welcome to CampusFind!',
    message: 'Your student account is ready. You can now report lost/found items, browse finds, and submit ownership claims.',
    type: 'system',
  });

  await logActivity({
    actor: createdUser,
    action: 'USER_REGISTERED',
    entityType: 'auth',
    entityId: createdUser.id,
    description: `New student registered: ${createdUser.full_name} (${createdUser.email})`,
    ipAddress,
  });

  return { user: sanitizeUser(createdUser), token };
}

async function loginUser({ email, password }, ipAddress = null) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await getAsync(
    `SELECT u.id, u.full_name, u.email, u.password_hash, u.student_or_staff_id,
            u.department, u.phone, u.is_active, u.created_at, u.updated_at,
            r.name AS role, r.display_name AS role_display
     FROM users u
     INNER JOIN user_roles r ON u.role_id = r.id
     WHERE u.email = ?
     LIMIT 1;`,
    [normalizedEmail]
  );

  if (!user) {
    throw ApiError.unauthorized('Invalid email or password.');
  }

  const passwordValid = await bcrypt.compare(password, user.password_hash);
  if (!passwordValid) {
    await logActivity({
      actor: { id: user.id, full_name: user.full_name, email: user.email, role: user.role },
      action: 'LOGIN_FAILED',
      entityType: 'auth',
      entityId: user.id,
      description: `Failed login attempt for ${user.email}`,
      ipAddress,
      severity: 'warning',
    });
    throw ApiError.unauthorized('Invalid email or password.');
  }

  if (!user.is_active) {
    throw ApiError.forbidden('Your account is currently deactivated. Please contact the administrator.');
  }

  const token = signUserToken(user);

  await logActivity({
    actor: user,
    action: 'USER_LOGIN',
    entityType: 'auth',
    entityId: user.id,
    description: `${user.full_name} (${user.role}) logged in`,
    ipAddress,
  });

  return { user: sanitizeUser(user), token };
}

async function logoutUser(token, user, ipAddress = null) {
  if (!token) return;
  const decoded = jwt.decode(token);
  const expiresAt = decoded?.exp
    ? new Date(decoded.exp * 1000).toISOString()
    : new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

  await runAsync(
    `INSERT OR IGNORE INTO revoked_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?);`,
    [sha256(token), user?.id || null, expiresAt]
  );

  await logActivity({
    actor: user,
    action: 'USER_LOGOUT',
    entityType: 'auth',
    entityId: user?.id,
    description: `${user?.full_name || 'User'} logged out`,
    ipAddress,
  });
}

async function changePassword(userId, currentPassword, newPassword, actor, ipAddress = null) {
  const user = await getAsync('SELECT id, password_hash FROM users WHERE id = ?;', [userId]);
  if (!user) throw ApiError.notFound('User not found.');

  const match = await bcrypt.compare(currentPassword, user.password_hash);
  if (!match) {
    throw ApiError.badRequest('Current password is incorrect.');
  }

  if (!newPassword || newPassword.length < 6 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    throw ApiError.badRequest('New password must be at least 6 characters with letters and numbers.');
  }

  const newHash = await bcrypt.hash(newPassword, env.bcryptSaltRounds);
  await runAsync(
    `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?;`,
    [newHash, userId]
  );

  await logActivity({
    actor,
    action: 'PASSWORD_CHANGED',
    entityType: 'auth',
    entityId: userId,
    description: `${actor.full_name} changed their account password`,
    ipAddress,
  });
}

module.exports = {
  registerStudent,
  loginUser,
  logoutUser,
  changePassword,
  signUserToken,
  sanitizeUser,
};
