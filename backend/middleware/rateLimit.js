'use strict';

const ApiError = require('../utils/ApiError');

/**
 * Lightweight sliding-window rate limiter to protect auth endpoints from brute force.
 */
function createRateLimiter({ windowMs = 15 * 60 * 1000, maxRequests = 60, message } = {}) {
  const hits = new Map();

  // Periodic cleanup to avoid unbounded memory growth
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (now > entry.resetAt) hits.delete(key);
    }
  }, Math.min(windowMs, 5 * 60 * 1000)).unref();

  return (req, res, next) => {
    const key = `${req.ip || 'unknown'}:${req.baseUrl}`;
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || now > entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    res.setHeader('X-RateLimit-Limit', maxRequests);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - entry.count));

    if (entry.count > maxRequests) {
      return next(
        new ApiError(
          429,
          message || 'Too many requests. Please wait a few minutes and try again.',
          null,
          'RATE_LIMITED'
        )
      );
    }
    return next();
  };
}

module.exports = createRateLimiter;
