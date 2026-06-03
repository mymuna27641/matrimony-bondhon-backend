'use strict';

const prisma = require('../../config/database');
const { ApiError } = require('../../utils/ApiError');
const { paginate, buildPaginationMeta } = require('../../utils/pagination');
const notificationService = require('../notification/notification.service');

const USER_SUMMARY_SELECT = {
  id: true,
  profile: {
    select: {
      fullName: true,
      photos: { where: { isPrimary: true }, select: { photoUrl: true }, take: 1 },
    },
  },
};

// ─── getPublished (public) ────────────────────────────────────────────────────

const getPublished = async (query = {}) => {
  const { page, limit } = query;
  const { skip, take } = paginate(page, limit);

  const where = { status: 'APPROVED' };

  const [data, total] = await Promise.all([
    prisma.successStory.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
      skip,
      take,
      include: {
        user1: { select: USER_SUMMARY_SELECT },
        user2: { select: USER_SUMMARY_SELECT },
      },
    }),
    prisma.successStory.count({ where }),
  ]);

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

// ─── submit ───────────────────────────────────────────────────────────────────

const submit = async (userId, data, file) => {
  const { storyText, user2Id } = data;

  if (!storyText || storyText.trim().length === 0) {
    throw ApiError.badRequest('Story text is required.');
  }
  if (storyText.length > 5000) {
    throw ApiError.badRequest('Story text must not exceed 5000 characters.');
  }

  const existing = await prisma.successStory.findFirst({
    where: { user1Id: userId, status: { in: ['PENDING', 'APPROVED'] } },
  });
  if (existing) throw ApiError.conflict('You already have a pending or published story.');

  if (user2Id) {
    const user2 = await prisma.user.findUnique({ where: { id: user2Id }, select: { id: true } });
    if (!user2) throw ApiError.notFound('Partner user not found.');
  }

  const story = await prisma.successStory.create({
    data: {
      user1Id: userId,
      user2Id:  user2Id ?? null,
      storyText: storyText.trim(),
      photoUrl: file?.location ?? null,
    },
  });

  if (user2Id) {
    const user1Profile = await prisma.userProfile.findUnique({
      where: { userId },
      select: { fullName: true },
    });
    await notificationService.create(
      user2Id,
      'ACCOUNT_ACTION',
      'Success Story Submitted',
      `${user1Profile?.fullName ?? 'Someone'} mentioned you in a success story. It is currently pending review.`,
      { storyId: story.id },
    ).catch(() => {});
  }

  return story;
};

// ─── getPending (admin) ───────────────────────────────────────────────────────

const getPending = async (query = {}) => {
  const { page, limit } = query;
  const { skip, take } = paginate(page, limit);

  const where = { status: 'PENDING' };

  const [data, total] = await Promise.all([
    prisma.successStory.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      skip,
      take,
      include: {
        user1: { select: USER_SUMMARY_SELECT },
        user2: { select: USER_SUMMARY_SELECT },
      },
    }),
    prisma.successStory.count({ where }),
  ]);

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

// ─── approve (admin) ──────────────────────────────────────────────────────────

const approve = async (storyId, adminId) => {
  const story = await prisma.successStory.findUnique({ where: { id: storyId } });
  if (!story) throw ApiError.notFound('Story not found.');
  if (story.status !== 'PENDING') throw ApiError.conflict('Story already reviewed.');

  await prisma.successStory.update({
    where: { id: storyId },
    data: { status: 'APPROVED', reviewedBy: adminId, publishedAt: new Date() },
  });

  // Award success badge
  const badgeUpdates = [
    prisma.userProfile.updateMany({ where: { userId: story.user1Id }, data: { successBadge: true } }),
  ];
  if (story.user2Id) {
    badgeUpdates.push(
      prisma.userProfile.updateMany({ where: { userId: story.user2Id }, data: { successBadge: true } })
    );
  }
  await Promise.all(badgeUpdates);

  await notificationService.create(
    story.user1Id,
    'ACCOUNT_ACTION',
    'Story Published!',
    'Your success story has been approved and is now live. Congratulations!',
    { storyId },
  ).catch(() => {});

  if (story.user2Id) {
    await notificationService.create(
      story.user2Id,
      'ACCOUNT_ACTION',
      'Story Published!',
      'A success story you are featured in has been published. Congratulations!',
      { storyId },
    ).catch(() => {});
  }
};

// ─── reject (admin) ───────────────────────────────────────────────────────────

const reject = async (storyId, note, adminId) => {
  if (!note) throw ApiError.badRequest('Rejection note is required.');

  const story = await prisma.successStory.findUnique({ where: { id: storyId } });
  if (!story) throw ApiError.notFound('Story not found.');
  if (story.status !== 'PENDING') throw ApiError.conflict('Story already reviewed.');

  await prisma.successStory.update({
    where: { id: storyId },
    data: { status: 'REJECTED', rejectionNote: note, reviewedBy: adminId },
  });

  await notificationService.create(
    story.user1Id,
    'ACCOUNT_ACTION',
    'Story Not Approved',
    `Your success story was not approved. Admin note: ${note}`,
    { storyId },
  ).catch(() => {});
};

module.exports = { getPublished, submit, getPending, approve, reject };
