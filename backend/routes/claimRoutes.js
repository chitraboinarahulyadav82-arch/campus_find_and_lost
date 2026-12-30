'use strict';

const express = require('express');
const router = express.Router();
const claimController = require('../controllers/claimController');
const { authenticate } = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const validate = require('../middleware/validate');
const { uploadProofFile, verifyUploadedFile } = require('../middleware/upload');
const { createClaimRules, updateClaimStatusRules } = require('../utils/validators');

router.use(authenticate);

router.get('/', claimController.getClaims);
router.get('/:id', claimController.getClaim);

router.post(
  '/',
  uploadProofFile.single('proof'),
  verifyUploadedFile,
  createClaimRules,
  validate,
  claimController.createClaim
);

// Only Staff and Admins can verify/approve/reject claims
router.put(
  '/:id/status',
  authorize('staff', 'admin'),
  updateClaimStatusRules,
  validate,
  claimController.updateClaimStatus
);

module.exports = router;
