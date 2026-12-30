'use strict';

const crypto = require('crypto');

/**
 * Generates consistent human-readable cross-database reference codes.
 * Example: CF-2026-A1B2C3 or CLM-2026-D4E5F6
 */
function generateReferenceCode(prefix = 'CF') {
  const year = new Date().getFullYear();
  const randomPart = crypto.randomBytes(8).toString('hex').toUpperCase();
  return `${prefix}-${year}-${randomPart}`;
}

/**
 * Computes a SHA-256 hex hash of a string or Buffer (used for token revocation and file checksums).
 */
function sha256(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

module.exports = {
  generateReferenceCode,
  sha256,
};
