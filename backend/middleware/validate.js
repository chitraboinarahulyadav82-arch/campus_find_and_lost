'use strict';

const { validationResult } = require('express-validator');
const ApiError = require('../utils/ApiError');

/**
 * Collects express-validator results and returns a clean 400 JSON payload
 * containing field-level validation error messages.
 */
function validate(req, _res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formatted = errors.array().map((err) => ({
      field: err.path || err.param,
      message: err.msg,
    }));
    return next(
      ApiError.badRequest(formatted[0]?.message || 'Validation failed.', formatted)
    );
  }
  return next();
}

module.exports = validate;
