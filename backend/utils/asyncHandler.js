'use strict';

/**
 * Wraps async Express route handlers and forwards rejected Promises
 * to the centralized error-handling middleware.
 */
function asyncHandler(fn) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
