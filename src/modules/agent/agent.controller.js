'use strict';

const agentService = require('./agent.service');
const { success, created, paginated } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const getDashboard = catchAsync(async (req, res) => {
  const data = await agentService.getDashboard(req.user.id);
  return success(res, data);
});

const getReferrals = catchAsync(async (req, res) => {
  const { data, pagination } = await agentService.getReferrals(req.user.id, req.query);
  return paginated(res, data, pagination);
});

const getCommissions = catchAsync(async (req, res) => {
  const { data, pagination } = await agentService.getCommissions(req.user.id, req.query);
  return paginated(res, data, pagination);
});

const requestPayout = catchAsync(async (req, res) => {
  const payout = await agentService.requestPayout(req.user.id, req.body);
  return created(res, payout, 'Payout request submitted.');
});

const getPayouts = catchAsync(async (req, res) => {
  const { data, pagination } = await agentService.getPayouts(req.user.id, req.query);
  return paginated(res, data, pagination);
});

const updateProfile = catchAsync(async (req, res) => {
  const agent = await agentService.updateProfile(req.user.id, req.body);
  return success(res, agent);
});

const createAgent = catchAsync(async (req, res) => {
  const agent = await agentService.create(req.body, req.user.id);
  return created(res, agent, 'Agent created.');
});

const listAgents = catchAsync(async (req, res) => {
  const { data, pagination } = await agentService.list(req.query);
  return paginated(res, data, pagination);
});

const getAgent = catchAsync(async (req, res) => {
  const agent = await agentService.getById(req.params.agentId);
  return success(res, agent);
});

const updateAgent = catchAsync(async (req, res) => {
  const agent = await agentService.update(req.params.agentId, req.body, req.user.id);
  return success(res, agent);
});

const toggleAgentStatus = catchAsync(async (req, res) => {
  const agent = await agentService.toggleStatus(req.params.agentId, req.user.id);
  return success(res, agent);
});

const setCommissionRate = catchAsync(async (req, res) => {
  const rate = req.body.rate ?? req.body.commissionRate;
  const agent = await agentService.setCommissionRate(req.params.agentId, rate, req.user.id);
  return success(res, agent);
});

const approvePayout = catchAsync(async (req, res) => {
  const payout = await agentService.approvePayout(req.params.payoutId, req.body, req.user.id);
  return success(res, payout, 'Payout approved.');
});

const rejectPayout = catchAsync(async (req, res) => {
  const payout = await agentService.rejectPayout(req.params.payoutId, req.body, req.user.id);
  return success(res, payout, 'Payout rejected.');
});

module.exports = {
  getDashboard, getReferrals, getCommissions, requestPayout, getPayouts, updateProfile,
  createAgent, listAgents, getAgent, updateAgent, toggleAgentStatus, setCommissionRate,
  approvePayout, rejectPayout,
};
