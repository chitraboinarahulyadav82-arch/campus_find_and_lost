'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Transform, Readable } = require('stream');
const { pipeline } = require('stream/promises');
const env = require('../config/env');
const { FILE_SIGNATURES } = require('../config/constants');
const ApiError = require('../utils/ApiError');

/**
 * Ensures required upload and log directories exist using async fs.promises.
 */
async function ensureDirectories() {
  const dirs = [
    path.join(env.uploadDir, 'items'),
    path.join(env.uploadDir, 'proofs'),
    path.join(env.uploadDir, 'samples'),
    env.logDir,
  ];
  await Promise.all(dirs.map((d) => fs.promises.mkdir(d, { recursive: true })));
}

/**
 * Reads the first 16 bytes of a file into a Node.js Buffer to validate its
 * true magic-byte signature against the declared MIME type.
 * Prevents disguised executable uploads.
 */
async function verifyFileSignature(filePath, declaredMime) {
  const expectedSignatures = FILE_SIGNATURES[declaredMime];
  if (!expectedSignatures) {
    // Allow SVG only if text begins cleanly with <svg or <?xml
    if (declaredMime === 'image/svg+xml') {
      const content = await fs.promises.readFile(filePath, 'utf8');
      const trimmed = content.trimStart().toLowerCase();
      return trimmed.startsWith('<svg') || trimmed.startsWith('<?xml');
    }
    return false;
  }

  let fileHandle;
  try {
    fileHandle = await fs.promises.open(filePath, 'r');
    const headerBuffer = Buffer.alloc(16);
    const { bytesRead } = await fileHandle.read(headerBuffer, 0, 16, 0);
    const actual = headerBuffer.subarray(0, bytesRead);
    return expectedSignatures.some((sig) => actual.subarray(0, sig.length).equals(sig));
  } finally {
    if (fileHandle) await fileHandle.close();
  }
}

/**
 * Computes a file's SHA-256 checksum by piping a Readable file stream
 * through a custom Transform stream that hashes chunks without loading
 * the entire file into RAM.
 */
async function computeStreamChecksum(filePath) {
  const hash = crypto.createHash('sha256');
  let totalBytes = 0;

  const checksumTransform = new Transform({
    transform(chunk, _encoding, callback) {
      totalBytes += chunk.length;
      hash.update(chunk);
      // Pass through nothing; we only need digest & byte count
      callback();
    },
  });

  const readable = fs.createReadStream(filePath);
  await pipeline(readable, checksumTransform);

  return {
    sha256Checksum: hash.digest('hex'),
    sizeBytes: totalBytes,
  };
}

/**
 * Safely deletes a file inside the uploads directory without throwing if missing.
 */
async function safeDeleteFile(filePath) {
  if (!filePath) return false;
  const resolved = path.resolve(filePath);
  const uploadsRoot = path.resolve(env.uploadDir);
  if (!resolved.startsWith(uploadsRoot + path.sep)) {
    throw ApiError.forbidden('Invalid file path outside upload storage.');
  }
  try {
    await fs.promises.unlink(resolved);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') return false;
    throw err;
  }
}

/**
 * Prevents directory traversal attacks by verifying resolved paths remain
 * strictly within the authorized upload subdirectory.
 */
function resolveSafeUploadPath(subFolder, filename) {
  const cleanName = path.basename(String(filename || ''));
  const baseDir = path.resolve(env.uploadDir, subFolder);
  const fullPath = path.resolve(baseDir, cleanName);
  if (!fullPath.startsWith(baseDir + path.sep)) {
    throw ApiError.forbidden('Access denied: invalid file path.');
  }
  return fullPath;
}

/**
 * Streams a file from disk directly to an HTTP response using a Readable stream
 * with proper headers, content length, and error handling.
 */
async function streamFileToResponse(filePath, mimeType, downloadName, res, asAttachment = false) {
  let stats;
  try {
    stats = await fs.promises.stat(filePath);
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw ApiError.notFound('File not found on server storage.');
    }
    throw err;
  }

  res.setHeader('Content-Type', mimeType || 'application/octet-stream');
  res.setHeader('Content-Length', stats.size);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Disposition',
    `${asAttachment ? 'attachment' : 'inline'}; filename="${String(downloadName || path.basename(filePath)).replace(/"/g, '')}"`
  );

  const readStream = fs.createReadStream(filePath);
  readStream.on('error', (err) => {
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: 'Error reading file stream.' });
    } else {
      res.destroy(err);
    }
  });

  readStream.pipe(res);
}

/**
 * Custom Transform stream that converts an array of JS objects into RFC-4180 CSV rows.
 * Demonstrates Readable -> Transform -> Writable (HTTP response) stream piping.
 */
function createCsvTransformStream(columns) {
  let headerWritten = false;

  const escapeCsvCell = (value) => {
    if (value === null || value === undefined) return '';
    let str = String(value).replace(/\r?\n/g, ' ');
    if (/^[=+\-@\t\r]/.test(str)) str = "'" + str;
    if (/[",]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  return new Transform({
    objectMode: true,
    transform(row, _encoding, callback) {
      let chunk = '';
      if (!headerWritten) {
        chunk += `${columns.map((c) => escapeCsvCell(c.label)).join(',')}\n`;
        headerWritten = true;
      }
      chunk += `${columns.map((c) => escapeCsvCell(row[c.key])).join(',')}\n`;
      callback(null, Buffer.from(chunk, 'utf8'));
    },
  });
}

/**
 * Streams an array of database records directly as a downloadable CSV file.
 */
async function streamObjectsAsCsv(records, columns, filename, res) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  const sourceStream = Readable.from(records, { objectMode: true });
  const csvTransform = createCsvTransformStream(columns);

  if (records.length === 0) {
    res.write(`${columns.map((c) => c.label).join(',')}\n`);
    res.end();
    return;
  }

  await pipeline(sourceStream, csvTransform, res);
}

/**
 * Reads the last N lines of a log file asynchronously using streams & Buffer.
 */
async function readLogTail(logFilename, maxLines = 150) {
  const safeName = path.basename(logFilename);
  const fullPath = path.resolve(env.logDir, safeName);
  if (!fullPath.startsWith(path.resolve(env.logDir) + path.sep)) {
    throw ApiError.forbidden('Invalid log path.');
  }
  try {
    const content = await fs.promises.readFile(fullPath, 'utf8');
    const lines = content.split(/\r?\n/).filter(Boolean);
    return lines.slice(-maxLines);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

/**
 * Appends a single log entry asynchronously using a Writable stream in append mode.
 */
function appendLogLine(logFilename, line) {
  try {
    const fullPath = path.join(env.logDir, path.basename(logFilename));
    const stream = fs.createWriteStream(fullPath, { flags: 'a', encoding: 'utf8' });
    stream.on('error', () => {
      // Avoid crashing request lifecycle on log write errors
    });
    stream.write(`${line}\n`);
    stream.end();
  } catch (_) {
    // Non-fatal
  }
}

/**
 * Generates a Base64 data-URI preview Buffer from a small SVG or returns file metadata.
 */
async function getFileBufferPreview(filePath, mimeType) {
  const stats = await fs.promises.stat(filePath);
  if (stats.size > 2 * 1024 * 1024) {
    throw ApiError.badRequest('File too large for inline buffer preview; use stream endpoint instead.');
  }
  const buffer = await fs.promises.readFile(filePath);
  return {
    mimeType,
    sizeBytes: buffer.length,
    encoding: 'base64',
    headerHex: buffer.subarray(0, 12).toString('hex'),
    base64: buffer.toString('base64'),
  };
}

module.exports = {
  ensureDirectories,
  verifyFileSignature,
  computeStreamChecksum,
  safeDeleteFile,
  resolveSafeUploadPath,
  streamFileToResponse,
  createCsvTransformStream,
  streamObjectsAsCsv,
  readLogTail,
  appendLogLine,
  getFileBufferPreview,
};
