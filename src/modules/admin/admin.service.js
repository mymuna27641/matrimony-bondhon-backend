'use strict';

const prisma = require('../../config/database');
const { ApiError } = require('../../utils/ApiError');
const { paginate, buildPaginationMeta } = require('../../utils/pagination');
const notificationService = require('../notification/notification.service');
const { enqueueNotificationEmail } = require('../../queues/email.queue');

const getDashboard = async () => {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekStart = new Date(todayStart);
  weekStart.setDate(todayStart.getDate() - 6);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);

  const [
    totalUsers,
    activeSubs,
    newToday,
    newWeek,
    newMonth,
    revToday,
    revWeek,
    revMonth,
    revYear,
    revByMethod,
    pendingNid,
    pendingReports,
    pendingStories,
    topAgentGroups,
    dau,
  ] = await Promise.all([
    prisma.user.count({ where: { role: 'USER' } }),
    prisma.subscription.findMany({
      where: { isActive: true, expiresAt: { gte: now } },
      select: { userId: true, plan: { select: { name: true } } },
    }),
    prisma.user.count({ where: { role: 'USER', createdAt: { gte: todayStart } } }),
    prisma.user.count({ where: { role: 'USER', createdAt: { gte: weekStart } } }),
    prisma.user.count({ where: { role: 'USER', createdAt: { gte: monthStart } } }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS', createdAt: { gte: todayStart } }, _sum: { amountBdt: true } }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS', createdAt: { gte: weekStart } }, _sum: { amountBdt: true } }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS', createdAt: { gte: monthStart } }, _sum: { amountBdt: true } }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS', createdAt: { gte: yearStart } }, _sum: { amountBdt: true } }),
    prisma.payment.groupBy({
      by: ['paymentMethod'],
      where: { status: 'SUCCESS' },
      _sum: { amountBdt: true },
    }),
    prisma.nidVerification.count({ where: { status: 'PENDING' } }),
    prisma.report.count({ where: { status: 'PENDING' } }),
    prisma.successStory.count({ where: { status: 'PENDING' } }),
    prisma.user.groupBy({
      by: ['referredByAgentId'],
      where: { referredByAgentId: { not: null }, createdAt: { gte: monthStart } },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
      take: 5,
    }),
    prisma.userProfile.count({ where: { lastActiveAt: { gte: todayStart } } }),
  ]);

  const premiumSubSet = new Set(
    activeSubs.filter((s) => s.plan.name !== 'FREE').map((s) => s.userId),
  );
  const premiumUsers = premiumSubSet.size;
  const freeUsers = totalUsers - premiumUsers;
  const activePremiumSubscriptions = activeSubs.filter((s) => s.plan.name !== 'FREE').length;

  const subscriptionsByPlan = activeSubs.reduce((acc, s) => {
    acc[s.plan.name] = (acc[s.plan.name] || 0) + 1;
    return acc;
  }, {});

  const revenueByMethod = revByMethod.reduce((acc, r) => {
    acc[r.paymentMethod] = Number(r._sum.amountBdt || 0);
    return acc;
  }, {});

  const agentIds = topAgentGroups.map((r) => r.referredByAgentId).filter(Boolean);
  const agentRecords = agentIds.length
    ? await prisma.agent.findMany({ where: { id: { in: agentIds } }, select: { id: true, name: true } })
    : [];
  const agentMap = Object.fromEntries(agentRecords.map((a) => [a.id, a.name ?? 'Unknown']));
  const topAgents = topAgentGroups.map((r) => ({
    agentId: r.referredByAgentId,
    name: agentMap[r.referredByAgentId] ?? 'Unknown',
    referralCount: r._count.id,
  }));

  return {
    totalUsers,
    freeUsers,
    premiumUsers,
    newUsersToday: newToday,
    newUsersThisWeek: newWeek,
    newUsersThisMonth: newMonth,
    activePremiumSubscriptions,
    subscriptionsByPlan,
    revenueToday: Number(revToday._sum.amountBdt || 0),
    revenueThisWeek: Number(revWeek._sum.amountBdt || 0),
    revenueThisMonth: Number(revMonth._sum.amountBdt || 0),
    revenueThisYear: Number(revYear._sum.amountBdt || 0),
    revenueByMethod,
    pendingNidVerifications: pendingNid,
    pendingReports,
    pendingStories,
    topAgents,
    dau,
  };
};
const getSettings = async () => { throw new Error('Not implemented'); };
const updateSetting = async (_key, _value, _adminId) => { throw new Error('Not implemented'); };
const getBanners = async () => { throw new Error('Not implemented'); };
const createBanner = async (_data, _adminId) => { throw new Error('Not implemented'); };
const updateBanner = async (_bannerId, _data) => { throw new Error('Not implemented'); };
const deleteBanner = async (_bannerId) => { throw new Error('Not implemented'); };
const getAnnouncements = async () => { throw new Error('Not implemented'); };
const createAnnouncement = async (_data, _adminId) => { throw new Error('Not implemented'); };
const deleteAnnouncement = async (_announcementId) => { throw new Error('Not implemented'); };
// ── Shared helpers ────────────────────────────────────────────────────────────

const parseDateRange = (from, to) => {
  const fromDate = from ? new Date(from) : new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  fromDate.setHours(0, 0, 0, 0);
  const toDate = to ? new Date(to) : new Date();
  toDate.setHours(23, 59, 59, 999);
  return { fromDate, toDate };
};

const bucketKey = (date, groupBy) => {
  const d = new Date(date);
  if (groupBy === 'day') return d.toISOString().slice(0, 10);
  if (groupBy === 'week') {
    // ISO week: Monday start
    const copy = new Date(d);
    copy.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return copy.toISOString().slice(0, 10);
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// ── Reports ───────────────────────────────────────────────────────────────────

const userGrowthReport = async (query) => {
  const { from, to, groupBy = 'month' } = query;
  const { fromDate, toDate } = parseDateRange(from, to);

  const [usersInRange, baseline] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'USER', createdAt: { gte: fromDate, lte: toDate } },
      select: { createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.user.count({ where: { role: 'USER', createdAt: { lt: fromDate } } }),
  ]);

  const buckets = {};
  for (const u of usersInRange) {
    const key = bucketKey(u.createdAt, groupBy);
    buckets[key] = (buckets[key] || 0) + 1;
  }

  let running = baseline;
  return Object.entries(buckets)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, newUsers]) => {
      running += newUsers;
      return { date, newUsers, totalUsers: running };
    });
};

const revenueReport = async (query) => {
  const { from, to, groupBy = 'month' } = query;
  const { fromDate, toDate } = parseDateRange(from, to);

  const payments = await prisma.payment.findMany({
    where: { status: 'SUCCESS', createdAt: { gte: fromDate, lte: toDate } },
    select: { amountBdt: true, paymentMethod: true, createdAt: true, plan: { select: { name: true } } },
    orderBy: { createdAt: 'asc' },
  });

  const total = payments.reduce((s, p) => s + Number(p.amountBdt), 0);

  const byPlan = {};
  const byMethod = {};
  const timeBuckets = {};

  for (const p of payments) {
    const amt = Number(p.amountBdt);
    byPlan[p.plan.name] = (byPlan[p.plan.name] || 0) + amt;
    byMethod[p.paymentMethod] = (byMethod[p.paymentMethod] || 0) + amt;
    const key = bucketKey(p.createdAt, groupBy);
    timeBuckets[key] = (timeBuckets[key] || 0) + amt;
  }

  const timeSeries = Object.entries(timeBuckets)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, revenue]) => ({ date, revenue }));

  return { total, byPlan, byMethod, timeSeries };
};

const agentPerformanceReport = async (query) => {
  const { from, to } = query;
  const { fromDate, toDate } = parseDateRange(from, to);

  const [agents, referralGroups, paidGroups, commissionGroups] = await Promise.all([
    prisma.agent.findMany({ select: { id: true, name: true } }),
    prisma.user.groupBy({
      by: ['referredByAgentId'],
      where: { referredByAgentId: { not: null }, createdAt: { gte: fromDate, lte: toDate } },
      _count: { id: true },
    }),
    prisma.payment.groupBy({
      by: ['agentId'],
      where: { agentId: { not: null }, status: 'SUCCESS', createdAt: { gte: fromDate, lte: toDate } },
      _count: { id: true },
    }),
    prisma.agentCommission.groupBy({
      by: ['agentId'],
      where: { createdAt: { gte: fromDate, lte: toDate } },
      _sum: { amountBdt: true },
    }),
  ]);

  const refMap = Object.fromEntries(referralGroups.map((r) => [r.referredByAgentId, r._count.id]));
  const paidMap = Object.fromEntries(paidGroups.map((p) => [p.agentId, p._count.id]));
  const commMap = Object.fromEntries(commissionGroups.map((c) => [c.agentId, Number(c._sum.amountBdt || 0)]));

  return agents
    .map((a) => ({
      agentId: a.id,
      name: a.name ?? 'Unknown',
      referralCount: refMap[a.id] ?? 0,
      paidConversions: paidMap[a.id] ?? 0,
      commissionEarned: commMap[a.id] ?? 0,
    }))
    .filter((a) => a.referralCount > 0 || a.paidConversions > 0)
    .sort((a, b) => b.referralCount - a.referralCount);
};

const conversionReport = async (query) => {
  const { from, to } = query;
  const { fromDate, toDate } = parseDateRange(from, to);

  const [totalNewUsers, paidSubUserIds, subsByPlan] = await Promise.all([
    prisma.user.count({ where: { role: 'USER', createdAt: { gte: fromDate, lte: toDate } } }),
    prisma.subscription.findMany({
      where: { createdAt: { gte: fromDate, lte: toDate }, plan: { name: { not: 'FREE' } } },
      select: { userId: true, plan: { select: { name: true } } },
      distinct: ['userId'],
    }),
    prisma.subscription.findMany({
      where: { createdAt: { gte: fromDate, lte: toDate }, plan: { name: { not: 'FREE' } } },
      select: { plan: { select: { name: true } } },
    }),
  ]);

  const paidCount = paidSubUserIds.length;
  const conversionRate = totalNewUsers > 0 ? Number(((paidCount / totalNewUsers) * 100).toFixed(2)) : 0;

  const byPlan = subsByPlan.reduce((acc, s) => {
    acc[s.plan.name] = (acc[s.plan.name] || 0) + 1;
    return acc;
  }, {});

  // Convert counts to rates relative to total new users
  const byPlanRate = Object.fromEntries(
    Object.entries(byPlan).map(([plan, count]) => [
      plan,
      totalNewUsers > 0 ? Number(((count / totalNewUsers) * 100).toFixed(2)) : 0,
    ]),
  );

  return { conversionRate, totalNewUsers, paidCount, byPlan: byPlanRate };
};
const getAuditLogs = async (query) => {
  const { page, limit, entityType, action, adminId } = query;
  const { skip, take } = paginate(page, limit);

  const where = {
    ...(entityType && { entityType }),
    ...(adminId && { adminId }),
    ...(action && { action: { contains: action, mode: 'insensitive' } }),
  };

  const [data, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        oldData: true,
        newData: true,
        ipAddress: true,
        createdAt: true,
        adminId: true,
        admin: { select: { email: true } },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

// ── Payments ──────────────────────────────────────────────────────────────────

const listPayments = async (query) => {
  const { page, limit, status, paymentMethod, search, from, to } = query;
  const { skip, take } = paginate(page, limit);

  const createdAt = {};
  if (from) createdAt.gte = new Date(from);
  if (to) {
    const toDate = new Date(to);
    toDate.setUTCHours(23, 59, 59, 999);
    createdAt.lte = toDate;
  }
  const dateFilter = Object.keys(createdAt).length ? { createdAt } : {};

  const userFilter = search ? {
    user: {
      OR: [
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
        { profile: { fullName: { contains: search, mode: 'insensitive' } } },
      ],
    },
  } : {};

  const where = {
    ...(status && { status }),
    ...(paymentMethod && { paymentMethod }),
    ...dateFilter,
    ...userFilter,
  };

  const [data, total, revenue, pendingCount] = await Promise.all([
    prisma.payment.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        amountBdt: true,
        paymentMethod: true,
        gatewayTransactionId: true,
        gateway: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        userId: true,
        agentId: true,
        user: {
          select: {
            email: true,
            phone: true,
            profile: { select: { fullName: true } },
          },
        },
        plan: { select: { id: true, name: true } },
      },
    }),
    prisma.payment.count({ where }),
    prisma.payment.aggregate({
      where: { ...where, status: 'SUCCESS', paymentMethod: { not: 'ADMIN_GRANT' } },
      _sum: { amountBdt: true },
      _count: { id: true },
    }),
    prisma.payment.count({ where: { ...where, status: 'PENDING' } }),
  ]);

  return {
    data: data.map((p) => ({ ...p, amountBdt: Number(p.amountBdt) })),
    pagination: buildPaginationMeta(total, take, skip),
    stats: {
      successCount: revenue._count.id,
      totalRevenue: Number(revenue._sum.amountBdt || 0),
      pendingCount,
    },
  };
};

// ── User Approvals ────────────────────────────────────────────────────────────

const getPendingApprovals = async (query) => {
  const { skip, take } = paginate(query.page, query.limit);
  const where = { profileStatus: 'PENDING_REVIEW' };
  const [data, total] = await Promise.all([
    prisma.userProfile.findMany({
      where,
      include: {
        user: { select: { id: true, email: true, phone: true, isActive: true, createdAt: true } },
        photos: { where: { isPrimary: true }, take: 1, select: { photoUrl: true } },
      },
      orderBy: { createdAt: 'asc' },
      skip,
      take,
    }),
    prisma.userProfile.count({ where }),
  ]);
  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

const getPendingApprovalsCount = async () => {
  const count = await prisma.userProfile.count({ where: { profileStatus: 'PENDING_REVIEW' } });
  return { count };
};

const approveProfile = async (userId, adminId) => {
  const profile = await prisma.userProfile.findUnique({ where: { userId } });
  if (!profile) throw ApiError.notFound('Profile not found');
  if (profile.profileStatus !== 'PENDING_REVIEW') {
    throw ApiError.badRequest('Profile is not pending review');
  }
  const updated = await prisma.userProfile.update({
    where: { userId },
    data: { profileStatus: 'ACTIVE' },
  });
  await prisma.auditLog.create({
    data: {
      adminId,
      action: 'APPROVE_PROFILE',
      entityType: 'UserProfile',
      entityId: profile.id,
      newData: { profileStatus: 'ACTIVE' },
    },
  });

  notificationService.create(
    userId,
    'ACCOUNT_ACTION',
    'Profile Approved!',
    'Your profile has been reviewed and approved. You are now visible to potential matches.',
  ).catch(() => {});

  prisma.user.findUnique({ where: { id: userId }, select: { email: true } })
    .then((u) => {
      if (u?.email) {
        enqueueNotificationEmail(
          u.email,
          'Your BondhonApp Profile is Approved!',
          'Congratulations! Your profile has been reviewed and approved. You are now live on BondhonApp and visible to potential matches.',
        );
      }
    }).catch(() => {});

  return updated;
};

const rejectProfile = async (userId, reason, adminId) => {
  const profile = await prisma.userProfile.findUnique({ where: { userId } });
  if (!profile) throw ApiError.notFound('Profile not found');
  if (profile.profileStatus !== 'PENDING_REVIEW') {
    throw ApiError.badRequest('Profile is not pending review');
  }
  const updated = await prisma.userProfile.update({
    where: { userId },
    data: { profileStatus: 'DEACTIVATED' },
  });
  await prisma.auditLog.create({
    data: {
      adminId,
      action: 'REJECT_PROFILE',
      entityType: 'UserProfile',
      entityId: profile.id,
      newData: { profileStatus: 'DEACTIVATED', reason },
    },
  });

  const rejectionMsg = reason || 'Your profile does not meet our guidelines';
  notificationService.create(
    userId,
    'ACCOUNT_ACTION',
    'Profile Update Required',
    `Your profile was not approved. Reason: ${rejectionMsg}. Please update your profile and resubmit for review.`,
    { reason: rejectionMsg },
  ).catch(() => {});

  prisma.user.findUnique({ where: { id: userId }, select: { email: true } })
    .then((u) => {
      if (u?.email) {
        enqueueNotificationEmail(
          u.email,
          'Action Required: BondhonApp Profile Update Needed',
          `Your profile requires some updates before it can go live. Reason: ${rejectionMsg}. Please log in, update your profile, and resubmit for review.`,
        );
      }
    }).catch(() => {});

  return updated;
};

module.exports = {
  getDashboard, getSettings, updateSetting,
  getBanners, createBanner, updateBanner, deleteBanner,
  getAnnouncements, createAnnouncement, deleteAnnouncement,
  userGrowthReport, revenueReport, agentPerformanceReport, conversionReport,
  getAuditLogs,
  listPayments,
  getPendingApprovals, getPendingApprovalsCount, approveProfile, rejectProfile,
};
