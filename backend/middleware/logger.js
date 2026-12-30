'use strict';

const { appendLogLine } = require('../services/fileStreamService');

/**
 * Custom HTTP request logging middleware.
 * Logs to console (concise) and appends structured entries to logs/access.log
 * via Node.js Writable Stream.
 */
function requestLogger(req, res, next) {
  const start = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - start;
    const timestamp = new Date().toISOString();
    const userLabel = req.user ? `${req.user.email}(${req.user.role})` : 'guest';
    const line = `[${timestamp}] ${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs}ms | user=${userLabel} | ip=${req.ip || req.socket?.remoteAddress || '-'}`;

    if (req.originalUrl.startsWith('/api/')) {
      console.log(line);
      appendLogLine('access.log', line);
    }
  });
  next();
}

module.exports = requestLogger;
