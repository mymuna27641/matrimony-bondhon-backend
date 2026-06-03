'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('../../config/database');
const { ApiError } = require('../../utils/ApiError');
const { paginate, buildPaginationMeta } = require('../../utils/pagination');
const { COMMISSION_STATUS, PAYOUT_STATUS, SUBSCRIPTION_PLAN } = require('../../constants');

const toNum = (v) => (v == null ? 0 : Number(v));

// Resolve the Agent row for a logged-in agent user (req.user.id is the User id).
const getAgentByUserId = async (userId, select = undefined) => {
  const agent = await prisma.agent.findUnique({
    where: { userId },
    ...(select ? { select } : {}),
  });
  if (!agent) throw ApiError.notFound('Agent profile not found.');
  return agent;
};

// Read the platform's minimum payout threshold (BDT) from settings, default 500.
const getMinPayoutThreshold = async () => {
  const setting = await prisma.platformSetting.findUnique({ where: { key: 'min_payout_threshold' } });
  const parsed = setting ? Number(setting.value) : NaN;
  return Number.isFinite(parsed) ? parsed : 500;
};

// Sum of an agent's commissions grouped by status → { PENDING, APPROVED, PAID }.
const sumCommissionsByStatus = async (agentId) => {
  const rows = await prisma.agentCommission.groupBy({
    by: ['status'],
    where: { agentId },
    _sum: { amountBdt: true },
  });
  const totals = { PENDING: 0, APPROVED: 0, PAID: 0 };
  rows.forEach((r) => { totals[r.status] = toNum(r._sum.amountBdt); });
  return totals;
};

// ── Helpers ──────────────────────────────────────────────────────────────────

// Generate a unique referral code like "AG7K2QX9". Retries on the rare collision.
const generateReferralCode = async () => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no ambiguous 0/O/1/I
  for (let attempt = 0; attempt < 5; attempt += 1) {
    let suffix = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i += 1) suffix += alphabet[bytes[i] % alphabet.length];
    const code = `AG${suffix}`;
    const exists = await prisma.agent.findUnique({ where: { referralCode: code }, select: { id: true } });
    if (!exists) return code;
  }
  throw ApiError.internal('Could not generate a unique referral code. Please try again.');
};

// Shape returned to the admin panel: agent + linked user + referral count.
const AGENT_INCLUDE = {
  user: {
    select: {
      id: true,
      email: true,
      phone: true,
      isActive: true,
      profile: { select: { fullName: true } },
    },
  },
  _count: { select: { referrals: true, commissions: true } },
};

const serialize = (agent) => ({
  ...agent,
  commissionRate: agent.commissionRate != null ? Number(agent.commissionRate) : agent.commissionRate,
});

// ── Admin-facing operations ───────────────────────────────────────────────────

const create = async (data, adminId) => {
  const { name, phone, email, password, assignedDivision, commissionRate } = data;

  if (!email) throw ApiError.badRequest('Email is required.');
  if (!password || String(password).length < 8) {
    throw ApiError.badRequest('Password is required and must be at least 8 characters.');
  }

  const rate = commissionRate === undefined || commissionRate === null || commissionRate === ''
    ? 20
    : Number(commissionRate);
  if (Number.isNaN(rate) || rate < 0 || rate > 100) {
    throw ApiError.badRequest('Commission rate must be between 0 and 100.');
  }

  // Uniqueness checks up-front for clear error messages.
  const existingEmail = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existingEmail) throw ApiError.conflict('A user with this email already exists.');

  if (phone) {
    const existingPhone = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
    if (existingPhone) throw ApiError.conflict('A user with this phone number already exists.');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const referralCode = await generateReferralCode();

  const agent = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        phone: phone || null,
        passwordHash,
        role: 'AGENT',
        isVerified: true,
        isActive: true,
      },
      select: { id: true },
    });

    const createdAgent = await tx.agent.create({
      data: {
        userId: user.id,
        name: name || null,
        referralCode,
        assignedDivision: assignedDivision || null,
        commissionRate: rate,
        createdBy: adminId,
      },
      include: AGENT_INCLUDE,
    });

    await tx.auditLog.create({
      data: {
        adminId,
        action: 'AGENT_CREATE',
        entityType: 'Agent',
        entityId: createdAgent.id,
        newData: { email, phone: phone || null, assignedDivision: assignedDivision || null, commissionRate: rate, referralCode },
      },
    });

    return createdAgent;
  });

  return serialize(agent);
};

const list = async (query) => {
  const { skip, take } = paginate(query.page, query.limit);
  const { search, division, isActive } = query;

  const where = {};
  if (division) where.assignedDivision = division;
  if (isActive !== undefined) where.isActive = isActive === 'true' || isActive === true;
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { referralCode: { contains: search, mode: 'insensitive' } },
      { user: { email: { contains: search, mode: 'insensitive' } } },
      { user: { phone: { contains: search, mode: 'insensitive' } } },
    ];
  }

  const [agents, total] = await Promise.all([
    prisma.agent.findMany({ where, include: AGENT_INCLUDE, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.agent.count({ where }),
  ]);

  return { data: agents.map(serialize), pagination: buildPaginationMeta(total, take, skip) };
};

const getById = async (agentId) => {
  const agent = await prisma.agent.findUnique({ where: { id: agentId }, include: AGENT_INCLUDE });
  if (!agent) throw ApiError.notFound('Agent not found.');
  return serialize(agent);
};

const update = async (agentId, data, adminId) => {
  const existing = await prisma.agent.findUnique({ where: { id: agentId }, select: { id: true, userId: true } });
  if (!existing) throw ApiError.notFound('Agent not found.');

  const { name, assignedDivision, email, phone } = data;

  const agent = await prisma.$transaction(async (tx) => {
    const agentData = {};
    if (name !== undefined) agentData.name = name || null;
    if (assignedDivision !== undefined) agentData.assignedDivision = assignedDivision || null;

    if (email !== undefined || phone !== undefined) {
      const userData = {};
      if (email !== undefined) userData.email = email;
      if (phone !== undefined) userData.phone = phone || null;
      await tx.user.update({ where: { id: existing.userId }, data: userData });
    }

    const updated = await tx.agent.update({
      where: { id: agentId },
      data: agentData,
      include: AGENT_INCLUDE,
    });

    await tx.auditLog.create({
      data: { adminId, action: 'AGENT_UPDATE', entityType: 'Agent', entityId: agentId, newData: data },
    });

    return updated;
  });

  return serialize(agent);
};

const toggleStatus = async (agentId, adminId) => {
  const existing = await prisma.agent.findUnique({ where: { id: agentId }, select: { id: true, userId: true, isActive: true } });
  if (!existing) throw ApiError.notFound('Agent not found.');

  const nextActive = !existing.isActive;

  const agent = await prisma.$transaction(async (tx) => {
    const updated = await tx.agent.update({
      where: { id: agentId },
      data: { isActive: nextActive },
      include: AGENT_INCLUDE,
    });
    // Keep the agent's login account in sync with their agent status.
    await tx.user.update({ where: { id: existing.userId }, data: { isActive: nextActive } });
    await tx.auditLog.create({
      data: {
        adminId,
        action: nextActive ? 'AGENT_ACTIVATE' : 'AGENT_DEACTIVATE',
        entityType: 'Agent',
        entityId: agentId,
        oldData: { isActive: existing.isActive },
        newData: { isActive: nextActive },
      },
    });
    return updated;
  });

  return serialize(agent);
};

const setCommissionRate = async (agentId, rate, adminId) => {
  const existing = await prisma.agent.findUnique({ where: { id: agentId }, select: { id: true, commissionRate: true } });
  if (!existing) throw ApiError.notFound('Agent not found.');

  const newRate = Number(rate);
  if (Number.isNaN(newRate) || newRate < 0 || newRate > 100) {
    throw ApiError.badRequest('Commission rate must be between 0 and 100.');
  }

  const agent = await prisma.$transaction(async (tx) => {
    const updated = await tx.agent.update({
      where: { id: agentId },
      data: { commissionRate: newRate },
      include: AGENT_INCLUDE,
    });
    await tx.auditLog.create({
      data: {
        adminId,
        action: 'AGENT_SET_COMMISSION_RATE',
        entityType: 'Agent',
        entityId: agentId,
        oldData: { commissionRate: Number(existing.commissionRate) },
        newData: { commissionRate: newRate },
      },
    });
    return updated;
  });

  return serialize(agent);
};

// ── Agent-self operations ─────────────────────────────────────────────────────

const getDashboard = async (userId) => {
  const agent = await getAgentByUserId(userId);

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [totalReferrals, premiumReferrals, commissionTotals, thisMonthAgg, totalPaidOut, pendingPayouts, minPayoutThreshold, agentUser] =
    await Promise.all([
      prisma.user.count({ where: { referredByAgentId: agent.id } }),
      prisma.user.count({
        where: { referredByAgentId: agent.id, subscriptions: { some: { isActive: true } } },
      }),
      sumCommissionsByStatus(agent.id),
      prisma.agentCommission.aggregate({
        where: { agentId: agent.id, createdAt: { gte: startOfMonth }, status: { in: [COMMISSION_STATUS.APPROVED, COMMISSION_STATUS.PAID] } },
        _sum: { amountBdt: true },
      }),
      prisma.agentPayout.aggregate({
        where: { agentId: agent.id, status: PAYOUT_STATUS.PAID },
        _sum: { requestedAmount: true },
      }),
      prisma.agentPayout.count({ where: { agentId: agent.id, status: PAYOUT_STATUS.PENDING } }),
      getMinPayoutThreshold(),
      prisma.user.findUnique({ where: { id: userId }, select: { phone: true, email: true } }),
    ]);

  const availableForPayout = commissionTotals.APPROVED;

  return {
    agent: {
      id: agent.id,
      name: agent.name,
      referralCode: agent.referralCode,
      assignedDivision: agent.assignedDivision,
      commissionRate: toNum(agent.commissionRate),
      isActive: agent.isActive,
      payoutInfo: agent.payoutInfo ?? null,
      phone: agentUser?.phone ?? null,
      email: agentUser?.email ?? null,
    },
    referrals: { total: totalReferrals, premium: premiumReferrals },
    commission: {
      pending: commissionTotals.PENDING,
      approved: commissionTotals.APPROVED,
      paid: commissionTotals.PAID,
      thisMonth: toNum(thisMonthAgg._sum.amountBdt),
      totalEarned: commissionTotals.APPROVED + commissionTotals.PAID,
    },
    payout: {
      availableForPayout,
      totalPaidOut: toNum(totalPaidOut._sum.requestedAmount),
      pendingRequests: pendingPayouts,
      minThreshold: minPayoutThreshold,
      canRequest: availableForPayout >= minPayoutThreshold && pendingPayouts === 0,
    },
  };
};

const getReferrals = async (userId, query) => {
  const agent = await getAgentByUserId(userId, { id: true });
  const { skip, take } = paginate(query.page, query.limit);

  const where = { referredByAgentId: agent.id };
  if (query.from || query.to) {
    where.createdAt = {};
    if (query.from) where.createdAt.gte = new Date(query.from);
    if (query.to) where.createdAt.lte = new Date(query.to);
  }
  if (query.plan) {
    where.subscriptions = query.plan === SUBSCRIPTION_PLAN.FREE
      ? { none: { isActive: true } }
      : { some: { isActive: true, plan: { name: query.plan } } };
  }
  if (query.search) {
    where.OR = [
      { email: { contains: query.search, mode: 'insensitive' } },
      { phone: { contains: query.search, mode: 'insensitive' } },
      { profile: { fullName: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        phone: true,
        createdAt: true,
        profile: { select: { fullName: true } },
        subscriptions: {
          where: { isActive: true },
          select: { plan: { select: { name: true } } },
          orderBy: { startedAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.user.count({ where }),
  ]);

  // Commission earned per referred user (this agent only).
  const userIds = users.map((u) => u.id);
  const commissionByUser = {};
  if (userIds.length) {
    const grouped = await prisma.agentCommission.groupBy({
      by: ['referredUserId'],
      where: { agentId: agent.id, referredUserId: { in: userIds } },
      _sum: { amountBdt: true },
    });
    grouped.forEach((g) => { commissionByUser[g.referredUserId] = toNum(g._sum.amountBdt); });
  }

  const data = users.map((u) => ({
    userId: u.id,
    name: u.profile?.fullName ?? null,
    email: u.email,
    phone: u.phone,
    registeredAt: u.createdAt,
    currentPlan: u.subscriptions[0]?.plan?.name ?? SUBSCRIPTION_PLAN.FREE,
    commissionEarned: commissionByUser[u.id] ?? 0,
  }));

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

const getCommissions = async (userId, query) => {
  const agent = await getAgentByUserId(userId, { id: true });
  const { skip, take } = paginate(query.page, query.limit);

  const where = { agentId: agent.id };
  if (query.status) where.status = query.status;
  if (query.from || query.to) {
    where.createdAt = {};
    if (query.from) where.createdAt.gte = new Date(query.from);
    if (query.to) {
      const toDate = new Date(query.to);
      toDate.setHours(23, 59, 59, 999);
      where.createdAt.lte = toDate;
    }
  }

  const [rows, total] = await Promise.all([
    prisma.agentCommission.findMany({
      where,
      select: {
        id: true,
        amountBdt: true,
        ratePercentage: true,
        status: true,
        createdAt: true,
        referredUserId: true,
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.agentCommission.count({ where }),
  ]);

  // AgentCommission has no direct referredUser relation — resolve names by id.
  const userIds = [...new Set(rows.map((r) => r.referredUserId))];
  const nameById = {};
  if (userIds.length) {
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, email: true, profile: { select: { fullName: true } } },
    });
    users.forEach((u) => { nameById[u.id] = u.profile?.fullName ?? u.email ?? null; });
  }

  const data = rows.map((r) => ({
    id: r.id,
    amountBdt: toNum(r.amountBdt),
    ratePercentage: toNum(r.ratePercentage),
    status: r.status,
    createdAt: r.createdAt,
    referredUser: nameById[r.referredUserId] ?? null,
  }));

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

const requestPayout = async (userId, data) => {
  const agent = await getAgentByUserId(userId, { id: true, isActive: true });
  if (!agent.isActive) throw ApiError.forbidden('Your agent account is deactivated.');

  const { payoutMethod, payoutAccount } = data;
  if (!payoutMethod || !['BKASH', 'BANK_TRANSFER'].includes(payoutMethod)) {
    throw ApiError.badRequest('A valid payout method (BKASH or BANK_TRANSFER) is required.');
  }
  if (!payoutAccount) throw ApiError.badRequest('Payout account details are required.');

  // Block duplicate open requests.
  const existingPending = await prisma.agentPayout.findFirst({
    where: { agentId: agent.id, status: PAYOUT_STATUS.PENDING },
    select: { id: true },
  });
  if (existingPending) throw ApiError.conflict('You already have a pending payout request.');

  const [totals, minThreshold] = await Promise.all([
    sumCommissionsByStatus(agent.id),
    getMinPayoutThreshold(),
  ]);
  const available = totals.APPROVED;

  if (available < minThreshold) {
    throw ApiError.badRequest(`Minimum payout is ৳${minThreshold}. You currently have ৳${available} available.`);
  }

  const payout = await prisma.agentPayout.create({
    data: {
      agentId: agent.id,
      requestedAmount: available,
      status: PAYOUT_STATUS.PENDING,
      payoutMethod,
      payoutAccount,
    },
  });

  return { ...payout, requestedAmount: toNum(payout.requestedAmount) };
};

const getPayouts = async (userId, query) => {
  const agent = await getAgentByUserId(userId, { id: true });
  const { skip, take } = paginate(query.page, query.limit);

  const [rows, total] = await Promise.all([
    prisma.agentPayout.findMany({
      where: { agentId: agent.id },
      orderBy: { requestedAt: 'desc' },
      skip,
      take,
    }),
    prisma.agentPayout.count({ where: { agentId: agent.id } }),
  ]);

  const data = rows.map((r) => ({ ...r, requestedAmount: toNum(r.requestedAmount) }));
  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

const updateProfile = async (userId, data) => {
  const agent = await getAgentByUserId(userId, { id: true });
  const { phone, email, payoutInfo } = data;

  if (email !== undefined) {
    const conflict = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (conflict && conflict.id !== userId) throw ApiError.conflict('This email is already registered to another account.');
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (phone !== undefined || email !== undefined) {
      const userData = {};
      if (phone !== undefined) userData.phone = phone || null;
      if (email !== undefined) userData.email = email;
      await tx.user.update({ where: { id: userId }, data: userData });
    }

    const agentData = {};
    if (payoutInfo !== undefined) agentData.payoutInfo = payoutInfo;

    return tx.agent.update({
      where: { id: agent.id },
      data: agentData,
      include: AGENT_INCLUDE,
    });
  });

  return serialize(updated);
};

// ── Admin payout review ───────────────────────────────────────────────────────

const approvePayout = async (payoutId, data, adminId) => {
  const { transactionRef, adminNote } = data;

  const payout = await prisma.agentPayout.findUnique({ where: { id: payoutId } });
  if (!payout) throw ApiError.notFound('Payout request not found.');
  if (payout.status !== PAYOUT_STATUS.PENDING) {
    throw ApiError.badRequest(`Cannot approve a payout with status ${payout.status}.`);
  }

  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    // Move all APPROVED commissions for this agent to PAID
    await tx.agentCommission.updateMany({
      where: { agentId: payout.agentId, status: COMMISSION_STATUS.APPROVED },
      data: { status: COMMISSION_STATUS.PAID },
    });

    const result = await tx.agentPayout.update({
      where: { id: payoutId },
      data: {
        status: PAYOUT_STATUS.PAID,
        processedBy: adminId,
        processedAt: now,
        transactionRef: transactionRef ?? null,
        adminNote: adminNote ?? null,
      },
    });

    await tx.auditLog.create({
      data: {
        adminId,
        action: 'PAYOUT_APPROVE',
        entityType: 'AgentPayout',
        entityId: payoutId,
        newData: { status: PAYOUT_STATUS.PAID, transactionRef, adminNote },
      },
    });

    return result;
  });

  return { ...updated, requestedAmount: toNum(updated.requestedAmount) };
};

const rejectPayout = async (payoutId, data, adminId) => {
  const { adminNote } = data;
  if (!adminNote) throw ApiError.badRequest('A reason (adminNote) is required when rejecting a payout.');

  const payout = await prisma.agentPayout.findUnique({ where: { id: payoutId } });
  if (!payout) throw ApiError.notFound('Payout request not found.');
  if (payout.status !== PAYOUT_STATUS.PENDING) {
    throw ApiError.badRequest(`Cannot reject a payout with status ${payout.status}.`);
  }

  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.agentPayout.update({
      where: { id: payoutId },
      data: {
        status: PAYOUT_STATUS.REJECTED,
        processedBy: adminId,
        processedAt: now,
        adminNote,
      },
    });

    await tx.auditLog.create({
      data: {
        adminId,
        action: 'PAYOUT_REJECT',
        entityType: 'AgentPayout',
        entityId: payoutId,
        newData: { status: PAYOUT_STATUS.REJECTED, adminNote },
      },
    });

    return result;
  });

  return { ...updated, requestedAmount: toNum(updated.requestedAmount) };
};

module.exports = {
  getDashboard, getReferrals, getCommissions, requestPayout, getPayouts, updateProfile,
  create, list, getById, update, toggleStatus, setCommissionRate, approvePayout, rejectPayout,
};
