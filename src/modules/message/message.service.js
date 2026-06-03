'use strict';

const prisma = require('../../config/database');
const { ApiError } = require('../../utils/ApiError');
const { paginate, buildPaginationMeta } = require('../../utils/pagination');
const notificationService = require('../notification/notification.service');
const { getIO } = require('../../config/socket');
const logger = require('../../config/logger');

// ─── helpers ──────────────────────────────────────────────────────────────────

const requirePremium = async (userId) => {
  const sub = await prisma.subscription.findFirst({
    where: { userId, isActive: true, expiresAt: { gt: new Date() } },
  });
  if (!sub) throw ApiError.forbidden('Messaging requires an active Premium subscription.');
};

const requireConnectionMember = async (userId, connectionId) => {
  const conn = await prisma.connection.findFirst({
    where: { id: connectionId, OR: [{ user1Id: userId }, { user2Id: userId }] },
    select: { id: true, user1Id: true, user2Id: true },
  });
  if (!conn) throw ApiError.notFound('Connection not found.');
  return conn;
};

// ─── getMessages ──────────────────────────────────────────────────────────────

const getMessages = async (userId, connectionId, query = {}) => {
  await requirePremium(userId);
  await requireConnectionMember(userId, connectionId);

  const { page, limit } = query;
  const { skip, take } = paginate(page, limit ?? 50);

  const [data, total] = await Promise.all([
    prisma.message.findMany({
      where: { connectionId },
      orderBy: { createdAt: 'asc' },
      skip,
      take,
    }),
    prisma.message.count({ where: { connectionId } }),
  ]);

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

// ─── send ─────────────────────────────────────────────────────────────────────

const send = async (userId, connectionId, content) => {
  if (!content?.trim()) throw ApiError.badRequest('Message content cannot be empty.');
  await requirePremium(userId);
  const conn = await requireConnectionMember(userId, connectionId);

  const message = await prisma.message.create({
    data: { connectionId, senderId: userId, content: content.trim() },
  });

  // Broadcast to all participants in the connection room (sender + receiver)
  const io = getIO();
  if (io) io.to(`connection:${connectionId}`).emit('new_message', message);

  const otherUserId = conn.user1Id === userId ? conn.user2Id : conn.user1Id;
  const senderProfile = await prisma.userProfile.findUnique({ where: { userId }, select: { fullName: true } });
  await notificationService.create(
    otherUserId, 'NEW_MESSAGE',
    'New Message',
    `${senderProfile?.fullName ?? 'Someone'}: "${content.trim().slice(0, 60)}${content.length > 60 ? '…' : ''}"`,
    { connectionId, messageId: message.id },
  ).catch((err) => logger.warn(`Notification failed (NEW_MESSAGE): ${err.message}`));

  return message;
};

// ─── markRead ─────────────────────────────────────────────────────────────────

const markRead = async (userId, messageId) => {
  await requirePremium(userId);
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    include: { connection: { select: { user1Id: true, user2Id: true } } },
  });
  if (!message) throw ApiError.notFound('Message not found.');

  const { user1Id, user2Id } = message.connection;
  if (user1Id !== userId && user2Id !== userId) throw ApiError.forbidden('Access denied.');
  if (message.isRead) return message;

  return prisma.message.update({ where: { id: messageId }, data: { isRead: true, readAt: new Date() } });
};

module.exports = { getMessages, send, markRead };
