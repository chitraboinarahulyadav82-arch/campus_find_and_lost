'use strict';

const ApiError = require('../utils/ApiError');

/**
 * Role-Based Access Control (RBAC) middleware factory.
 * Example: authorize('admin', 'staff')
 */
function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required.'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        ApiError.forbidden(
          `Access denied. Required role: ${allowedRoles.join(' or ')}. Your role: ${req.user.role}.`
        )
      );
    }
    return next();
  };
}

module.exports = authorize;
