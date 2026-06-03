'use strict';

const subscriptionService = require('./subscription.service');
const { success } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const getPlans = catchAsync(async (_req, res) => {
  const plans = await subscriptionService.getActivePlans();
  return success(res, plans);
});

const getMySubscription = catchAsync(async (req, res) => {
  const sub = await subscriptionService.getActive(req.user.id);
  return success(res, sub);
});

const initCheckout = catchAsync(async (req, res) => {
  const result = await subscriptionService.initCheckout(req.user.id, req.body);
  return success(res, result);
});

module.exports = { getPlans, getMySubscription, initCheckout };
