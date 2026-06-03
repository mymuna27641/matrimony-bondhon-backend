'use strict';

const prisma = require('../../config/database');
const { ApiError } = require('../../utils/ApiError');
const { paginate, buildPaginationMeta } = require('../../utils/pagination');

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

const getShortlist = async (userId, query = {}) => {
  const { page, limit } = query;
  const { skip, take } = paginate(page, limit);

  const where = {
    userId,
    bookmarkedUser: {
      // Exclude profiles that are not publicly active
      profile: { profileStatus: 'ACTIVE' },
      // Exclude users who have blocked the viewer
      blocks:    { none: { blockedId:  userId } },
      // Exclude users the viewer has blocked
      blockedBy: { none: { blockerId: userId } },
    },
  };

  const [items, total] = await Promise.all([
    prisma.shortlist.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take,
      include: {
        bookmarkedUser: {
          select: {
            id: true,
            profile: { select: PROFILE_CARD_SELECT },
          },
        },
      },
    }),
    prisma.shortlist.count({ where }),
  ]);

  const data = items.map((item) => ({
    shortlistId: item.id,
    createdAt: item.createdAt,
    profile: item.bookmarkedUser.profile,
  }));

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

const add = async (userId, targetUserId) => {
  const target = await prisma.user.findUnique({ where: { id: targetUserId }, select: { id: true } });
  if (!target) throw ApiError.notFound('User not found.');
  if (targetUserId === userId) throw ApiError.badRequest('Cannot shortlist yourself.');

  try {
    return await prisma.shortlist.create({ data: { userId, bookmarkedUserId: targetUserId } });
  } catch (err) {
    if (err.code === 'P2002') throw ApiError.conflict('Already in shortlist.');
    throw err;
  }
};

const remove = async (userId, targetUserId) => {
  const result = await prisma.shortlist.deleteMany({
    where: { userId, bookmarkedUserId: targetUserId },
  });
  if (result.count === 0) throw ApiError.notFound('Shortlist entry not found.');
};

module.exports = { getShortlist, add, remove };
