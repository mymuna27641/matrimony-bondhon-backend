'use strict';

const prisma = require('../../config/database');
const { ApiError } = require('../../utils/ApiError');
const { paginate, buildPaginationMeta } = require('../../utils/pagination');
const notificationService = require('../notification/notification.service');
const logger = require('../../config/logger');

const FREE_DAILY_INTEREST_LIMIT = 3;

const PROFILE_CARD_SELECT = {
  id: true,
  userId: true,
  fullName: true,
  dateOfBirth: true,
  gender: true,
  heightFeet: true,
  heightInches: true,
  maritalStatus: true,
  religion: true,
  permanentDivision: true,
  permanentDistrict: true,
  nidVerified: true,
  premiumBadge: true,
  lastActiveAt: true,
  profileCompletionPct: true,
  educationCareer: { select: { educationLevel: true, profession: true } },
  photos: {
    where: { isPrimary: true },
    select: { photoUrl: true, visibility: true },
    take: 1,
  },
};

// ─── Internal helpers ─────────────────────────────────────────────────────────

const getActivePlan = async (userId) => {
  const sub = await prisma.subscription.findFirst({
    where: { userId, isActive: true, expiresAt: { gt: new Date() } },
    include: { plan: { select: { name: true } } },
    orderBy: { expiresAt: 'desc' },
  });
  return sub?.plan?.name ?? 'FREE';
};

const isFreeUser = (planName) => planName === 'FREE';

// Canonical connection key — smaller UUID first to avoid duplicate rows
const connKey = (a, b) => (a < b ? { user1Id: a, user2Id: b } : { user1Id: b, user2Id: a });

// ─── sendInterest ─────────────────────────────────────────────────────────────

const sendInterest = async (senderId, receiverId) => {
  if (senderId === receiverId) throw ApiError.badRequest('Cannot send interest to yourself.');

  const [receiver, senderHasProfile] = await Promise.all([
    prisma.user.findUnique({ where: { id: receiverId }, select: { id: true, isActive: true } }),
    prisma.userProfile.findUnique({ where: { userId: senderId }, select: { id: true } }),
  ]);
  if (!receiver || !receiver.isActive) throw ApiError.notFound('User not found.');
  if (!senderHasProfile) throw ApiError.badRequest('Complete your profile before sending interests.');

  // Block check
  const blocked = await prisma.block.findFirst({
    where: { OR: [{ blockerId: senderId, blockedId: receiverId }, { blockerId: receiverId, blockedId: senderId }] },
  });
  if (blocked) throw ApiError.forbidden('Cannot send interest to this user.');

  // Duplicate interest check
  const existing = await prisma.interest.findUnique({ where: { senderId_receiverId: { senderId, receiverId } } });
  if (existing) {
    if (existing.status === 'PENDING') throw ApiError.conflict('Interest already sent and awaiting response.');
    if (existing.status === 'ACCEPTED') throw ApiError.conflict('You are already connected.');
    // DECLINED — enforce 30-day cooldown
    if (existing.status === 'DECLINED' && existing.respondedAt) {
      const cooldownEnd = new Date(existing.respondedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
      if (new Date() < cooldownEnd) {
        throw ApiError.badRequest('You cannot send interest to this person for 30 days after being declined.');
      }
      // Cooldown passed — delete old record so we can create a fresh one
      await prisma.interest.delete({ where: { id: existing.id } });
    }
  }

  // Already connected via accepted interest from the other direction
  const reverseAccepted = await prisma.interest.findFirst({
    where: { senderId: receiverId, receiverId: senderId, status: 'ACCEPTED' },
  });
  if (reverseAccepted) throw ApiError.conflict('You are already connected.');

  // Daily limit for free users
  const plan = await getActivePlan(senderId);
  if (isFreeUser(plan)) {
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0); // use UTC so server timezone doesn't affect the limit
    const sentToday = await prisma.interest.count({
      where: { senderId, sentAt: { gte: todayStart }, status: { not: 'EXPIRED' } },
    });
    if (sentToday >= FREE_DAILY_INTEREST_LIMIT) {
      throw ApiError.badRequest(`Free accounts can send up to ${FREE_DAILY_INTEREST_LIMIT} interests per day. Upgrade to Premium for unlimited.`);
    }
  }

  const interest = await prisma.interest.create({ data: { senderId, receiverId } });

  // Notify receiver
  const senderProfile = await prisma.userProfile.findUnique({ where: { userId: senderId }, select: { fullName: true } });
  await notificationService.create(
    receiverId, 'NEW_INTEREST',
    'New Interest Received!',
    `${senderProfile?.fullName ?? 'Someone'} sent you an interest.`,
    { interestId: interest.id, senderId },
  ).catch((err) => logger.warn(`Notification failed (NEW_INTEREST): ${err.message}`));

  return interest;
};

// ─── respond ─────────────────────────────────────────────────────────────────

const respond = async (userId, interestId, action) => {
  if (!['ACCEPTED', 'DECLINED'].includes(action)) {
    throw ApiError.badRequest('Action must be ACCEPTED or DECLINED.');
  }

  const interest = await prisma.interest.findFirst({
    where: { id: interestId, receiverId: userId, status: 'PENDING' },
  });
  if (!interest) throw ApiError.notFound('Interest not found or already responded.');

  // Wrap the status update + connection creation in a transaction so a partial
  // failure never leaves an ACCEPTED interest without a connection row.
  const { updated, connection } = await prisma.$transaction(async (tx) => {
    const updated = await tx.interest.update({
      where: { id: interestId },
      data: { status: action, respondedAt: new Date() },
    });

    let connection = null;
    if (action === 'ACCEPTED') {
      const key = connKey(interest.senderId, userId);
      try {
        connection = await tx.connection.create({ data: key });
      } catch (err) {
        if (err.code !== 'P2002') throw err; // re-throw; transaction will roll back
        connection = await tx.connection.findFirst({ where: key });
      }
    }

    return { updated, connection };
  });

  // Notify sender
  const receiverProfile = await prisma.userProfile.findUnique({ where: { userId }, select: { fullName: true } });
  const notifType = action === 'ACCEPTED' ? 'INTEREST_ACCEPTED' : 'INTEREST_DECLINED';
  const notifTitle = action === 'ACCEPTED' ? 'Interest Accepted!' : 'Interest Declined';
  const notifBody = action === 'ACCEPTED'
    ? `${receiverProfile?.fullName ?? 'Someone'} accepted your interest. You can now send messages.`
    : `${receiverProfile?.fullName ?? 'Someone'} declined your interest.`;

  await notificationService.create(interest.senderId, notifType, notifTitle, notifBody, {
    interestId: interest.id,
    ...(connection && { connectionId: connection.id }),
  }).catch((err) => logger.warn(`Notification failed (${notifType}): ${err.message}`));

  return { interest: updated, connection };
};

// ─── getReceived ──────────────────────────────────────────────────────────────

const getReceived = async (userId, query = {}) => {
  const { page, limit, status } = query;
  const { skip, take } = paginate(page, limit);

  const where = { receiverId: userId, ...(status && { status }) };

  const [data, total] = await Promise.all([
    prisma.interest.findMany({
      where,
      orderBy: { sentAt: 'desc' },
      skip,
      take,
      include: { sender: { include: { profile: { select: PROFILE_CARD_SELECT } } } },
    }),
    prisma.interest.count({ where }),
  ]);

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

// ─── getSent ──────────────────────────────────────────────────────────────────

const getSent = async (userId, query = {}) => {
  const { page, limit, status } = query;
  const { skip, take } = paginate(page, limit);

  const where = { senderId: userId, ...(status && { status }) };

  const [data, total] = await Promise.all([
    prisma.interest.findMany({
      where,
      orderBy: { sentAt: 'desc' },
      skip,
      take,
      include: { receiver: { include: { profile: { select: PROFILE_CARD_SELECT } } } },
    }),
    prisma.interest.count({ where }),
  ]);

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

// ─── getConnections ───────────────────────────────────────────────────────────

const getConnections = async (userId, query = {}) => {
  const { page, limit } = query;
  const { skip, take } = paginate(page, limit);

  const where = { OR: [{ user1Id: userId }, { user2Id: userId }] };

  const [items, total] = await Promise.all([
    prisma.connection.findMany({
      where,
      orderBy: { connectedAt: 'desc' },
      skip,
      take,
      include: {
        user1: { include: { profile: { select: PROFILE_CARD_SELECT } } },
        user2: { include: { profile: { select: PROFILE_CARD_SELECT } } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    }),
    prisma.connection.count({ where }),
  ]);

  const data = items.map((conn) => {
    const otherUser = conn.user1Id === userId ? conn.user2 : conn.user1;
    const lastMessage = conn.messages[0] ?? null;
    const unreadCount = 0; // lazy — UI polls separately for unread
    return { id: conn.id, connectedAt: conn.connectedAt, otherUser, lastMessage, unreadCount };
  });

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

// ─── remove ───────────────────────────────────────────────────────────────────

const remove = async (userId, connectionId) => {
  const conn = await prisma.connection.findFirst({
    where: { id: connectionId, OR: [{ user1Id: userId }, { user2Id: userId }] },
  });
  if (!conn) throw ApiError.notFound('Connection not found.');
  await prisma.connection.delete({ where: { id: connectionId } });
};

module.exports = { sendInterest, respond, getReceived, getSent, getConnections, remove };
