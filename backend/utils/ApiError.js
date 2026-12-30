'use strict';

/**
 * Custom operational API error with HTTP status code and optional validation details.
 */
class ApiError extends Error {
  constructor(statusCode, message, details = null, code = null) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode || 500;
    this.details = details;
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message, details = null) {
    return new ApiError(400, message, details, 'BAD_REQUEST');
  }

  static unauthorized(message = 'Authentication required. Please log in.') {
    return new ApiError(401, message, null, 'UNAUTHORIZED');
  }

  static forbidden(message = 'You do not have permission to perform this action.') {
    return new ApiError(403, message, null, 'FORBIDDEN');
  }

  static notFound(message = 'Requested resource was not found.') {
    return new ApiError(404, message, null, 'NOT_FOUND');
  }

  static conflict(message, details = null) {
    return new ApiError(409, message, details, 'CONFLICT');
  }

  static internal(message = 'An internal server error occurred.') {
    return new ApiError(500, message, null, 'INTERNAL_ERROR');
  }

  static unavailable(message = 'Service unavailable.') {
    return new ApiError(503, message, null, 'UNAVAILABLE');
  }
}

module.exports = ApiError;
