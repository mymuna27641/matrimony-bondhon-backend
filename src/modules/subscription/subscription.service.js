'use strict';

const prisma = require('../../config/database');
const { config } = require('../../config');
const { ApiError } = require('../../utils/ApiError');
const logger = require('../../config/logger');

const getActivePlans = async () => {
  return prisma.subscriptionPlan.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
  });
};

const getActive = async (userId) => {
  return prisma.subscription.findFirst({
    where: { userId, isActive: true, expiresAt: { gt: new Date() } },
    include: { plan: true },
    orderBy: { expiresAt: 'desc' },
  });
};

const VALID_PAYMENT_METHODS = ['BKASH', 'NAGAD', 'ROCKET', 'VISA', 'MASTERCARD'];

const initCheckout = async (userId, { planId, paymentMethod }) => {
  const methodUpper = paymentMethod?.toUpperCase();
  if (!methodUpper || !VALID_PAYMENT_METHODS.includes(methodUpper)) {
    throw ApiError.badRequest(`Payment method must be one of: ${VALID_PAYMENT_METHODS.join(', ')}.`);
  }

  const { storeId, storePassword, isSandbox } = config.sslcommerz;
  if (!storeId || !storePassword) {
    throw ApiError.internal('Payment gateway is not configured. Contact support.');
  }

  // Prevent paying for a new plan while already on an active subscription
  const existingActive = await prisma.subscription.findFirst({
    where: { userId, isActive: true, expiresAt: { gt: new Date() } },
    select: { id: true, expiresAt: true },
  });
  if (existingActive) {
    throw ApiError.conflict(
      `You already have an active subscription that expires on ${existingActive.expiresAt.toISOString().split('T')[0]}. ` +
      'It will renew automatically or you can upgrade after it expires.'
    );
  }

  const [plan, user] = await Promise.all([
    prisma.subscriptionPlan.findUnique({ where: { id: planId } }),
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        phone: true,
        profile: { select: { fullName: true } },
      },
    }),
  ]);

  if (!plan || !plan.isActive) throw ApiError.notFound('Plan not found or no longer available.');

  const payment = await prisma.payment.create({
    data: {
      userId,
      planId,
      amountBdt: plan.priceBdt,
      paymentMethod: methodUpper,
      status: 'PENDING',
      gateway: 'SSLCOMMERZ',
    },
  });

  const baseUrl = isSandbox
    ? 'https://sandbox.sslcommerz.com'
    : 'https://securepay.sslcommerz.com';

  const customerName = user?.profile?.fullName || user?.email?.split('@')[0] || 'Customer';
  const customerEmail = user?.email || 'noreply@bondhonapp.com';
  const customerPhone = user?.phone || '01700000000';

  const body = new URLSearchParams({
    store_id: storeId,
    store_passwd: storePassword,
    total_amount: String(Number(plan.priceBdt)),
    currency: 'BDT',
    tran_id: payment.id.replace(/-/g, ''),
    value_a: payment.id,
    success_url: `${config.serverUrl}${config.apiPrefix}/payments/sslcommerz/success`,
    fail_url: `${config.serverUrl}${config.apiPrefix}/payments/sslcommerz/fail`,
    cancel_url: `${config.serverUrl}${config.apiPrefix}/payments/sslcommerz/cancel`,
    ipn_url: `${config.serverUrl}${config.apiPrefix}/payments/webhook/sslcommerz`,
    product_name: `BondhonApp ${plan.name} Subscription`,
    product_category: 'Subscription',
    product_profile: 'non-physical-goods',
    cus_name: customerName,
    cus_email: customerEmail,
    cus_phone: customerPhone,
    cus_add1: 'Bangladesh',
    cus_city: 'Dhaka',
    cus_country: 'Bangladesh',
    ship_name: customerName,
    ship_add1: 'Bangladesh',
    ship_city: 'Dhaka',
    ship_country: 'Bangladesh',
    shipping_method: 'NO',
    num_of_item: '1',
  });

  let gatewayData;
  try {
    const resp = await fetch(`${baseUrl}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    gatewayData = await resp.json();
  } catch (err) {
    logger.error('SSLCommerz API unreachable', { err: err.message, paymentId: payment.id });
    await prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
    throw ApiError.internal('Could not connect to payment gateway. Please try again.');
  }

  if (gatewayData.status !== 'SUCCESS' || !gatewayData.GatewayPageURL) {
    logger.error('SSLCommerz init failed', { response: gatewayData, paymentId: payment.id });
    await prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
    throw ApiError.internal('Payment gateway rejected the request. Please try again.');
  }

  // Persist gateway session token for debugging
  await prisma.payment.update({
    where: { id: payment.id },
    data: { metadata: { sessionKey: gatewayData.sessionkey } },
  });

  return {
    paymentId: payment.id,
    redirectUrl: gatewayData.GatewayPageURL,
    amount: Number(plan.priceBdt),
    planName: plan.name,
  };
};

module.exports = { getActivePlans, getActive, initCheckout };
