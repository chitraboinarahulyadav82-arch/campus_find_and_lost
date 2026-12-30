'use strict';

const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { authenticate } = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const validate = require('../middleware/validate');
const { updateUserRules } = require('../utils/validators');

router.use(authenticate);

router.get('/', authorize('admin'), userController.getUsers);
router.post('/', authorize('admin'), userController.createUserByAdmin);
router.get('/:id', userController.getUserById);
router.put('/:id', updateUserRules, validate, userController.updateUser);
router.delete('/:id', authorize('admin'), userController.deleteUser);

module.exports = router;
