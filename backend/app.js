'use strict';

const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const apiRoutes = require('./routes/live');
const requestLogger = require('./middleware/logger');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const app = express();

// Security headers (allow inline scripts/styles only where safe for our frontend UI)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// CORS configuration
app.use(
  cors({
    origin: env.corsOrigin === '*' ? true : env.corsOrigin.split(',').map((o) => o.trim()),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Body parsing middleware
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Request logging via Node.js Writable Stream
app.use(requestLogger);

// Mount modular RESTful API routes
app.use('/api', apiRoutes);

// Persist failed API operations when the database is available.
app.use('/api', (err, req, _res, next) => {
  const { audit, mutate } = require('./services/liveStore');
  const mongoose = require('mongoose');
  if (req.file) require('./services/fileStreamService').safeDeleteFile(req.file.path).catch(() => {});
  if (mongoose.connection.readyState !== 1 || req.path === '/auth/login') return next(err);
  mutate(session => audit({ actor: req.user, action: 'OPERATION_FAILED', entityType: 'system',
    description: req.method + ' ' + req.path + ' failed', status: 'FAILURE', severity: 'warning', ip: req.ip }, session))
    .catch(logErr => console.error('[Audit] Failed to record operation:', logErr.message))
    .finally(() => next(err));
});

// Explicitly block unmatched API requests before SPA/static fallback
app.use('/api', notFoundHandler);

// Serve the installed Chart.js build locally, without a CDN dependency.
app.get('/vendor/chart.umd.min.js', (_req, res) => {
  res.sendFile(path.join(path.dirname(require.resolve('chart.js')), 'chart.umd.min.js'));
});
app.get('/favicon.ico', (_req, res) => res.status(204).end());

// Serve the responsive frontend application
const frontendDir = path.resolve(env.rootDir, 'frontend');
app.use(express.static(frontendDir, { extensions: ['html'] }));

// Default root route serves landing page
app.get('/', (_req, res) => {
  res.sendFile(path.join(frontendDir, 'index.html'));
});

// Centralized Error Handling Middleware (must be registered last)
app.use(errorHandler);

module.exports = app;
