'use strict';

const connectionService = require('./connection.service');
const { success, created, paginated } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const sendInterest = catchAsync(async (req, res) => {
  const interest = await connectionService.sendInterest(req.user.id, req.params.receiverId);
  return created(res, interest, 'Interest sent.');
});

const respondToInterest = catchAsync(async (req, res) => {
  const result = await connectionService.respond(req.user.id, req.params.interestId, req.body.action);
  return success(res, result);
});

const getReceivedInterests = catchAsync(async (req, res) => {
  const { data, pagination } = await connectionService.getReceived(req.user.id, req.query);
  return paginated(res, data, pagination);
});

const getSentInterests = catchAsync(async (req, res) => {
  const { data, pagination } = await connectionService.getSent(req.user.id, req.query);
  return paginated(res, data, pagination);
});

const getConnections = catchAsync(async (req, res) => {
  const { data, pagination } = await connectionService.getConnections(req.user.id, req.query);
  return paginated(res, data, pagination);
});

const removeConnection = catchAsync(async (req, res) => {
  await connectionService.remove(req.user.id, req.params.connectionId);
  return success(res, null, 'Connection removed.');
});

module.exports = { sendInterest, respondToInterest, getReceivedInterests, getSentInterests, getConnections, removeConnection };
