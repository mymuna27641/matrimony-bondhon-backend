'use strict';

const paymentService = require('./payment.service');
const { success, paginated } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');
const logger = require('../../config/logger');

const sslCommerzWebhook = catchAsync(async (req, res) => {
  await paymentService.handleWebhook('sslcommerz', req.body);
  return res.status(200).send('OK');
});

// Browser redirect handlers — SSLCommerz POSTs to these after payment
const sslCommerzReturn = async (req, res) => {
  const type = req.path.includes('fail') ? 'fail' : req.path.includes('cancel') ? 'cancel' : 'success';
  try {
    const redirectUrl = await paymentService.handleReturn(type, req.body);
    return res.redirect(303, redirectUrl);
  } catch (err) {
    logger.error('SSLCommerz return handler error', { err: err.message });
    return res.redirect(303, `${process.env.CLIENT_WEB_URL || 'http://localhost:5173'}/subscription/fail`);
  }
};

const shurjopayWebhook = catchAsync(async (req, res) => {
  await paymentService.handleWebhook('shurjopay', req.body);
  return res.status(200).send('OK');
});

const getHistory = catchAsync(async (req, res) => {
  const { data, pagination } = await paymentService.getHistory(req.user.id, req.query);
  return paginated(res, data, pagination);
});

const getById = catchAsync(async (req, res) => {
  const payment = await paymentService.getById(req.user.id, req.params.paymentId);
  return success(res, payment);
});

module.exports = { sslCommerzWebhook, sslCommerzReturn, shurjopayWebhook, getHistory, getById };
