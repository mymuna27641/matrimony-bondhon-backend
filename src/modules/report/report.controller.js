'use strict';

const reportService = require('./report.service');
const { success, created, paginated } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const fileReport = catchAsync(async (req, res) => {
  const report = await reportService.file(req.user.id, req.params.reportedUserId, req.body);
  return created(res, report, 'Report filed.');
});

const blockUser = catchAsync(async (req, res) => {
  await reportService.block(req.user.id, req.params.targetUserId);
  return success(res, null, 'User blocked.');
});

const unblockUser = catchAsync(async (req, res) => {
  await reportService.unblock(req.user.id, req.params.targetUserId);
  return success(res, null, 'User unblocked.');
});

const getBlockedList = catchAsync(async (req, res) => {
  const { data, pagination } = await reportService.getBlockedList(req.user.id, req.query);
  return paginated(res, data, pagination);
});

const listReports = catchAsync(async (req, res) => {
  const { data, pagination } = await reportService.list(req.query);
  return paginated(res, data, pagination);
});

const reviewReport = catchAsync(async (req, res) => {
  const report = await reportService.review(req.params.reportId, req.body, req.user.id);
  return success(res, report);
});

module.exports = { fileReport, blockUser, unblockUser, getBlockedList, listReports, reviewReport };
