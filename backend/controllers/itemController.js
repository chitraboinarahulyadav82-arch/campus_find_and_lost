'use strict';

const asyncHandler = require('../utils/asyncHandler');
const itemService = require('../services/itemService');
const matchService = require('../services/matchService');

const createItem = asyncHandler(async (req, res) => {
  const result = await itemService.createItemReport(
    req.body,
    req.user,
    req.file || null,
    req.ip
  );

  res.status(201).json({
    success: true,
    message: `${req.body.report_type === 'lost' ? 'Lost' : 'Found'} item report submitted successfully.`,
    data: result.item,
    possible_matches: result.possible_matches,
    duplicate_warnings: result.duplicate_warnings,
  });
});

const getItems = asyncHandler(async (req, res) => {
  const result = await itemService.listItems(req.query, req.user || null);
  res.status(200).json({
    success: true,
    data: result.items,
    pagination: result.pagination,
    source: result.source,
  });
});

const getItem = asyncHandler(async (req, res) => {
  const item = await itemService.getItemById(req.params.id, req.user || null);
  res.status(200).json({
    success: true,
    data: item,
  });
});

const updateItem = asyncHandler(async (req, res) => {
  const updated = await itemService.updateItemReport(
    req.params.id,
    req.body,
    req.user,
    req.file || null,
    req.ip
  );
  res.status(200).json({
    success: true,
    message: 'Item report updated successfully.',
    data: updated,
  });
});

const deleteItem = asyncHandler(async (req, res) => {
  const result = await itemService.deleteItemReport(req.params.id, req.user, req.ip);
  res.status(200).json({
    success: true,
    message: 'Item report removed successfully.',
    data: result,
  });
});

const checkMatches = asyncHandler(async (req, res) => {
  const { report_type = 'lost', title = '', description = '', category_id, location_id, event_date, brand = '', color = '' } = req.body;
  const draft = { report_type, title, description, category_id, location_id, event_date, brand, color };

  const [possibleMatches, duplicates] = await Promise.all([
    matchService.findPossibleMatches(draft, { limit: 5 }),
    matchService.detectDuplicates(draft, { threshold: 52 }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      possible_matches: possibleMatches,
      duplicate_warnings: duplicates,
    },
  });
});

module.exports = {
  createItem,
  getItems,
  getItem,
  updateItem,
  deleteItem,
  checkMatches,
};
