'use strict';

const path = require('path');
const { getAsync } = require('../config/sqlite');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const {
  resolveSafeUploadPath,
  streamFileToResponse,
  getFileBufferPreview,
} = require('../services/fileStreamService');

const MIME_MAP = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
};

function guessMime(filename) {
  return MIME_MAP[path.extname(filename).toLowerCase()] || 'application/octet-stream';
}

/**
 * Streams uploaded item photographs safely from /uploads/items/:filename.
 */
const serveItemImage = asyncHandler(async (req, res) => {
  const filePath = resolveSafeUploadPath('items', req.params.filename);
  await streamFileToResponse(filePath, guessMime(req.params.filename), req.params.filename, res, false);
});

/**
 * Streams seeded sample SVG/PNG item artwork from /uploads/samples/:filename.
 */
const serveSampleImage = asyncHandler(async (req, res) => {
  const filePath = resolveSafeUploadPath('samples', req.params.filename);
  await streamFileToResponse(filePath, guessMime(req.params.filename), req.params.filename, res, false);
});

/**
 * Demonstrates Node.js Buffer reading & Base64 preview metadata for an item image.
 */
const getItemBufferPreview = asyncHandler(async (req, res) => {
  const folder = req.params.folder === 'samples' ? 'samples' : 'items';
  const filePath = resolveSafeUploadPath(folder, req.params.filename);
  const preview = await getFileBufferPreview(filePath, guessMime(req.params.filename));
  res.status(200).json({ success: true, data: preview });
});

/**
 * Streams claim ownership proof files strictly to authorized users only:
 * the claim's owner, campus staff, or administrators.
 */
const serveProofFile = asyncHandler(async (req, res) => {
  const filename = path.basename(req.params.filename);
  const claim = await getAsync(
    `SELECT id, claimant_id, proof_file_url FROM claims
     WHERE proof_file_url LIKE ? LIMIT 1;`,
    [`%/${filename}`]
  );

  if (!claim) {
    throw ApiError.notFound('Proof attachment record not found.');
  }

  const isClaimant = Number(claim.claimant_id) === Number(req.user.id);
  const isPrivileged = ['staff', 'admin'].includes(req.user.role);
  if (!isClaimant && !isPrivileged) {
    throw ApiError.forbidden('Access denied: only the claimant, staff, or admin can view this proof file.');
  }

  const filePath = resolveSafeUploadPath('proofs', filename);
  await streamFileToResponse(filePath, guessMime(filename), filename, res, req.query.download === 'true');
});

module.exports = {
  serveItemImage,
  serveSampleImage,
  getItemBufferPreview,
  serveProofFile,
};
