'use strict';

const bcrypt = require('bcryptjs');
const prisma = require('../../config/database');
const { ApiError } = require('../../utils/ApiError');
const { paginate, buildPaginationMeta } = require('../../utils/pagination');

// Fields returned for a user summary (never expose passwordHash)
const USER_SUMMARY_SELECT = {
  id: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  isVerified: true,
  createdAt: true,
  profile: {
    select: {
      fullName: true,
      gender: true,
      profileStatus: true,
      profileCompletionPct: true,
      nidVerified: true,
      premiumBadge: true,
      lastActiveAt: true,
    },
  },
};

const list = async (query) => {
  const { page, limit, role, search, isActive } = query;
  const { skip, take } = paginate(page, limit);

  const where = {
    ...(role && { role }),
    ...(isActive !== undefined && { isActive: isActive === 'true' }),
    ...(search && {
      OR: [
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
        { profile: { fullName: { contains: search, mode: 'insensitive' } } },
      ],
    }),
  };

  const [data, total] = await prisma.$transaction([
    prisma.user.findMany({ where, skip, take, select: USER_SUMMARY_SELECT, orderBy: { createdAt: 'desc' } }),
    prisma.user.count({ where }),
  ]);

  return { data, pagination: buildPaginationMeta(total, take, skip) };
};

const getById = async (id) => {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      phone: true,
      role: true,
      isActive: true,
      isVerified: true,
      createdAt: true,
      updatedAt: true,
      referredByAgentId: true,
      profile: {
        select: {
          id: true,
          fullName: true,
          dateOfBirth: true,
          gender: true,
          heightFeet: true,
          heightInches: true,
          complexion: true,
          weightKg: true,
          bloodGroup: true,
          maritalStatus: true,
          numberOfChildren: true,
          religion: true,
          currentCity: true,
          currentCountry: true,
          permanentDivision: true,
          permanentDistrict: true,
          permanentUpazila: true,
          aboutMe: true,
          partnerExpectations: true,
          profileStatus: true,
          isManagedByGuardian: true,
          profileCompletionPct: true,
          lastActiveAt: true,
          phoneVerified: true,
          nidVerified: true,
          premiumBadge: true,
          successBadge: true,
          showFullName: true,
          createdAt: true,
          updatedAt: true,
          disabilityInfo: true,
          photos: {
            select: { id: true, photoUrl: true, isPrimary: true, visibility: true, displayOrder: true },
            orderBy: [{ isPrimary: 'desc' }, { displayOrder: 'asc' }],
          },
          religiousDetails: {
            select: { religion: true, details: true },
          },
          educationCareer: {
            select: { educationLevel: true, institutionName: true, subjectField: true, profession: true, monthlyIncomeRange: true },
          },
          familyBackground: {
            select: { fatherName: true, fatherOccupation: true, motherName: true, motherOccupation: true, brothersCount: true, brothersMarried: true, sistersCount: true, sistersMarried: true, familyType: true, financialStatus: true },
          },
          partnerPreference: {
            select: { minAge: true, maxAge: true, minHeightFeet: true, maxHeightFeet: true, preferredEducationLevels: true, preferredDistricts: true, religiousPreference: true, professionPreference: true, openToPreviouslyMarried: true, openToWithChildren: true },
          },
          guardian: {
            select: { guardianName: true, relationship: true, phone: true, isPrimaryContact: true },
          },
          familyMembers: {
            select: { id: true, side: true, relation: true, name: true, isLiving: true, occupation: true, locationCity: true, locationCountry: true },
            orderBy: { side: 'asc' },
          },
        },
      },
      subscriptions: {
        where: { isActive: true, expiresAt: { gte: new Date() } },
        orderBy: { expiresAt: 'desc' },
        take: 1,
        select: {
          id: true,
          plan: { select: { id: true, name: true, durationMonths: true } },
          startedAt: true,
          expiresAt: true,
          isActive: true,
          grantedBy: true,
        },
      },
    },
  });
  if (!user) throw ApiError.notFound('User not found.');
  return user;
};

const changePassword = async (userId, data) => {
  const { currentPassword, newPassword } = data;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user) throw ApiError.notFound('User not found.');

  const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isMatch) throw ApiError.unauthorized('Current password is incorrect.');

  const passwordHash = await bcrypt.hash(newPassword, 10);

  // Revoke all sessions so other devices are logged out after password change
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    prisma.refreshToken.updateMany({ where: { userId }, data: { isRevoked: true } }),
  ]);
};

const deactivate = async (userId) => {
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { isActive: false } }),
    prisma.refreshToken.updateMany({ where: { userId }, data: { isRevoked: true } }),
  ]);
};

const toggleStatus = async (id, data, adminId) => {
  const { isActive, reason } = data;

  const target = await prisma.user.findUnique({ where: { id }, select: { id: true, isActive: true, role: true } });
  if (!target) throw ApiError.notFound('User not found.');
  if (target.role === 'SUPER_ADMIN') throw ApiError.forbidden('Cannot modify a super admin account.');

  const ops = [
    prisma.user.update({
      where: { id },
      data: { isActive },
      select: USER_SUMMARY_SELECT,
    }),
    prisma.auditLog.create({
      data: {
        adminId,
        action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        entityType: 'User',
        entityId: id,
        oldData: { isActive: target.isActive },
        newData: { isActive, reason: reason ?? null },
      },
    }),
  ];

  // Revoke all sessions when deactivating so the user is immediately logged out
  if (!isActive) {
    ops.push(prisma.refreshToken.updateMany({ where: { userId: id }, data: { isRevoked: true } }));
  }

  const [updatedUser] = await prisma.$transaction(ops);
  return updatedUser;
};

const grantPremium = async (userId, data, adminId) => {
  const { planId, durationMonths } = data;

  const [target, plan] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true } }),
    prisma.subscriptionPlan.findUnique({
      where: { id: planId },
      select: { id: true, name: true, durationMonths: true, isActive: true },
    }),
  ]);

  if (!target) throw ApiError.notFound('User not found.');
  if (!plan || !plan.isActive) throw ApiError.badRequest('Invalid or inactive subscription plan.');

  const months = durationMonths ?? plan.durationMonths;
  const now = new Date();
  const expiresAt = new Date(now);
  expiresAt.setMonth(expiresAt.getMonth() + months);

  // Deactivate existing active subscriptions before creating the new one
  await prisma.subscription.updateMany({
    where: { userId, isActive: true },
    data: { isActive: false },
  });

  const [subscription] = await prisma.$transaction([
    prisma.subscription.create({
      data: { userId, planId, startedAt: now, expiresAt, isActive: true, grantedBy: adminId },
      select: {
        id: true,
        plan: { select: { name: true } },
        startedAt: true,
        expiresAt: true,
        isActive: true,
      },
    }),
    prisma.payment.create({
      data: {
        userId,
        planId,
        amountBdt: 0,
        paymentMethod: 'ADMIN_GRANT',
        status: 'SUCCESS',
        gatewayTransactionId: `GRANT-${adminId.slice(0, 8)}-${Date.now()}`,
      },
    }),
    prisma.userProfile.updateMany({
      where: { userId },
      data: { premiumBadge: true },
    }),
    prisma.auditLog.create({
      data: {
        adminId,
        action: 'PREMIUM_GRANTED',
        entityType: 'Subscription',
        entityId: userId,
        newData: { planId, planName: plan.name, durationMonths: months, expiresAt },
      },
    }),
  ]);

  return subscription;
};

const updateSettings = async (userId, { showFullName, profileHidden }) => {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { id: true, profileStatus: true },
  });
  if (!profile) throw ApiError.notFound('Profile not found. Complete your profile first.');

  const updates = {};
  if (typeof showFullName === 'boolean') updates.showFullName = showFullName;
  if (typeof profileHidden === 'boolean') {
    if (profile.profileStatus === 'ACTIVE' || profile.profileStatus === 'HIDDEN') {
      updates.profileStatus = profileHidden ? 'HIDDEN' : 'ACTIVE';
    } else {
      throw ApiError.badRequest(
        `Profile visibility cannot be changed while your profile status is "${profile.profileStatus}". ` +
        'Wait for admin review to complete before adjusting visibility.'
      );
    }
  }

  if (Object.keys(updates).length > 0) {
    await prisma.userProfile.update({ where: { id: profile.id }, data: updates });
  }

  return {};
};

module.exports = { list, getById, changePassword, deactivate, toggleStatus, grantPremium, updateSettings };
