'use strict';

const prisma = require('../../config/database');
const { ApiError } = require('../../utils/ApiError');
const { paginate, buildPaginationMeta } = require('../../utils/pagination');

const getForUser = async (userId, query = {}) => {
  const { page, limit, isRead } = query;
  const { skip, take } = paginate(page, limit);

  const where = { userId, ...(isRead !== undefined && { isRead: isRead === 'true' }) };

  const [data, total] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.notification.count({ where }),
  ]);

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

const markRead = async (userId, notificationId) => {
  const notif = await prisma.notification.findFirst({ where: { id: notificationId, userId } });
  if (!notif) throw ApiError.notFound('Notification not found.');
  return prisma.notification.update({ where: { id: notificationId }, data: { isRead: true } });
};

const markAllRead = async (userId) => {
  const { count } = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true },
  });
  return { updated: count };
};

const remove = async (userId, notificationId) => {
  const notif = await prisma.notification.findFirst({ where: { id: notificationId, userId } });
  if (!notif) throw ApiError.notFound('Notification not found.');
  await prisma.notification.delete({ where: { id: notificationId } });
};

const create = async (userId, type, title, body, data = null) => {
  return prisma.notification.create({
    data: { userId, type, title, body, ...(data && { data }) },
  });
};

module.exports = { getForUser, markRead, markAllRead, remove, create };
