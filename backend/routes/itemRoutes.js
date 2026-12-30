'use strict';

const express = require('express');
const router = express.Router();
const itemController = require('../controllers/itemController');
const { authenticate, optionalAuth } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { uploadItemPhoto, verifyUploadedFile } = require('../middleware/upload');
const { createItemRules, updateItemRules, itemQueryRules } = require('../utils/validators');

// Public browse/search (with optionalAuth so owners/staff see edit permissions)
router.get('/', optionalAuth, itemQueryRules, validate, itemController.getItems);

// Live possible match & duplicate check (must be declared before /:id)
router.post('/check-matches', authenticate, itemController.checkMatches);

router.get('/:id', optionalAuth, itemController.getItem);

// Protected mutations with file upload & Buffer magic-byte verification
router.post(
  '/',
  authenticate,
  uploadItemPhoto.single('photo'),
  verifyUploadedFile,
  createItemRules,
  validate,
  itemController.createItem
);

router.put(
  '/:id',
  authenticate,
  uploadItemPhoto.single('photo'),
  verifyUploadedFile,
  updateItemRules,
  validate,
  itemController.updateItem
);

router.delete('/:id', authenticate, itemController.deleteItem);

module.exports = router;
