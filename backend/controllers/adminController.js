'use strict';

const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const adminService = require('../services/adminService');
const activityService = require('../services/activityService');
const { streamObjectsAsCsv, readLogTail } = require('../services/fileStreamService');

const getDashboard = asyncHandler(async (_req, res) => {
  const data = await adminService.getAdminDashboard();
  res.status(200).json({
    success: true,
    data,
  });
});

const getStatistics = asyncHandler(async (_req, res) => {
  const data = await adminService.getAdminDashboard();
  res.status(200).json({
    success: true,
    data: {
      summary: data.summary,
      charts: data.charts,
      health: data.health,
    },
  });
});

const getActivityLogs = asyncHandler(async (req, res) => {
  const data = await activityService.queryActivityLogs(req.query);
  res.status(200).json({
    success: true,
    data: data.logs,
    pagination: {
      total: data.total,
      page: data.page,
      limit: data.limit,
      pages: data.pages,
    },
    mongo_connected: data.mongoConnected,
  });
});

const exportReportsCsv = asyncHandler(async (_req, res) => {
  const rows = await adminService.getAllReportsForExport();
  const columns = [
    { key: 'report_code', label: 'Report Code' },
    { key: 'report_type', label: 'Type' },
    { key: 'title', label: 'Item Name' },
    { key: 'category_name', label: 'Category' },
    { key: 'location_name', label: 'Location' },
    { key: 'status', label: 'Status' },
    { key: 'event_date', label: 'Event Date' },
    { key: 'reporter_name', label: 'Reported By' },
    { key: 'reporter_email', label: 'Reporter Email' },
    { key: 'contact_info', label: 'Contact Info' },
    { key: 'short_description', label: 'Description' },
    { key: 'created_at', label: 'Created At' },
  ];
  await streamObjectsAsCsv(rows, columns, `campusfind-reports-${Date.now()}.csv`, res);
});

const getServerLogs = asyncHandler(async (req, res) => {
  const logType = req.query.type === 'error' ? 'error.log' : 'access.log';
  const maxLines = Math.min(parseInt(req.query.lines, 10) || 100, 300);
  const lines = await readLogTail(logType, maxLines);
  res.status(200).json({
    success: true,
    data: { file: logType, lines },
  });
});

const createCategory = asyncHandler(async (req, res) => {
  const category = await adminService.createCategory(req.body, req.user, req.ip);
  res.status(201).json({
    success: true,
    message: 'Category added successfully.',
    data: category,
  });
});

const deleteCategory = asyncHandler(async (req, res) => {
  const deleted = await adminService.deleteCategory(Number(req.params.id), req.user, req.ip);
  if (!deleted) throw ApiError.notFound('Category not found.');
  res.status(200).json({
    success: true,
    message: 'Category deleted successfully.',
  });
});

const createLocation = asyncHandler(async (req, res) => {
  const location = await adminService.createLocation(req.body, req.user, req.ip);
  res.status(201).json({
    success: true,
    message: 'Campus location added successfully.',
    data: location,
  });
});

const deleteLocation = asyncHandler(async (req, res) => {
  const deleted = await adminService.deleteLocation(Number(req.params.id), req.user, req.ip);
  if (!deleted) throw ApiError.notFound('Location not found.');
  res.status(200).json({
    success: true,
    message: 'Campus location deleted successfully.',
  });
});

module.exports = {
  getDashboard,
  getStatistics,
  getActivityLogs,
  exportReportsCsv,
  getServerLogs,
  createCategory,
  deleteCategory,
  createLocation,
  deleteLocation,
};
