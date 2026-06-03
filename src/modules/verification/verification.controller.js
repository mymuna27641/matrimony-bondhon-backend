'use strict';

const verificationService = require('./verification.service');
const { success, created, paginated } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const submitNid = catchAsync(async (req, res) => {
  const result = await verificationService.submitNid(req.user.id, req.files);
  return created(res, result, 'NID submitted for review.');
});

const getNidStatus = catchAsync(async (req, res) => {
  const status = await verificationService.getStatus(req.user.id);
  return success(res, status);
});

const getNidQueue = catchAsync(async (req, res) => {
  const { data, pagination } = await verificationService.getQueue(req.query);
  return paginated(res, data, pagination);
});

const approveNid = catchAsync(async (req, res) => {
  await verificationService.approve(req.params.verificationId, req.user.id);
  return success(res, null, 'NID approved.');
});

const rejectNid = catchAsync(async (req, res) => {
  await verificationService.reject(req.params.verificationId, req.body.reason, req.user.id);
  return success(res, null, 'NID rejected.');
});

module.exports = { submitNid, getNidStatus, getNidQueue, approveNid, rejectNid };
