'use strict';

const prisma = require('../../config/database');
const { ApiError } = require('../../utils/ApiError');
const { paginate, buildPaginationMeta } = require('../../utils/pagination');

// ─── Constants ────────────────────────────────────────────────────────────────

const GOLD_PLANS = ['GOLD', 'PLATINUM', 'ANNUAL'];

// Fields returned in search result cards (not the full profile)
const SEARCH_SELECT = {
  id: true,
  userId: true,
  fullName: true,
  dateOfBirth: true,
  gender: true,
  heightFeet: true,
  heightInches: true,
  complexion: true,
  maritalStatus: true,
  numberOfChildren: true,
  religion: true,
  permanentDivision: true,
  permanentDistrict: true,
  aboutMe: true,
  profileCompletionPct: true,
  nidVerified: true,
  premiumBadge: true,
  lastActiveAt: true,
  educationCareer: {
    select: { educationLevel: true, profession: true },
  },
  photos: {
    where: { isPrimary: true, visibility: { in: ['PUBLIC', 'MEMBERS_ONLY'] } },
    select: { photoUrl: true },
    take: 1,
  },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Convert minAge/maxAge to dateOfBirth bounds
const ageToDob = (age) => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - age);
  return d;
};

// Exact age from date of birth
const getAge = (dob) => {
  const today = new Date();
  const birth = new Date(dob);
  let age = today.getFullYear() - birth.getFullYear();
  const pastBirthday =
    today.getMonth() > birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() >= birth.getDate());
  return pastBirthday ? age : age - 1;
};

// IDs of users blocked by or who blocked the given user
const getBlockedIds = async (userId) => {
  const blocks = await prisma.block.findMany({
    where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
    select: { blockerId: true, blockedId: true },
  });
  return blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId));
};

// Active subscription for a user; null if none
const getActiveSub = (userId) =>
  prisma.subscription.findFirst({
    where: { userId, isActive: true },
    select: { plan: { select: { name: true } } },
  });

// ─── Match scoring ────────────────────────────────────────────────────────────

const computeMatchScore = (profile, prefs) => {
  if (!prefs) return profile.profileCompletionPct ?? 0;

  let score = 0;

  // Age fit (25 pts max)
  const age = getAge(profile.dateOfBirth);
  if (prefs.minAge || prefs.maxAge) {
    const fits = (!prefs.minAge || age >= prefs.minAge) && (!prefs.maxAge || age <= prefs.maxAge);
    score += fits ? 25 : 0;
  } else {
    score += 10; // no preference → partial credit
  }

  // Height fit (15 pts max)
  if (prefs.minHeightFeet || prefs.maxHeightFeet) {
    const fits =
      (!prefs.minHeightFeet || profile.heightFeet >= prefs.minHeightFeet) &&
      (!prefs.maxHeightFeet || profile.heightFeet <= prefs.maxHeightFeet);
    score += fits ? 15 : 0;
  } else {
    score += 7;
  }

  // Location fit (20 pts max)
  if (prefs.preferredDistricts?.length > 0) {
    score += prefs.preferredDistricts.includes(profile.permanentDistrict) ? 20 : 0;
  } else {
    score += 10;
  }

  // Education fit (15 pts max)
  if (prefs.preferredEducationLevels?.length > 0 && profile.educationCareer) {
    score += prefs.preferredEducationLevels.includes(profile.educationCareer.educationLevel) ? 15 : 0;
  } else {
    score += 7;
  }

  // Marital status compatibility (15 pts max)
  if (profile.maritalStatus !== 'NEVER_MARRIED') {
    if (prefs.openToPreviouslyMarried === 'YES')       score += 15;
    else if (prefs.openToPreviouslyMarried === 'MAYBE') score += 7;
    // 'NO' → 0 (mismatch, no penalty to keep scores positive)
  } else {
    score += 10; // never-married baseline bonus
  }

  // Children compatibility (10 pts max)
  if ((profile.numberOfChildren ?? 0) > 0) {
    if (prefs.openToWithChildren === 'YES')       score += 10;
    else if (prefs.openToWithChildren === 'MAYBE') score += 5;
  } else {
    score += 7;
  }

  // Profile quality bonus (0-10 pts)
  score += Math.floor((profile.profileCompletionPct ?? 0) / 10);

  // NID verified bonus (5 pts)
  if (profile.nidVerified) score += 5;

  return Math.max(0, score);
};

// ─── Service functions ────────────────────────────────────────────────────────

const search = async (reqUser, query) => {
  const {
    page, limit,
    gender, minAge, maxAge, minHeight, maxHeight,
    division, district, maritalStatus, education, religion,
    incomeRange, complexion, keyword,
    sortBy = 'lastActive',
  } = query;

  // Enforce max limit of 50 for search
  const { skip, take } = paginate(page, Math.min(parseInt(limit, 10) || 20, 50));

  // Check premium (SUPER_ADMIN gets full access)
  let isPremium = reqUser.role === 'SUPER_ADMIN';
  if (!isPremium) {
    const sub = await getActiveSub(reqUser.id);
    isPremium = !!sub;
  }

  const blockedIds = await getBlockedIds(reqUser.id);

  // ── Date-of-birth bounds from age params ───────────────────────────────────
  // minAge 22 → must be at least 22 → born on or before (today - 22 years) → lte
  // maxAge 30 → must be at most 30 → born strictly after (today - 31 years) → gt
  // Using gt rather than gte on (maxAge+1) excludes people who turn maxAge+1 today.
  const dobLte = minAge ? ageToDob(parseInt(minAge, 10))     : undefined;
  const dobGt  = maxAge ? ageToDob(parseInt(maxAge, 10) + 1) : undefined;

  const where = {
    AND: [
      { profileStatus: 'ACTIVE' },
      { userId: { not: reqUser.id } },
      ...(blockedIds.length > 0 ? [{ userId: { notIn: blockedIds } }] : []),

      // ── Basic filters (all users) ─────────────────────────────────────────
      ...(gender        ? [{ gender }]                                     : []),
      ...(maritalStatus ? [{ maritalStatus }]                              : []),
      ...(religion      ? [{ religion }]                                   : []),
      ...(dobLte || dobGt ? [{
        dateOfBirth: {
          ...(dobLte && { lte: dobLte }),
          ...(dobGt  && { gt:  dobGt  }),
        },
      }] : []),
      ...(minHeight ? [{ heightFeet: { gte: parseInt(minHeight, 10) } }] : []),
      ...(maxHeight ? [{ heightFeet: { lte: parseInt(maxHeight, 10) } }] : []),
      ...(division  ? [{ permanentDivision: { contains: division, mode: 'insensitive' } }] : []),
      ...(district  ? [{ permanentDistrict: { contains: district, mode: 'insensitive' } }] : []),
      ...(education ? [{ educationCareer: { educationLevel: education } }] : []),

      // ── Premium-only filters ──────────────────────────────────────────────
      ...(isPremium && complexion
        ? [{ complexion }]
        : []),
      ...(isPremium && incomeRange
        ? [{ educationCareer: { monthlyIncomeRange: incomeRange } }]
        : []),
      ...(isPremium && keyword
        ? [{
            OR: [
              { aboutMe:             { contains: keyword, mode: 'insensitive' } },
              { partnerExpectations: { contains: keyword, mode: 'insensitive' } },
            ],
          }]
        : []),
    ],
  };

  const orderBy = sortBy === 'newest'
    ? { createdAt: 'desc' }
    : { lastActiveAt: 'desc' };

  const [data, total] = await prisma.$transaction([
    prisma.userProfile.findMany({ where, skip, take, select: SEARCH_SELECT, orderBy }),
    prisma.userProfile.count({ where }),
  ]);

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

const getSuggestions = async (userId) => {
  // Gold plan or above required
  const sub = await getActiveSub(userId);
  if (!sub || !GOLD_PLANS.includes(sub.plan.name)) {
    throw ApiError.forbidden('Gold plan or above is required for match suggestions.');
  }

  const ownProfile = await prisma.userProfile.findUnique({
    where: { userId },
    select: {
      gender: true,
      partnerPreference: true,
    },
  });
  if (!ownProfile) throw ApiError.notFound('Profile not found. Please create your profile first.');

  const targetGender = ownProfile.gender === 'MALE' ? 'FEMALE' : 'MALE';
  const prefs = ownProfile.partnerPreference;
  const blockedIds = await getBlockedIds(userId);

  // Pre-filter candidate pool using partner age preferences to keep the pool small
  const now = new Date();
  const ageBounds = prefs
    ? {
        ...(prefs.minAge && { lte: ageToDob(prefs.minAge) }),
        ...(prefs.maxAge && { gte: ageToDob(prefs.maxAge + 1) }),
      }
    : {};
  const hasAgeBounds = Object.keys(ageBounds).length > 0;

  const candidates = await prisma.userProfile.findMany({
    where: {
      AND: [
        { profileStatus: 'ACTIVE' },
        { gender: targetGender },
        { userId: { not: userId } },
        ...(blockedIds.length > 0 ? [{ userId: { notIn: blockedIds } }] : []),
        ...(hasAgeBounds ? [{ dateOfBirth: ageBounds }] : []),
      ],
    },
    select: {
      ...SEARCH_SELECT,
      numberOfChildren: true,
    },
    orderBy: { lastActiveAt: 'desc' },
    take: 100, // score the 100 most-recently-active candidates
  });

  const scored = candidates
    .map((profile) => ({ ...profile, matchScore: computeMatchScore(profile, prefs) }))
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 10);

  return scored;
};

module.exports = { search, getSuggestions };
