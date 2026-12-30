'use strict';

const express = require('express');
const router = express.Router();

const authRoutes = require('./authRoutes');
const itemRoutes = require('./itemRoutes');
const claimRoutes = require('./claimRoutes');
const userRoutes = require('./userRoutes');
const adminRoutes = require('./adminRoutes');
const notificationRoutes = require('./notificationRoutes');
const metaRoutes = require('./metaRoutes');
const fileRoutes = require('./fileRoutes');

router.use('/auth', authRoutes);
router.use('/items', itemRoutes);
router.use('/claims', claimRoutes);
router.use('/users', userRoutes);
router.use('/admin', adminRoutes);
router.use('/notifications', notificationRoutes);
router.use('/files', fileRoutes);
router.use('/', metaRoutes);

module.exports = router;
