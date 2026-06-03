'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('../../config/database');
const { redis } = require('../../config/redis');
const { config } = require('../../config');
const { ApiError } = require('../../utils/ApiError');
const { generateOtp, hashOtp, verifyOtp: verifyOtpHash } = require('../../utils/otp');
const { signAccessToken, signRefreshToken, verifyRefreshToken } = require('../../utils/token');
const { enqueueOtpEmail, enqueueWelcomeEmail } = require('../../queues/email.queue');

// Pending registration TTL: OTP expiry + a small buffer so resend still works
const PENDING_REG_TTL_SEC = (config.otp.expiryMinutes + config.otp.lockoutMinutes) * 60;

// SHA-256 hash for refresh tokens — fast, deterministic, safe for high-entropy tokens
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// Parse JWT expiry strings like '30d', '15m' to milliseconds
const parseExpiryMs = (expiresIn) => {
  const match = String(expiresIn).match(/^(\d+)(s|m|h|d)$/);
  if (!match) return 30 * 24 * 60 * 60 * 1000;
  const [, value, unit] = match;
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return parseInt(value, 10) * multipliers[unit];
};

// Shared OTP lookup + lockout + verify logic
const resolveOtp = async (email, purpose, plainOtp) => {
  const record = await prisma.otp.findFirst({
    where: { email, purpose, isUsed: false },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) throw ApiError.badRequest('No pending OTP found. Please request a new one.');
  if (new Date() > record.expiresAt) throw ApiError.badRequest('OTP has expired. Please request a new one.');

  if (record.attempts >= config.otp.maxAttempts) {
    const lockoutUntil = new Date(record.createdAt.getTime() + config.otp.lockoutMinutes * 60 * 1000);
    if (new Date() < lockoutUntil) throw ApiError.tooManyRequests('Too many failed attempts. Please try again later.');
  }

  const isValid = await verifyOtpHash(plainOtp, record.otpHash);
  if (!isValid) {
    await prisma.otp.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
    throw ApiError.unauthorized('Invalid OTP.');
  }

  return record;
};

const register = async (data) => {
  const { email, phone, password, agentCode } = data;

  // Reject if email already fully registered
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw ApiError.conflict('Email is already registered.');

  if (phone) {
    const phoneExists = await prisma.user.findUnique({ where: { phone } });
    if (phoneExists) throw ApiError.conflict('Phone number is already registered.');
  }

  let referredByAgentId = null;
  if (agentCode) {
    const agent = await prisma.agent.findUnique({
      where: { referralCode: agentCode },
      select: { id: true, isActive: true },
    });
    if (!agent || !agent.isActive) throw ApiError.badRequest('Invalid agent referral code.');
    referredByAgentId = agent.id;
  }

  const passwordHash = await bcrypt.hash(password, 10);

  // Store pending data in Redis — no DB user row yet
  await redis.set(
    `pending_reg:${email}`,
    JSON.stringify({ email, phone: phone ?? null, passwordHash, referredByAgentId }),
    'EX',
    PENDING_REG_TTL_SEC,
  );

  // Invalidate any previous unverified OTPs for this email
  await prisma.otp.updateMany({
    where: { email, purpose: 'REGISTRATION', isUsed: false },
    data: { isUsed: true },
  });

  const otp = generateOtp();
  const otpHash = await hashOtp(otp);
  const expiresAt = new Date(Date.now() + config.otp.expiryMinutes * 60 * 1000);

  // OTP created without a userId — user row doesn't exist yet
  await prisma.otp.create({
    data: { email, otpHash, purpose: 'REGISTRATION', expiresAt },
  });

  await enqueueOtpEmail(email, otp, 'REGISTRATION');

  return {};
};

const verifyOtp = async (data) => {
  const { email, otp, purpose } = data;

  if (purpose === 'REGISTRATION') {
    // Verify the OTP first (before touching the DB)
    const record = await resolveOtp(email, purpose, otp);
    await prisma.otp.update({ where: { id: record.id }, data: { isUsed: true } });

    // Pull pending registration data from Redis
    const raw = await redis.get(`pending_reg:${email}`);
    if (!raw) throw ApiError.badRequest('Registration session expired. Please register again.');

    const { phone, passwordHash, referredByAgentId } = JSON.parse(raw);

    // Create the user row — only now that email is confirmed
    const user = await prisma.user.create({
      data: {
        email,
        ...(phone && { phone }),
        passwordHash,
        ...(referredByAgentId && { referredByAgentId }),
        isVerified: true,
      },
      select: { id: true, email: true, role: true },
    });

    // Issue tokens so the frontend can log the user in immediately
    const accessToken = signAccessToken(user.id, user.role);
    const newRefreshToken = signRefreshToken(user.id);
    const tokenHash = hashToken(newRefreshToken);
    const expiresAt = new Date(Date.now() + parseExpiryMs(config.jwt.refreshExpiresIn));

    await prisma.refreshToken.create({
      data: { userId: user.id, tokenHash, expiresAt },
    });

    await redis.del(`pending_reg:${email}`);
    await enqueueWelcomeEmail(email, email);

    return {
      accessToken,
      refreshToken: newRefreshToken,
      user: { id: user.id, email: user.email, role: user.role },
    };
  }

  // All other purposes require an existing user
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) throw ApiError.notFound('User not found.');

  const record = await resolveOtp(email, purpose, otp);
  await prisma.otp.update({ where: { id: record.id }, data: { isUsed: true } });

  return {};
};

const resendOtp = async (data) => {
  const { email, purpose } = data;

  if (purpose === 'REGISTRATION') {
    // No user row yet — check that pending registration still exists in Redis
    const pending = await redis.get(`pending_reg:${email}`);
    if (!pending) throw ApiError.badRequest('Registration session expired. Please register again.');
  } else {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) throw ApiError.notFound('User not found.');
  }

  const lastOtp = await prisma.otp.findFirst({
    where: { email, purpose, isUsed: false },
    orderBy: { createdAt: 'desc' },
  });

  if (lastOtp && lastOtp.attempts >= config.otp.maxAttempts) {
    const lockoutUntil = new Date(lastOtp.createdAt.getTime() + config.otp.lockoutMinutes * 60 * 1000);
    if (new Date() < lockoutUntil) throw ApiError.tooManyRequests('Account is temporarily locked. Please try again later.');
  }

  await prisma.otp.updateMany({ where: { email, purpose, isUsed: false }, data: { isUsed: true } });

  const otp = generateOtp();
  const otpHash = await hashOtp(otp);
  const expiresAt = new Date(Date.now() + config.otp.expiryMinutes * 60 * 1000);

  // For REGISTRATION: OTP has no userId (user row doesn't exist yet)
  // For other purposes: attach userId via email lookup above
  if (purpose === 'REGISTRATION') {
    await prisma.otp.create({ data: { email, otpHash, purpose, expiresAt } });
    // Refresh Redis TTL so the session stays alive for the new OTP window
    await redis.expire(`pending_reg:${email}`, PENDING_REG_TTL_SEC);
  } else {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    await prisma.otp.create({ data: { userId: user.id, email, otpHash, purpose, expiresAt } });
  }

  await enqueueOtpEmail(email, otp, purpose);
};

const login = async (data) => {
  const { email, password } = data;

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, passwordHash: true, role: true, isActive: true, isVerified: true },
  });

  if (!user) throw ApiError.unauthorized('Invalid email or password.');
  if (!user.isVerified) throw ApiError.forbidden('Email not verified. Please verify your email first.');
  if (!user.isActive) throw ApiError.forbidden('Your account has been deactivated. Please contact support.');

  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) throw ApiError.unauthorized('Invalid email or password.');

  const accessToken = signAccessToken(user.id, user.role);
  const newRefreshToken = signRefreshToken(user.id);
  const tokenHash = hashToken(newRefreshToken);
  const expiresAt = new Date(Date.now() + parseExpiryMs(config.jwt.refreshExpiresIn));

  await prisma.refreshToken.create({
    data: { userId: user.id, tokenHash, expiresAt },
  });

  return {
    accessToken,
    refreshToken: newRefreshToken,
    user: { id: user.id, email: user.email, role: user.role },
  };
};

const refreshToken = async (token) => {
  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    throw ApiError.unauthorized('Invalid refresh token.');
  }

  const tokenHash = hashToken(token);
  const tokenRecord = await prisma.refreshToken.findFirst({
    where: { userId: payload.sub, tokenHash, isRevoked: false },
  });

  if (!tokenRecord) throw ApiError.unauthorized('Invalid refresh token.');

  if (new Date() > tokenRecord.expiresAt) {
    await prisma.refreshToken.update({ where: { id: tokenRecord.id }, data: { isRevoked: true } });
    throw ApiError.unauthorized('Refresh token expired. Please log in again.');
  }

  // Rotate: revoke old, issue new
  await prisma.refreshToken.update({ where: { id: tokenRecord.id }, data: { isRevoked: true } });

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, role: true, isActive: true },
  });
  if (!user || !user.isActive) throw ApiError.unauthorized('Account not accessible.');

  const accessToken = signAccessToken(user.id, user.role);
  const newRefreshToken = signRefreshToken(user.id);
  const newTokenHash = hashToken(newRefreshToken);
  const expiresAt = new Date(Date.now() + parseExpiryMs(config.jwt.refreshExpiresIn));

  await prisma.refreshToken.create({
    data: { userId: user.id, tokenHash: newTokenHash, expiresAt },
  });

  return { accessToken, refreshToken: newRefreshToken };
};

const forgotPassword = async (email) => {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) return; // Silent — no email enumeration

  await prisma.otp.updateMany({
    where: { email, purpose: 'PASSWORD_RESET', isUsed: false },
    data: { isUsed: true },
  });

  const otp = generateOtp();
  const otpHash = await hashOtp(otp);
  const expiresAt = new Date(Date.now() + config.otp.expiryMinutes * 60 * 1000);

  await prisma.otp.create({
    data: { userId: user.id, email, otpHash, purpose: 'PASSWORD_RESET', expiresAt },
  });

  await enqueueOtpEmail(email, otp, 'PASSWORD_RESET');
};

const resetPassword = async (data) => {
  const { email, otp, newPassword } = data;

  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) throw ApiError.badRequest('Invalid request.');

  const record = await resolveOtp(email, 'PASSWORD_RESET', otp);

  await prisma.otp.update({ where: { id: record.id }, data: { isUsed: true } });

  const passwordHash = await bcrypt.hash(newPassword, 10);

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
    prisma.refreshToken.updateMany({ where: { userId: user.id }, data: { isRevoked: true } }),
  ]);
};

const logout = async (refreshTokenStr, userId) => {
  if (!refreshTokenStr) return;
  const tokenHash = hashToken(refreshTokenStr);
  await prisma.refreshToken.updateMany({
    where: { userId, tokenHash, isRevoked: false },
    data: { isRevoked: true },
  });
};

const getMe = async (userId) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      phone: true,
      role: true,
      isActive: true,
      isVerified: true,
      createdAt: true,
      _count: { select: { profileViewedBy: true } },
      profile: {
        select: {
          id: true,
          fullName: true,
          gender: true,
          profileStatus: true,
          profileCompletionPct: true,
          showFullName: true,
          lastActiveAt: true,
          nidVerified: true,
          premiumBadge: true,
          photos: {
            where: { isPrimary: true },
            select: { photoUrl: true },
            take: 1,
          },
        },
      },
      subscriptions: {
        where: { isActive: true },
        orderBy: { expiresAt: 'desc' },
        select: {
          plan: { select: { name: true } },
          expiresAt: true,
        },
        take: 1,
      },
    },
  });

  if (!user) throw ApiError.notFound('User not found.');
  return user;
};

module.exports = { register, verifyOtp, resendOtp, login, refreshToken, forgotPassword, resetPassword, logout, getMe };
