'use strict';

const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/authService');
const adminService = require('../services/adminService');

const register = asyncHandler(async (req, res) => {
  const result = await authService.registerStudent(req.body, req.ip);
  res.status(201).json({
    success: true,
    message: 'Registration successful! Welcome to CampusFind.',
    data: result,
  });
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.loginUser(req.body, req.ip);
  res.status(200).json({
    success: true,
    message: 'Login successful.',
    data: result,
  });
});

const logout = asyncHandler(async (req, res) => {
  await authService.logoutUser(req.token, req.user, req.ip);
  res.status(200).json({
    success: true,
    message: 'Logged out successfully. Your token has been revoked.',
  });
});

const getProfile = asyncHandler(async (req, res) => {
  const dashboard = await adminService.getStudentDashboard(req.user.id);
  res.status(200).json({
    success: true,
    data: {
      user: authService.sanitizeUser(req.user),
      stats: dashboard.stats,
      recent_reports: dashboard.recent_reports,
      recent_claims: dashboard.recent_claims,
    },
  });
});

const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(
    req.user.id,
    req.body.current_password,
    req.body.new_password,
    req.user,
    req.ip
  );
  res.status(200).json({
    success: true,
    message: 'Password updated successfully.',
  });
});

module.exports = {
  register,
  login,
  logout,
  getProfile,
  changePassword,
};
