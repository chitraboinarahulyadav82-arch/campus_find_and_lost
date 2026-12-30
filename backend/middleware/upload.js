'use strict';

const path = require('path');
const fs = require('fs');
const multer = require('multer');
const env = require('../config/env');
const { ALLOWED_IMAGE_MIME, ALLOWED_PROOF_MIME } = require('../config/constants');
const { generateSafeFilename } = require('../utils/sanitizer');
const ApiError = require('../utils/ApiError');
const {
  verifyFileSignature,
  computeStreamChecksum,
  safeDeleteFile,
} = require('../services/fileStreamService');

function createStorage(subFolder) {
  const destination = path.join(env.uploadDir, subFolder);
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdir(destination, { recursive: true }, (err) => cb(err, destination));
    },
    filename: (_req, file, cb) => {
      cb(null, generateSafeFilename(file.originalname));
    },
  });
}

function createFileFilter(allowedMimeTypes, label) {
  return (_req, file, cb) => {
    if (!allowedMimeTypes.includes(file.mimetype)) {
      return cb(
        ApiError.badRequest(
          `Invalid ${label} file type (${file.mimetype}). Allowed types: ${allowedMimeTypes.join(', ')}`
        )
      );
    }
    return cb(null, true);
  };
}

const uploadItemPhoto = multer({
  storage: createStorage('items'),
  limits: { fileSize: env.maxFileSizeBytes, files: 1 },
  fileFilter: createFileFilter(ALLOWED_IMAGE_MIME, 'item image'),
});

const uploadProofFile = multer({
  storage: createStorage('proofs'),
  limits: { fileSize: env.maxFileSizeBytes, files: 1 },
  fileFilter: createFileFilter(ALLOWED_PROOF_MIME, 'proof attachment'),
});

/**
 * Post-upload middleware that inspects the uploaded file's Buffer magic bytes
 * and streams it through a SHA-256 Transform stream for integrity verification.
 * Deletes malicious or corrupt files automatically.
 */
async function verifyUploadedFile(req, _res, next) {
  if (!req.file) return next();

  try {
    const validSignature = await verifyFileSignature(req.file.path, req.file.mimetype);
    if (!validSignature) {
      await safeDeleteFile(req.file.path);
      return next(
        ApiError.badRequest(
          'Uploaded file content does not match its declared file type. Upload rejected for security.'
        )
      );
    }

    const { sha256Checksum, sizeBytes } = await computeStreamChecksum(req.file.path);
    req.file.sha256Checksum = sha256Checksum;
    req.file.verifiedSizeBytes = sizeBytes;
    return next();
  } catch (err) {
    await safeDeleteFile(req.file.path).catch(() => {});
    return next(err);
  }
}

module.exports = {
  uploadItemPhoto,
  uploadProofFile,
  verifyUploadedFile,
};
