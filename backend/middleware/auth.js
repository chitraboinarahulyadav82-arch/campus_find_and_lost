'use strict';

const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { getAsync } = require('../config/sqlite');
const { sha256 } = require('../utils/idGenerator');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Extracts a JWT token from Authorization: Bearer <token> header
 * (or optional ?token= query param for authorized direct download links).
 */
function extractToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.query && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

/**
 * Verifies JWT signature, checks revocation table in SQLite,
 * and attaches the sanitized user object to `req.user`.
 */
const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) {
    throw ApiError.unauthorized('Missing authentication token. Please sign in.');
  }

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Your session has expired. Please sign in again.');
    }
    throw ApiError.unauthorized('Invalid authentication token.');
  }

  // Ensure token was not revoked via /api/auth/logout
  const tokenHash = sha256(token);
  const revoked = await getAsync(
    'SELECT id FROM revoked_tokens WHERE token_hash = ? LIMIT 1;',
    [tokenHash]
  );
  if (revoked) {
    throw ApiError.unauthorized('Token has been revoked. Please sign in again.');
  }

  // Load current user and role from SQLite using a relational JOIN
  const user = await getAsync(
    `SELECT u.id, u.full_name, u.email, u.student_or_staff_id, u.department, u.phone,
            u.is_active, u.created_at, u.updated_at, r.name AS role, r.display_name AS role_display
     FROM users u
     INNER JOIN user_roles r ON u.role_id = r.id
     WHERE u.id = ?
     LIMIT 1;`,
    [payload.sub]
  );

  if (!user) {
    throw ApiError.unauthorized('Account associated with this token no longer exists.');
  }
  if (!user.is_active) {
    throw ApiError.forbidden('Your account has been deactivated. Contact the administrator.');
  }

  req.user = user;
  req.token = token;
  req.tokenPayload = payload;
  next();
});

/**
 * Optional authentication: populates req.user if a valid Bearer token is present,
 * otherwise proceeds silently as an anonymous guest.
 */
const optionalAuth = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) return next();

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    const tokenHash = sha256(token);
    const revoked = await getAsync(
      'SELECT id FROM revoked_tokens WHERE token_hash = ? LIMIT 1;',
      [tokenHash]
    );
    if (!revoked) {
      const user = await getAsync(
        `SELECT u.id, u.full_name, u.email, u.student_or_staff_id, u.department, u.phone,
                u.is_active, r.name AS role, r.display_name AS role_display
         FROM users u
         INNER JOIN user_roles r ON u.role_id = r.id
         WHERE u.id = ? AND u.is_active = 1
         LIMIT 1;`,
        [payload.sub]
      );
      if (user) {
        req.user = user;
        req.token = token;
      }
    }
  } catch (_) {
    // Ignore invalid optional tokens
  }
  next();
});

module.exports = {
  authenticate,
  optionalAuth,
  extractToken,
};
