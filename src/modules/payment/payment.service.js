'use strict';

const prisma = require('../../config/database');
const { config } = require('../../config');
const { ApiError } = require('../../utils/ApiError');
const logger = require('../../config/logger');
const { paginate, buildPaginationMeta } = require('../../utils/pagination');
const notificationService = require('../notification/notification.service');
const { enqueueNotificationEmail } = require('../../queues/email.queue');

// ─── Subscription activation ─────────────────────────────────────────────────

const activateSubscription = async (payment, gatewayTxId) => {
  const { id: paymentId, userId, planId } = payment;
  const plan = payment.plan;

  const now = new Date();
  const expiresAt = new Date(now);
  expiresAt.setMonth(expiresAt.getMonth() + plan.durationMonths);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, referredByAgentId: true },
  });

  await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: paymentId },
      data: { status: 'SUCCESS', gatewayTransactionId: gatewayTxId },
    });

    await tx.subscription.updateMany({
      where: { userId, isActive: true },
      data: { isActive: false },
    });

    await tx.subscription.create({
      data: { userId, planId, paymentId, startedAt: now, expiresAt, isActive: true },
    });

    await tx.userProfile.updateMany({
      where: { userId },
      data: { premiumBadge: true },
    });

    if (user?.referredByAgentId && Number(payment.amountBdt) > 0) {
      const agent = await tx.agent.findUnique({
        where: { id: user.referredByAgentId },
        select: { id: true, commissionRate: true, isActive: true },
      });
      if (agent?.isActive) {
        const amountBdt = (Number(payment.amountBdt) * Number(agent.commissionRate)) / 100;
        await tx.agentCommission.create({
          data: {
            agentId: agent.id,
            paymentId,
            referredUserId: userId,
            amountBdt,
            ratePercentage: agent.commissionRate,
            status: 'PENDING',
          },
        });
        await tx.payment.update({ where: { id: paymentId }, data: { agentId: agent.id } });
      }
    }
  });

  notificationService.create(
    userId,
    'ACCOUNT_ACTION',
    `${plan.name} Plan Activated!`,
    `Your ${plan.name} subscription is now active. Enjoy premium features until ${expiresAt.toLocaleDateString('en-BD')}.`,
  ).catch(() => {});

  if (user?.email) {
    enqueueNotificationEmail(
      user.email,
      `Premium Subscription Activated – BondhonApp`,
      `Your ${plan.name} plan is now active and expires on ${expiresAt.toLocaleDateString('en-BD')}. Enjoy unlimited features!`,
    ).catch(() => {});
  }
};

// ─── SSLCommerz validation helper ────────────────────────────────────────────

const validateWithSslCommerz = async (valId) => {
  const { storeId, storePassword, isSandbox } = config.sslcommerz;
  const base = isSandbox
    ? 'https://sandbox.sslcommerz.com'
    : 'https://securepay.sslcommerz.com';

  const params = new URLSearchParams({
    val_id: valId,
    store_id: storeId,
    store_passwd: storePassword,
    format: 'json',
  });

  const resp = await fetch(`${base}/validator/api/validationserverAPI.php?${params}`);
  return resp.json();
};

// ─── Core logic shared by IPN webhook and browser redirect ──────────────────

const processSslCommerzPayment = async (payload) => {
  const { val_id, status, value_a: paymentId } = payload;

  if (!paymentId) {
    logger.warn('SSLCommerz webhook missing value_a (paymentId)', { payload });
    return;
  }

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { plan: true },
  });

  if (!payment) {
    logger.warn('SSLCommerz webhook: payment not found', { paymentId });
    return;
  }

  // Idempotent: skip if already processed
  if (payment.status !== 'PENDING') return;

  if (status !== 'VALID' && status !== 'VALIDATED') {
    await prisma.payment.update({
      where: { id: paymentId },
      data: { status: 'FAILED', gatewayTransactionId: val_id || null },
    });
    return;
  }

  // Confirm with SSLCommerz validation API
  let validation;
  try {
    validation = await validateWithSslCommerz(val_id);
  } catch (err) {
    logger.error('SSLCommerz validation API error', { err: err.message, paymentId });
    throw err;
  }

  if (validation.status !== 'VALID' && validation.status !== 'VALIDATED') {
    logger.warn('SSLCommerz validation rejected', { validation, paymentId });
    await prisma.payment.update({
      where: { id: paymentId },
      data: { status: 'FAILED', gatewayTransactionId: val_id },
    });
    return;
  }

  await activateSubscription(payment, val_id);
};

// ─── Public service functions ─────────────────────────────────────────────────

const handleWebhook = async (gateway, payload) => {
  if (gateway === 'sslcommerz') {
    await processSslCommerzPayment(payload);
  }
  // ShurjoPay can be added here later
};

const handleReturn = async (type, payload) => {
  const { value_a: paymentId } = payload;

  if (type === 'success') {
    await processSslCommerzPayment(payload);
    return `${config.clientWebUrl}/subscription/success?paymentId=${paymentId || ''}`;
  }

  if (type === 'fail' || type === 'cancel') {
    if (paymentId) {
      await prisma.payment.updateMany({
        where: { id: paymentId, status: 'PENDING' },
        data: { status: 'FAILED' },
      });
    }
    return `${config.clientWebUrl}/subscription/fail?paymentId=${paymentId || ''}`;
  }

  return `${config.clientWebUrl}/subscription`;
};

const getHistory = async (userId, query = {}) => {
  const { page, limit, status } = query;
  const { skip, take } = paginate(page, limit);

  const where = { userId, ...(status && { status }) };

  const [data, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        amountBdt: true,
        paymentMethod: true,
        gateway: true,
        gatewayTransactionId: true,
        status: true,
        createdAt: true,
        plan: { select: { id: true, name: true, durationMonths: true } },
      },
    }),
    prisma.payment.count({ where }),
  ]);

  return {
    data: data.map((p) => ({ ...p, amountBdt: Number(p.amountBdt) })),
    pagination: buildPaginationMeta(total, take, skip),
  };
};

const getById = async (userId, paymentId) => {
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, userId },
    select: {
      id: true,
      amountBdt: true,
      paymentMethod: true,
      gateway: true,
      gatewayTransactionId: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      plan: { select: { id: true, name: true, durationMonths: true } },
    },
  });
  if (!payment) throw ApiError.notFound('Payment not found.');
  return { ...payment, amountBdt: Number(payment.amountBdt) };
};

module.exports = { handleWebhook, handleReturn, getHistory, getById };
