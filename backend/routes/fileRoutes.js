'use strict';

const express = require('express');
const router = express.Router();
const fileController = require('../controllers/fileController');
const { authenticate } = require('../middleware/auth');

// Item images & sample artwork streamed via Node.js fs Readable stream
router.get('/items/:filename', fileController.serveItemImage);
router.get('/samples/:filename', fileController.serveSampleImage);

// Demonstrates Buffer + Base64 reading
router.get('/buffer-preview/:folder/:filename', authenticate, fileController.getItemBufferPreview);

// Proof attachments are strictly protected (claimant, staff, or admin only)
router.get('/proofs/:filename', authenticate, fileController.serveProofFile);

module.exports = router;
