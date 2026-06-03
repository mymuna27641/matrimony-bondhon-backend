'use strict';

const { DeleteObjectCommand } = require('@aws-sdk/client-s3');
const prisma = require('../../config/database');
const { config } = require('../../config');
const { ApiError } = require('../../utils/ApiError');
const logger = require('../../config/logger');
const { getS3Client, extractKey } = require('../../utils/storage');

// ─── Constants ───────────────────────────────────────────────────────────────

const FULL_PROFILE_INCLUDE = {
  religiousDetails: true,
  educationCareer: true,
  familyBackground: true,
  familyMembers: { orderBy: [{ side: 'asc' }, { relation: 'asc' }] },
  partnerPreference: true,
  photos: { orderBy: { displayOrder: 'asc' } },
  guardian: true,
};

// ─── Internal helpers ─────────────────────────────────────────────────────────

// Resolve the user's profile id or throw 404
const requireProfile = async (userId) => {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!profile) throw ApiError.notFound('Profile not found. Please create your profile first.');
  return profile;
};

// Recalculate and persist profileCompletionPct
const syncCompletion = async (profileId) => {
  const p = await prisma.userProfile.findUnique({
    where: { id: profileId },
    select: {
      fullName: true,
      dateOfBirth: true,
      gender: true,
      heightFeet: true,
      complexion: true,
      maritalStatus: true,
      religion: true,
      permanentDivision: true,
      aboutMe: true,
      religiousDetails: { select: { id: true } },
      educationCareer:  { select: { id: true } },
      familyBackground: { select: { id: true } },
      photos:           { select: { id: true }, take: 1 },
      partnerPreference:{ select: { id: true } },
    },
  });
  if (!p) return;

  let score = 0;
  if (p.fullName && p.dateOfBirth && p.gender && p.heightFeet !== null && p.complexion && p.weightKg != null && p.maritalStatus && p.religion) score += 20;
  if (p.permanentDivision) score += 10;
  if (p.aboutMe)           score += 10;
  if (p.religiousDetails)  score += 15;
  if (p.educationCareer)   score += 15;
  if (p.familyBackground)  score += 15;
  if (p.photos.length > 0) score += 10;
  if (p.partnerPreference) score += 5;

  await prisma.userProfile.update({
    where: { id: profileId },
    data: { profileCompletionPct: score, lastActiveAt: new Date() },
  });
};

// ─── Service functions ────────────────────────────────────────────────────────

const getByUserId = async (userId) => {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    include: FULL_PROFILE_INCLUDE,
  });
  if (!profile) throw ApiError.notFound('Profile not found.');
  return profile;
};

const create = async (userId, data) => {
  const existing = await prisma.userProfile.findUnique({ where: { userId }, select: { id: true } });
  if (existing) throw ApiError.conflict('Profile already exists. Use PATCH /profiles/me to update.');

  const { dateOfBirth, weightKg, ...rest } = data;

  const profile = await prisma.userProfile.create({
    data: {
      userId,
      dateOfBirth: new Date(dateOfBirth),
      weightKg,
      profileStatus: 'HIDDEN', // stays hidden until admin approves
      ...rest,
    },
    include: FULL_PROFILE_INCLUDE,
  });

  await syncCompletion(profile.id);
  return profile;
};

const update = async (userId, data) => {
  const { id: profileId } = await requireProfile(userId);
  const { dateOfBirth, weightKg, ...rest } = data;

  const updateData = {
    ...rest,
    lastActiveAt: new Date(),
    ...(dateOfBirth !== undefined && { dateOfBirth: new Date(dateOfBirth) }),
    ...(weightKg    !== undefined && { weightKg }),
  };

  const updated = await prisma.userProfile.update({
    where: { id: profileId },
    data: updateData,
    include: FULL_PROFILE_INCLUDE,
  });

  await syncCompletion(profileId);
  return updated;
};

const updateReligious = async (userId, data) => {
  const { id: profileId } = await requireProfile(userId);
  const { religion, details } = data;

  const result = await prisma.religiousDetail.upsert({
    where: { profileId },
    create: { profileId, religion, details },
    update: { religion, details },
  });

  await syncCompletion(profileId);
  return result;
};

const updateEducation = async (userId, data) => {
  const { id: profileId } = await requireProfile(userId);

  const result = await prisma.educationCareer.upsert({
    where: { profileId },
    create: { profileId, ...data },
    update: data,
  });

  await syncCompletion(profileId);
  return result;
};

const updateFamily = async (userId, data) => {
  const { id: profileId } = await requireProfile(userId);

  const result = await prisma.familyBackground.upsert({
    where: { profileId },
    create: { profileId, ...data },
    update: data,
  });

  await syncCompletion(profileId);
  return result;
};

const updatePreferences = async (userId, data) => {
  const { id: profileId } = await requireProfile(userId);

  const result = await prisma.partnerPreference.upsert({
    where: { profileId },
    create: { profileId, ...data },
    update: data,
  });

  await syncCompletion(profileId);
  return result;
};

const updateGuardian = async (userId, data) => {
  const { id: profileId } = await requireProfile(userId);

  const [result] = await prisma.$transaction([
    prisma.guardianInfo.upsert({
      where: { profileId },
      create: { profileId, ...data },
      update: data,
    }),
    // Auto-flag profile as guardian-managed when guardian info is saved
    prisma.userProfile.update({
      where: { id: profileId },
      data: { isManagedByGuardian: true },
    }),
  ]);

  return result;
};

const updateVisibility = async (userId, data) => {
  const { id: profileId } = await requireProfile(userId);

  return prisma.userProfile.update({
    where: { id: profileId },
    data: { profileStatus: data.profileStatus },
    select: { id: true, profileStatus: true },
  });
};

const uploadPhotos = async (userId, files) => {
  if (!files || files.length === 0) throw ApiError.badRequest('No files were uploaded.');

  const { id: profileId } = await requireProfile(userId);

  const [existingCount, primaryCount] = await Promise.all([
    prisma.userPhoto.count({ where: { profileId } }),
    prisma.userPhoto.count({ where: { profileId, isPrimary: true } }),
  ]);

  if (existingCount + files.length > 6) {
    throw ApiError.badRequest(
      `Upload rejected: you already have ${existingCount}/6 photos. Remove some before adding more.`
    );
  }

  const photos = await prisma.$transaction(
    files.map((file, i) =>
      prisma.userPhoto.create({
        data: {
          profileId,
          photoUrl: file.location,
          isPrimary: primaryCount === 0 && i === 0,
          displayOrder: existingCount + i,
        },
      })
    )
  );

  await syncCompletion(profileId);
  return photos;
};

const deletePhoto = async (userId, photoId) => {
  const { id: profileId } = await requireProfile(userId);

  const photo = await prisma.userPhoto.findFirst({
    where: { id: photoId, profileId },
  });
  if (!photo) throw ApiError.notFound('Photo not found.');

  // Delete + primary promotion must be atomic to avoid a window where no photo
  // is primary (or a concurrent delete removes the newly-promoted photo).
  await prisma.$transaction(async (tx) => {
    await tx.userPhoto.delete({ where: { id: photoId } });

    if (photo.isPrimary) {
      const next = await tx.userPhoto.findFirst({
        where: { profileId },
        orderBy: { displayOrder: 'asc' },
      });
      if (next) {
        await tx.userPhoto.update({ where: { id: next.id }, data: { isPrimary: true } });
      }
    }
  });

  // Best-effort S3 cleanup — any error (incl. mock/config issues) must not crash the request
  const key = extractKey(photo.photoUrl);
  if (key && config.aws.accessKeyId) {
    try {
      getS3Client().send(new DeleteObjectCommand({ Bucket: config.aws.publicBucket, Key: key }))
        .catch((err) => logger.warn(`S3 delete failed for key=${key}: ${err.message}`));
    } catch (err) {
      logger.warn(`S3 delete failed for key=${key}: ${err.message}`);
    }
  }

  await syncCompletion(profileId);
};

const updatePhotoMeta = async (userId, photoId, data) => {
  const { id: profileId } = await requireProfile(userId);

  const photo = await prisma.userPhoto.findFirst({ where: { id: photoId, profileId } });
  if (!photo) throw ApiError.notFound('Photo not found.');

  const { isPrimary, visibility, displayOrder } = data;

  // Clear old primary and set new one atomically to avoid a window where
  // two photos are primary or no photo is primary during concurrent requests.
  if (isPrimary === true && !photo.isPrimary) {
    return prisma.$transaction(async (tx) => {
      await tx.userPhoto.updateMany({
        where: { profileId, isPrimary: true },
        data: { isPrimary: false },
      });
      return tx.userPhoto.update({
        where: { id: photoId },
        data: {
          isPrimary: true,
          ...(visibility   !== undefined && { visibility }),
          ...(displayOrder !== undefined && { displayOrder }),
        },
      });
    });
  }

  return prisma.userPhoto.update({
    where: { id: photoId },
    data: {
      ...(isPrimary    !== undefined && { isPrimary }),
      ...(visibility   !== undefined && { visibility }),
      ...(displayOrder !== undefined && { displayOrder }),
    },
  });
};

const submitForReview = async (userId) => {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: {
      id: true,
      profileStatus: true,
      profileCompletionPct: true,
      // Step 1 — core personal fields
      fullName: true,
      dateOfBirth: true,
      gender: true,
      heightFeet: true,
      complexion: true,
      weightKg: true,
      maritalStatus: true,
      religion: true,
      // Nested sections
      religiousDetails: { select: { id: true } },
      educationCareer:  { select: { id: true } },
      familyBackground: { select: { id: true } },
      photos:           { select: { id: true }, take: 1 },
    },
  });

  if (!profile) throw ApiError.notFound('Profile not found. Please complete your profile first.');
  if (profile.profileStatus === 'PENDING_REVIEW') throw ApiError.badRequest('Your profile is already under review.');
  if (profile.profileStatus === 'ACTIVE') throw ApiError.badRequest('Your profile is already active and approved.');

  // Build list of missing required sections
  const missing = [];

  const coreComplete = profile.fullName && profile.dateOfBirth && profile.gender &&
    profile.heightFeet != null && profile.complexion && profile.weightKg != null &&
    profile.maritalStatus && profile.religion;
  if (!coreComplete)           missing.push({ step: 1, section: 'Personal information' });
  if (!profile.religiousDetails) missing.push({ step: 2, section: 'Religious details' });
  if (!profile.educationCareer)  missing.push({ step: 3, section: 'Education & career' });
  if (!profile.familyBackground) missing.push({ step: 4, section: 'Family background' });
  if (!profile.photos.length)    missing.push({ step: 6, section: 'At least one profile photo' });

  if (missing.length > 0) {
    throw ApiError.unprocessable(
      'Please complete all required sections before submitting.',
      missing.map((m) => ({ field: `step${m.step}`, message: `${m.section} is required` }))
    );
  }

  return prisma.userProfile.update({
    where: { id: profile.id },
    data: { profileStatus: 'PENDING_REVIEW' },
    select: { id: true, profileStatus: true, profileCompletionPct: true },
  });
};

const getPublicProfile = async (targetUserId, viewerUserId) => {
  // Own profile — return full private view
  if (targetUserId === viewerUserId) return getByUserId(targetUserId);

  // Confirm target has an active public profile
  const targetProfile = await prisma.userProfile.findFirst({
    where: { userId: targetUserId, profileStatus: 'ACTIVE' },
    select: { id: true },
  });
  if (!targetProfile) throw ApiError.notFound('Profile not found.');

  // Block check (either direction)
  const blocked = await prisma.block.findFirst({
    where: {
      OR: [
        { blockerId: viewerUserId, blockedId: targetUserId },
        { blockerId: targetUserId, blockedId: viewerUserId },
      ],
    },
    select: { id: true },
  });
  if (blocked) throw ApiError.notFound('Profile not found.');

  // Connection check — determines photo and guardian visibility
  const connection = await prisma.connection.findFirst({
    where: {
      OR: [
        { user1Id: viewerUserId, user2Id: targetUserId },
        { user1Id: targetUserId, user2Id: viewerUserId },
      ],
    },
    select: { id: true },
  });
  const isConnected = !!connection;

  // Fetch profile with visibility-filtered photos
  const visiblePhotoStatuses = isConnected
    ? ['PUBLIC', 'MEMBERS_ONLY', 'CONNECTIONS_ONLY']
    : ['PUBLIC', 'MEMBERS_ONLY'];

  const profile = await prisma.userProfile.findUnique({
    where: { id: targetProfile.id },
    include: {
      religiousDetails: true,
      educationCareer: true,
      familyBackground: true,
      partnerPreference: true,
      photos: {
        where: { visibility: { in: visiblePhotoStatuses } },
        orderBy: { displayOrder: 'asc' },
      },
      // Guardian details are sensitive — only expose to connected users
      guardian: true,
    },
  });

  if (!isConnected && profile) {
    profile.guardian = null;
  }

  // Record profile view and update viewer's lastActiveAt asynchronously
  prisma.profileView.create({ data: { viewerId: viewerUserId, viewedId: targetUserId } })
    .catch((err) => logger.warn(`ProfileView insert failed: ${err.message}`));

  prisma.userProfile.updateMany({ where: { userId: viewerUserId }, data: { lastActiveAt: new Date() } })
    .catch((err) => logger.warn(`lastActiveAt update failed for userId=${viewerUserId}: ${err.message}`));

  return { ...profile, isConnected };
};

module.exports = {
  getByUserId, create, update, updateReligious, updateEducation, updateFamily,
  updatePreferences, updateGuardian, updateVisibility, submitForReview,
  uploadPhotos, deletePhoto, updatePhotoMeta, getPublicProfile,
};
