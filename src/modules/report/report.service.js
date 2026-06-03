'use strict';

const prisma = require('../../config/database');
const { ApiError } = require('../../utils/ApiError');
const { paginate, buildPaginationMeta } = require('../../utils/pagination');

const AUTO_SUSPEND_THRESHOLD = 3;

const VALID_REASONS = ['FAKE_PROFILE', 'HARASSMENT', 'INAPPROPRIATE_PHOTO', 'SPAM'];
const VALID_ACTIONS = ['NONE', 'WARNED', 'SUSPENDED', 'BANNED'];

const PROFILE_PHOTO_SELECT = {
  photos: { where: { isPrimary: true }, select: { photoUrl: true }, take: 1 },
};

// ─── file ──────────────────────────────────────────────────────────────────────

const file = async (reporterId, reportedUserId, data) => {
  if (reporterId === reportedUserId) throw ApiError.badRequest('Cannot report yourself.');

  const { reason, description } = data;
  if (!reason || !VALID_REASONS.includes(reason)) {
    throw ApiError.badRequest(`Reason must be one of: ${VALID_REASONS.join(', ')}.`);
  }

  const [reportedUser, existing] = await Promise.all([
    prisma.user.findUnique({ where: { id: reportedUserId }, select: { id: true } }),
    prisma.report.findFirst({ where: { reporterId, reportedUserId } }),
  ]);

  if (!reportedUser) throw ApiError.notFound('User not found.');
  if (existing) throw ApiError.conflict('You have already filed a report against this user.');

  const report = await prisma.report.create({
    data: { reporterId, reportedUserId, reason, description: description ?? null },
  });

  // Auto-suspend profile when report count hits threshold
  const reportCount = await prisma.report.count({ where: { reportedUserId } });
  if (reportCount >= AUTO_SUSPEND_THRESHOLD) {
    await prisma.userProfile.updateMany({
      where: { userId: reportedUserId, profileStatus: 'ACTIVE' },
      data: { profileStatus: 'PENDING_REVIEW' },
    });
  }

  return report;
};

// ─── block ────────────────────────────────────────────────────────────────────

const block = async (blockerId, blockedId) => {
  if (blockerId === blockedId) throw ApiError.badRequest('Cannot block yourself.');

  const target = await prisma.user.findUnique({ where: { id: blockedId }, select: { id: true } });
  if (!target) throw ApiError.notFound('User not found.');

  const existing = await prisma.block.findUnique({
    where: { blockerId_blockedId: { blockerId, blockedId } },
  });
  if (existing) throw ApiError.conflict('User already blocked.');

  // Use canonical key (smaller UUID first) matching the Connection unique constraint
  const connKey = blockerId < blockedId
    ? { user1Id: blockerId, user2Id: blockedId }
    : { user1Id: blockedId, user2Id: blockerId };

  await prisma.$transaction([
    prisma.block.create({ data: { blockerId, blockedId } }),
    prisma.connection.deleteMany({ where: connKey }),
  ]);
};

// ─── unblock ──────────────────────────────────────────────────────────────────

const unblock = async (blockerId, blockedId) => {
  const existing = await prisma.block.findUnique({
    where: { blockerId_blockedId: { blockerId, blockedId } },
  });
  if (!existing) throw ApiError.notFound('Block not found.');
  await prisma.block.delete({ where: { blockerId_blockedId: { blockerId, blockedId } } });
};

// ─── getBlockedList ───────────────────────────────────────────────────────────

const getBlockedList = async (userId, query = {}) => {
  const { page, limit } = query;
  const { skip, take } = paginate(page, limit);

  const where = { blockerId: userId };

  const [items, total] = await Promise.all([
    prisma.block.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take,
      include: {
        blocked: {
          select: {
            id: true,
            profile: { select: { fullName: true, gender: true, ...PROFILE_PHOTO_SELECT } },
          },
        },
      },
    }),
    prisma.block.count({ where }),
  ]);

  const data = items.map((b) => ({ blockedAt: b.createdAt, user: b.blocked }));
  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

// ─── list (admin) ─────────────────────────────────────────────────────────────

const list = async (query = {}) => {
  const { page, limit, status, reason } = query;
  const { skip, take } = paginate(page, limit);

  const where = {
    ...(status && { status }),
    ...(reason && { reason }),
  };

  const [data, total] = await Promise.all([
    prisma.report.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take,
      include: {
        reporter: {
          select: {
            id: true,
            profile: { select: { fullName: true, ...PROFILE_PHOTO_SELECT } },
          },
        },
        reportedUser: {
          select: {
            id: true,
            profile: { select: { fullName: true, profileStatus: true, ...PROFILE_PHOTO_SELECT } },
          },
        },
      },
    }),
    prisma.report.count({ where }),
  ]);

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

// ─── review (admin) ───────────────────────────────────────────────────────────

const review = async (reportId, data, adminId) => {
  const { status, adminAction, note } = data;

  if (!status || !['REVIEWED', 'ACTION_TAKEN', 'DISMISSED'].includes(status)) {
    throw ApiError.badRequest('Status must be REVIEWED, ACTION_TAKEN, or DISMISSED.');
  }

  const action = adminAction ?? 'NONE';
  if (!VALID_ACTIONS.includes(action)) {
    throw ApiError.badRequest(`adminAction must be one of: ${VALID_ACTIONS.join(', ')}.`);
  }

  const report = await prisma.report.findUnique({ where: { id: reportId } });
  if (!report) throw ApiError.notFound('Report not found.');
  if (report.status !== 'PENDING') throw ApiError.conflict('Report already reviewed.');

  const updatedReport = await prisma.report.update({
    where: { id: reportId },
    data: {
      status,
      adminAction: action,
      reviewedBy: adminId,
      reviewedAt: new Date(),
      ...(note && { description: note }),
    },
  });

  if (action === 'SUSPENDED') {
    await prisma.userProfile.updateMany({
      where: { userId: report.reportedUserId },
      data: { profileStatus: 'PENDING_REVIEW' },
    });
  } else if (action === 'BANNED') {
    await prisma.user.update({
      where: { id: report.reportedUserId },
      data: { isActive: false },
    });
  }

  return updatedReport;
};

module.exports = { file, block, unblock, getBlockedList, list, review };
