'use strict';

const path = require('path');
const crypto = require('crypto');

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'near', 'from', 'that', 'this', 'have', 'was',
  'were', 'been', 'being', 'about', 'into', 'over', 'under', 'found', 'lost',
  'item', 'campus', 'college', 'please', 'help', 'very', 'some', 'my', 'your',
]);

/**
 * Strips basic script/HTML angle tags and normalizes whitespace.
 */
function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Escapes regex metacharacters for safe case-insensitive MongoDB regex queries.
 */
function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extracts normalized unique keywords for ItemSearchMetadata, match suggestions,
 * and duplicate detection.
 */
function extractKeywords(...texts) {
  const combined = texts
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ');

  const tokens = combined.split(/\s+/).filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
  return Array.from(new Set(tokens)).slice(0, 40);
}

/**
 * Sanitizes an uploaded filename and generates a collision-free safe filename.
 */
function generateSafeFilename(originalName) {
  const ext = path.extname(originalName || '').toLowerCase().replace(/[^.a-z0-9]/g, '');
  const base = path
    .basename(originalName || 'file', path.extname(originalName || ''))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'upload';
  const unique = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  return `${base}-${unique}${ext || '.bin'}`;
}

/**
 * Truncates text cleanly for summary fields.
 */
function truncateText(text, maxLength = 180) {
  const cleaned = cleanText(text);
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 3).trim()}...`;
}

module.exports = {
  cleanText,
  escapeRegex,
  extractKeywords,
  generateSafeFilename,
  truncateText,
};
