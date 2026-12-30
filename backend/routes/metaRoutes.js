'use strict';

const express = require('express');
const router = express.Router();
const metaController = require('../controllers/metaController');

router.get('/health', metaController.getHealth);
router.get('/public/overview', metaController.getPublicOverview);
router.get('/categories', metaController.getCategories);
router.get('/locations', metaController.getLocations);

module.exports = router;
