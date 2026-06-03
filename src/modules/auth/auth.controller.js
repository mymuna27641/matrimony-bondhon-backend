'use strict';

const authService = require('./auth.service');
const { success } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const register = catchAsync(async (req, res) => {
  const result = await authService.register(req.validated.body);
  return success(res, result, 'Registration successful. Please verify your email.', 201);
});

const verifyOtp = catchAsync(async (req, res) => {
  const result = await authService.verifyOtp(req.validated.body);
  return success(res, result, 'Email verified successfully.');
});

const resendOtp = catchAsync(async (req, res) => {
  await authService.resendOtp(req.validated.body);
  return success(res, null, 'OTP resent to your email.');
});

const login = catchAsync(async (req, res) => {
  const result = await authService.login(req.validated.body);
  return success(res, result, 'Login successful.');
});

const refreshToken = catchAsync(async (req, res) => {
  const result = await authService.refreshToken(req.validated.body.refreshToken);
  return success(res, result, 'Token refreshed.');
});

const forgotPassword = catchAsync(async (req, res) => {
  await authService.forgotPassword(req.validated.body.email);
  return success(res, null, 'If that email exists, an OTP has been sent.');
});

const resetPassword = catchAsync(async (req, res) => {
  await authService.resetPassword(req.validated.body);
  return success(res, null, 'Password reset successfully.');
});

const logout = catchAsync(async (req, res) => {
  await authService.logout(req.body.refreshToken, req.user.id);
  return success(res, null, 'Logged out.');
});

const getMe = catchAsync(async (req, res) => {
  const user = await authService.getMe(req.user.id);
  return success(res, user);
});

module.exports = { register, verifyOtp, resendOtp, login, refreshToken, forgotPassword, resetPassword, logout, getMe };
