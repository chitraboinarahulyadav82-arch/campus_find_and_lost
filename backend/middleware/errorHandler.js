'use strict';

const ApiError = require('../utils/ApiError');
const env = require('../config/env');
const { appendLogLine } = require('../services/fileStreamService');

/**
 * 404 handler for unmatched API routes.
 */
function notFoundHandler(req, _res, next) {
  next(ApiError.notFound(`API endpoint not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Centralized error-handling middleware.
 * Normalizes Multer, SQLite, Mongoose, and JWT errors into safe JSON responses,
 * and writes detailed error entries to logs/error.log via Writable Stream.
 */
function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';
  let details = err.details || null;
  let code = err.code || 'SERVER_ERROR';

  // Multer upload errors
  if (err.code === 'LIMIT_FILE_SIZE') {
    statusCode = 400;
    message = `File exceeds the maximum allowed size of ${Math.round(env.maxFileSizeBytes / (1024 * 1024))} MB.`;
    code = 'FILE_TOO_LARGE';
  } else if (err.name === 'MulterError') {
    statusCode = 400;
    message = err.message;
    code = 'UPLOAD_ERROR';
  }

  // SQLite constraint errors
  if (err.code === 'SQLITE_CONSTRAINT') {
    statusCode = 409;
    code = 'DB_CONSTRAINT';
    if (String(err.message).includes('UNIQUE')) {
      message = 'A record with this unique value already exists.';
    } else if (String(err.message).includes('FOREIGN KEY')) {
      message = 'Referenced record does not exist or cannot be removed while linked.';
    } else {
      message = 'Database constraint violation.';
    }
  }

  // Mongoose validation / cast errors
  if (err.name === 'ValidationError' && err.errors) {
    statusCode = 400;
    code = 'MONGO_VALIDATION_ERROR';
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    message = details[0]?.message || 'Invalid document data.';
  } else if (err.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_ID';
    message = `Invalid identifier format for ${err.path}.`;
  } else if (err.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_KEY';
    message = 'Duplicate record detected in database.';
  }

  // Invalid JSON body syntax
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON in request body.';
  }

  const logEntry = `[${new Date().toISOString()}] ${statusCode} ${code} ${req.method} ${req.originalUrl} | ${message} | stack=${(err.stack || '').replace(/\r?\n/g, ' -> ')}`;
  if (statusCode >= 500) {
    console.error('[ERROR]', logEntry);
  }
  appendLogLine('error.log', logEntry);

  const responseBody = {
    success: false,
    code,
    message,
    ...(details ? { details } : {}),
    ...(!env.isProduction && statusCode >= 500 ? { debug: err.message } : {}),
  };

  res.status(statusCode).json(responseBody);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
