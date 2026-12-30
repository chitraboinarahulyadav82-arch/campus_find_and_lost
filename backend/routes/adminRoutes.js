'use strict';

const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { authenticate } = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const validate = require('../middleware/validate');
const { createCategoryRules, createLocationRules } = require('../utils/validators');

router.use(authenticate);

// Staff & Admin can view dashboard statistics and export reports CSV
router.get('/dashboard', authorize('staff', 'admin'), adminController.getDashboard);
router.get('/statistics', authorize('staff', 'admin'), adminController.getStatistics);
router.get('/export/reports.csv', authorize('staff', 'admin'), adminController.exportReportsCsv);

// Admin-only routes
router.get('/activity', authorize('admin'), adminController.getActivityLogs);
router.get('/logs', authorize('admin'), adminController.getServerLogs);

router.post('/categories', authorize('admin'), createCategoryRules, validate, adminController.createCategory);
router.delete('/categories/:id', authorize('admin'), adminController.deleteCategory);

router.post('/locations', authorize('admin'), createLocationRules, validate, adminController.createLocation);
router.delete('/locations/:id', authorize('admin'), adminController.deleteLocation);

module.exports = router;
