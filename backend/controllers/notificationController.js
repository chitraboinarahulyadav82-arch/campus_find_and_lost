'use strict';

const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const notificationService = require('../services/notificationService');

const getNotifications = asyncHandler(async (req, res) => {
  const unreadOnly = req.query.unread === 'true';
  const result = await notificationService.getUserNotifications(req.user.id, {
    unreadOnly,
    limit: req.query.limit || 50,
  });
  res.status(200).json({
    success: true,
    data: result.notifications,
    unread_count: result.unread_count,
  });
});

const markAsRead = asyncHandler(async (req, res) => {
  const updated = await notificationService.markNotificationRead(Number(req.params.id), req.user.id);
  if (!updated) throw ApiError.notFound('Notification not found.');
  res.status(200).json({
    success: true,
    message: 'Notification marked as read.',
  });
});

const markAllAsRead = asyncHandler(async (req, res) => {
  const count = await notificationService.markAllNotificationsRead(req.user.id);
  res.status(200).json({
    success: true,
    message: `${count} notification(s) marked as read.`,
    updated_count: count,
  });
});

module.exports = {
  getNotifications,
  markAsRead,
  markAllAsRead,
};
