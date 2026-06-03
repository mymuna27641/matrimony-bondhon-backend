'use strict';

const prisma = require('../../config/database');
const { ApiError } = require('../../utils/ApiError');
const { paginate, buildPaginationMeta } = require('../../utils/pagination');
const { getSignedPrivateUrl } = require('../../utils/storage');
const notificationService = require('../notification/notification.service');

// NID docs live in a private bucket and are stored as bare object keys.
// Swap each key for a short-lived presigned URL whenever a record is read.
const withSignedNidUrls = async (record) => {
  if (!record) return record;
  const [nidFrontUrl, nidBackUrl, selfieUrl] = await Promise.all([
    getSignedPrivateUrl(record.nidFrontUrl),
    getSignedPrivateUrl(record.nidBackUrl),
    getSignedPrivateUrl(record.selfieUrl),
  ]);
  return { ...record, nidFrontUrl, nidBackUrl, selfieUrl };
};

const submitNid = async (userId, files) => {
  if (!files?.nidFront?.[0] || !files?.nidBack?.[0] || !files?.selfie?.[0]) {
    throw ApiError.badRequest('nidFront, nidBack, and selfie files are all required.');
  }

  const existing = await prisma.nidVerification.findUnique({ where: { userId } });
  if (existing) {
    if (existing.status === 'PENDING') {
      throw ApiError.conflict('NID verification already submitted and awaiting review.');
    }
    if (existing.status === 'APPROVED') {
      throw ApiError.conflict('NID already verified.');
    }
    // REJECTED — allow resubmission by replacing old record
    await prisma.nidVerification.delete({ where: { userId } });
  }

  return prisma.nidVerification.create({
    data: {
      userId,
      nidFrontUrl: files.nidFront[0].location,
      nidBackUrl:  files.nidBack[0].location,
      selfieUrl:   files.selfie[0].location,
    },
  });
};

const getStatus = async (userId) => {
  const verification = await prisma.nidVerification.findUnique({ where: { userId } });
  if (!verification) throw ApiError.notFound('No NID verification submission found.');
  return withSignedNidUrls(verification);
};

const getQueue = async (query = {}) => {
  const { page, limit } = query;
  const { skip, take } = paginate(page, limit);

  const where = { status: 'PENDING' };

  const [data, total] = await Promise.all([
    prisma.nidVerification.findMany({
      where,
      orderBy: { submittedAt: 'asc' },
      skip,
      take,
      include: {
        user: {
          select: {
            id: true,
            email: true,
            phone: true,
            profile: { select: { fullName: true, dateOfBirth: true, gender: true } },
          },
        },
      },
    }),
    prisma.nidVerification.count({ where }),
  ]);

  const signed = await Promise.all(data.map(withSignedNidUrls));

  return { data: signed, pagination: buildPaginationMeta(total, take, skip) };
};

const approve = async (verificationId, adminId) => {
  const verification = await prisma.nidVerification.findUnique({ where: { id: verificationId } });
  if (!verification) throw ApiError.notFound('Verification not found.');
  if (verification.status !== 'PENDING') throw ApiError.conflict('Verification already reviewed.');

  await prisma.$transaction([
    prisma.nidVerification.update({
      where: { id: verificationId },
      data: { status: 'APPROVED', reviewedBy: adminId, reviewedAt: new Date() },
    }),
    prisma.userProfile.update({
      where: { userId: verification.userId },
      data: { nidVerified: true },
    }),
  ]);

  await notificationService.create(
    verification.userId,
    'NID_VERIFICATION',
    'NID Verified!',
    'Your National ID has been verified. A verified badge has been added to your profile.',
    { verificationId },
  ).catch(() => {});
};

const reject = async (verificationId, reason, adminId) => {
  if (!reason) throw ApiError.badRequest('Rejection reason is required.');

  const verification = await prisma.nidVerification.findUnique({ where: { id: verificationId } });
  if (!verification) throw ApiError.notFound('Verification not found.');
  if (verification.status !== 'PENDING') throw ApiError.conflict('Verification already reviewed.');

  await prisma.nidVerification.update({
    where: { id: verificationId },
    data: { status: 'REJECTED', rejectionReason: reason, reviewedBy: adminId, reviewedAt: new Date() },
  });

  await notificationService.create(
    verification.userId,
    'NID_VERIFICATION',
    'NID Verification Rejected',
    `Your NID verification was rejected. Reason: ${reason}. You may resubmit with clearer documents.`,
    { verificationId },
  ).catch(() => {});
};

module.exports = { submitNid, getStatus, getQueue, approve, reject };
