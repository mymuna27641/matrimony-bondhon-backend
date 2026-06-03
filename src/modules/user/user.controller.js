'use strict';

const userService = require('./user.service');
const { success, paginated } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const list = catchAsync(async (req, res) => {
  const { data, pagination } = await userService.list(req.query);
  return paginated(res, data, pagination);
});

const getById = catchAsync(async (req, res) => {
  const user = await userService.getById(req.params.id);
  return success(res, user);
});

const changePassword = catchAsync(async (req, res) => {
  await userService.changePassword(req.user.id, req.body);
  return success(res, null, 'Password changed.');
});

const deactivateAccount = catchAsync(async (req, res) => {
  await userService.deactivate(req.user.id);
  return success(res, null, 'Account deactivated.');
});

const toggleStatus = catchAsync(async (req, res) => {
  const user = await userService.toggleStatus(req.params.id, req.body, req.user.id);
  return success(res, user);
});

const grantPremium = catchAsync(async (req, res) => {
  const sub = await userService.grantPremium(req.params.id, req.body, req.user.id);
  return success(res, sub, 'Premium granted.');
});

const updateSettings = catchAsync(async (req, res) => {
  await userService.updateSettings(req.user.id, req.body);
  return success(res, null, 'Settings saved.');
});

module.exports = { list, getById, changePassword, deactivateAccount, toggleStatus, grantPremium, updateSettings };
