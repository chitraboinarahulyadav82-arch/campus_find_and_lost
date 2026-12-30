'use strict';

const { body, param, query } = require('express-validator');
const { ITEM_STATUSES, CLAIM_STATUSES } = require('../config/constants');

const registerRules = [
  body('full_name')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Full name must be between 2 and 100 characters.'),
  body('email')
    .trim()
    .isEmail()
    .normalizeEmail()
    .withMessage('Please provide a valid email address.'),
  body('password')
    .isLength({ min: 6, max: 100 })
    .withMessage('Password must be at least 6 characters long.')
    .matches(/[A-Za-z]/)
    .withMessage('Password must contain at least one letter.')
    .matches(/\d/)
    .withMessage('Password must contain at least one number.'),
  body('student_or_staff_id')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ min: 3, max: 30 })
    .withMessage('Student/Staff ID must be between 3 and 30 characters.'),
  body('department')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 80 })
    .withMessage('Department must be under 80 characters.'),
  body('phone')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^[0-9+\-\s()]{7,20}$/)
    .withMessage('Please enter a valid phone number.'),
];

const loginRules = [
  body('email')
    .trim()
    .isEmail()
    .normalizeEmail()
    .withMessage('Please provide a valid email address.'),
  body('password')
    .notEmpty()
    .withMessage('Password is required.'),
];

const createItemRules = [
  body('report_type')
    .trim()
    .toLowerCase()
    .isIn(['lost', 'found'])
    .withMessage('report_type must be either "lost" or "found".'),
  body('title')
    .trim()
    .isLength({ min: 3, max: 120 })
    .withMessage('Item name must be between 3 and 120 characters.'),
  body('description')
    .trim()
    .isLength({ min: 10, max: 2000 })
    .withMessage('Description must be between 10 and 2000 characters.'),
  body('category_id')
    .isInt({ min: 1 })
    .withMessage('Please select a valid category.'),
  body('location_id')
    .isInt({ min: 1 })
    .withMessage('Please select a valid campus location.'),
  body('event_date')
    .isISO8601()
    .withMessage('Please provide a valid date (YYYY-MM-DD).'),
  body('contact_info')
    .trim()
    .isLength({ min: 5, max: 150 })
    .withMessage('Contact information must be between 5 and 150 characters.'),
  body('specific_spot').optional({ values: 'falsy' }).trim().isLength({ max: 150 }),
  body('brand').optional({ values: 'falsy' }).trim().isLength({ max: 80 }),
  body('color').optional({ values: 'falsy' }).trim().isLength({ max: 50 }),
  body('estimated_value').optional({ values: 'falsy' }).trim().isLength({ max: 60 }),
  body('verification_question').optional({ values: 'falsy' }).trim().isLength({ max: 300 }),
  body('verification_answer').optional({ values: 'falsy' }).trim().isLength({ max: 300 }),
  body('hidden_identifying_marks').optional({ values: 'falsy' }).trim().isLength({ max: 500 }),
];

const updateItemRules = [
  param('id').trim().notEmpty().withMessage('Item ID is required.'),
  body('title').optional().trim().isLength({ min: 3, max: 120 }),
  body('description').optional().trim().isLength({ min: 10, max: 2000 }),
  body('category_id').optional().isInt({ min: 1 }),
  body('location_id').optional().isInt({ min: 1 }),
  body('event_date').optional().isISO8601(),
  body('contact_info').optional().trim().isLength({ min: 5, max: 150 }),
  body('status')
    .optional()
    .isIn(ITEM_STATUSES)
    .withMessage(`Status must be one of: ${ITEM_STATUSES.join(', ')}`),
  body('specific_spot').optional({ values: 'falsy' }).trim().isLength({ max: 150 }),
  body('brand').optional({ values: 'falsy' }).trim().isLength({ max: 80 }),
  body('color').optional({ values: 'falsy' }).trim().isLength({ max: 50 }),
  body('recovery_notes').optional({ values: 'falsy' }).trim().isLength({ max: 1000 }),
  body('handover_location').optional({ values: 'falsy' }).trim().isLength({ max: 200 }),
  body('verification_question').optional({ values: 'falsy' }).trim().isLength({ max: 300 }),
  body('verification_answer').optional({ values: 'falsy' }).trim().isLength({ max: 300 }),
  body('hidden_identifying_marks').optional({ values: 'falsy' }).trim().isLength({ max: 500 }),
];

const createClaimRules = [
  body('report_id')
    .trim()
    .notEmpty()
    .withMessage('Please select an item to claim.'),
  body('ownership_explanation')
    .trim()
    .isLength({ min: 15, max: 2000 })
    .withMessage('Ownership explanation must be at least 15 characters.'),
  body('identifying_details')
    .trim()
    .isLength({ min: 5, max: 1000 })
    .withMessage('Please provide identifying details (at least 5 characters).'),
  body('verification_answer')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 500 }),
];

const updateClaimStatusRules = [
  param('id').trim().notEmpty().withMessage('Claim ID is required.'),
  body('status')
    .isIn(CLAIM_STATUSES)
    .withMessage(`Status must be one of: ${CLAIM_STATUSES.join(', ')}`),
  body('reviewer_notes')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Reviewer notes must be under 1000 characters.'),
  body('handover_location')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 200 }),
];

const updateUserRules = [
  param('id').isInt({ min: 1 }).withMessage('Valid user ID is required.'),
  body('full_name').optional().trim().isLength({ min: 2, max: 100 }),
  body('department').optional({ values: 'falsy' }).trim().isLength({ max: 80 }),
  body('phone')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^[0-9+\-\s()]{7,20}$/)
    .withMessage('Please enter a valid phone number.'),
  body('student_or_staff_id').optional({ values: 'falsy' }).trim().isLength({ min: 3, max: 30 }),
  body('role').optional().isIn(['student', 'staff', 'admin']),
  body('is_active').optional().isBoolean(),
];

const createCategoryRules = [
  body('name').trim().isLength({ min: 2, max: 60 }).withMessage('Category name must be 2–60 characters.'),
  body('description').optional({ values: 'falsy' }).trim().isLength({ max: 250 }),
  body('icon').optional({ values: 'falsy' }).trim().isLength({ max: 30 }),
];

const createLocationRules = [
  body('name').trim().isLength({ min: 2, max: 80 }).withMessage('Location name must be 2–80 characters.'),
  body('building').optional({ values: 'falsy' }).trim().isLength({ max: 80 }),
  body('floor').optional({ values: 'falsy' }).trim().isLength({ max: 50 }),
  body('description').optional({ values: 'falsy' }).trim().isLength({ max: 250 }),
];

const itemQueryRules = [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('type').optional().isIn(['lost', 'found', 'all']),
  query('sort').optional().isIn(['newest', 'oldest', 'title_asc', 'title_desc']),
];

module.exports = {
  registerRules,
  loginRules,
  createItemRules,
  updateItemRules,
  createClaimRules,
  updateClaimStatusRules,
  updateUserRules,
  createCategoryRules,
  createLocationRules,
  itemQueryRules,
};
