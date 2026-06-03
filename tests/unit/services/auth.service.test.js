'use strict';

// ─── Module mocks (hoisted before any require) ────────────────────────────────
jest.mock('../../../src/config/database', () => require('../../setup/factories').makePrismaMock());
jest.mock('../../../src/queues/email.queue', () => ({
  enqueueOtpEmail:    jest.fn(),
  enqueueWelcomeEmail: jest.fn(),
}));
jest.mock('../../../src/utils/otp', () => ({
  generateOtp:  jest.fn(),
  hashOtp:      jest.fn(),
  verifyOtp:    jest.fn(),
}));
jest.mock('../../../src/utils/token', () => ({
  signAccessToken:    jest.fn(),
  signRefreshToken:   jest.fn(),
  verifyRefreshToken: jest.fn(),
}));
jest.mock('bcryptjs', () => ({
  hash:    jest.fn(),
  compare: jest.fn(),
}));

// ─── Imports ──────────────────────────────────────────────────────────────────
const authService = require('../../../src/modules/auth/auth.service');
const prisma      = require('../../../src/config/database');
const { enqueueOtpEmail, enqueueWelcomeEmail } = require('../../../src/queues/email.queue');
const { generateOtp, hashOtp, verifyOtp: verifyOtpHash } = require('../../../src/utils/otp');
const { signAccessToken, signRefreshToken, verifyRefreshToken } = require('../../../src/utils/token');
const bcrypt      = require('bcryptjs');
const {
  TEST_USER_ID, createUser, createOtp, createRefreshToken,
} = require('../../setup/factories');

// ─── Shared setup ─────────────────────────────────────────────────────────────
beforeEach(() => {
  jest.resetAllMocks();
  // Re-apply common implementations after reset
  prisma.$transaction.mockImplementation((ops) => Promise.all(ops));
  generateOtp.mockReturnValue('123456');
  hashOtp.mockResolvedValue('$2a$10$hashedotp');
  enqueueOtpEmail.mockResolvedValue({});
  enqueueWelcomeEmail.mockResolvedValue({});
});

// ─── register ─────────────────────────────────────────────────────────────────
describe('register()', () => {
  it('creates user, stores OTP, and enqueues email on success', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    bcrypt.hash.mockResolvedValue('hashed_pw');
    prisma.user.create.mockResolvedValue({ id: TEST_USER_ID });
    prisma.otp.create.mockResolvedValue({});

    const result = await authService.register({ email: 'new@example.com', password: 'Password1' });

    expect(result).toEqual({ userId: TEST_USER_ID });
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ email: 'new@example.com', passwordHash: 'hashed_pw' }) })
    );
    expect(prisma.otp.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ purpose: 'REGISTRATION' }) })
    );
    expect(enqueueOtpEmail).toHaveBeenCalledWith('new@example.com', '123456', 'REGISTRATION');
  });

  it('throws 409 when email already registered', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    await expect(authService.register({ email: 'user@example.com', password: 'Password1' }))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('throws 400 for inactive agent code', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.agent.findUnique.mockResolvedValue({ id: 'ag-1', isActive: false });
    await expect(authService.register({ email: 'new@example.com', password: 'Password1', agentCode: 'BAD' }))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('links agent referral when agentCode is valid', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.agent.findUnique.mockResolvedValue({ id: 'ag-id', isActive: true });
    bcrypt.hash.mockResolvedValue('hashed_pw');
    prisma.user.create.mockResolvedValue({ id: TEST_USER_ID });
    prisma.otp.create.mockResolvedValue({});

    await authService.register({ email: 'new@example.com', password: 'Password1', agentCode: 'AG001' });

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ referredByAgentId: 'ag-id' }) })
    );
  });
});

// ─── verifyOtp ────────────────────────────────────────────────────────────────
describe('verifyOtp()', () => {
  it('marks user verified and sends welcome email on REGISTRATION success', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser({ isVerified: false }));
    prisma.otp.findFirst.mockResolvedValue(createOtp());
    verifyOtpHash.mockResolvedValue(true);
    prisma.otp.update.mockResolvedValue({});
    prisma.user.update.mockResolvedValue({});

    const result = await authService.verifyOtp({ email: 'user@example.com', otp: '123456', purpose: 'REGISTRATION' });

    expect(result).toEqual({ userId: TEST_USER_ID });
    expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: { isVerified: true } }));
    expect(enqueueWelcomeEmail).toHaveBeenCalled();
  });

  it('increments attempts and throws 401 on wrong OTP', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.findFirst.mockResolvedValue(createOtp({ attempts: 1 }));
    verifyOtpHash.mockResolvedValue(false);
    prisma.otp.update.mockResolvedValue({});

    await expect(authService.verifyOtp({ email: 'user@example.com', otp: 'wrong1', purpose: 'REGISTRATION' }))
      .rejects.toMatchObject({ statusCode: 401 });

    expect(prisma.otp.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { attempts: { increment: 1 } } })
    );
  });

  it('throws 400 for expired OTP', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.findFirst.mockResolvedValue(createOtp({ expiresAt: new Date(Date.now() - 1000) }));

    await expect(authService.verifyOtp({ email: 'user@example.com', otp: '123456', purpose: 'REGISTRATION' }))
      .rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining('expired') });
  });

  it('throws 429 when locked out (max attempts within lockout window)', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.findFirst.mockResolvedValue(
      createOtp({ attempts: 3, createdAt: new Date(Date.now() - 2 * 60 * 1000) }) // 2 min ago
    );

    await expect(authService.verifyOtp({ email: 'user@example.com', otp: '123456', purpose: 'REGISTRATION' }))
      .rejects.toMatchObject({ statusCode: 429 });
  });

  it('throws 400 when no pending OTP record exists', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.findFirst.mockResolvedValue(null);

    await expect(authService.verifyOtp({ email: 'user@example.com', otp: '123456', purpose: 'REGISTRATION' }))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('throws 404 when user not found', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(authService.verifyOtp({ email: 'ghost@example.com', otp: '123456', purpose: 'REGISTRATION' }))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});

// ─── resendOtp ────────────────────────────────────────────────────────────────
describe('resendOtp()', () => {
  it('invalidates old OTP, creates new OTP, enqueues email', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.findFirst.mockResolvedValue(null); // no recent failed OTP
    prisma.otp.updateMany.mockResolvedValue({ count: 1 });
    prisma.otp.create.mockResolvedValue({});

    await authService.resendOtp({ email: 'user@example.com', purpose: 'REGISTRATION' });

    expect(prisma.otp.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isUsed: true } })
    );
    expect(enqueueOtpEmail).toHaveBeenCalledWith('user@example.com', '123456', 'REGISTRATION');
  });

  it('throws 429 when account is still in lockout', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.findFirst.mockResolvedValue(
      createOtp({ attempts: 3, createdAt: new Date(Date.now() - 2 * 60 * 1000) })
    );

    await expect(authService.resendOtp({ email: 'user@example.com', purpose: 'REGISTRATION' }))
      .rejects.toMatchObject({ statusCode: 429 });
    expect(enqueueOtpEmail).not.toHaveBeenCalled();
  });

  it('throws 404 for non-existent user', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(authService.resendOtp({ email: 'ghost@example.com', purpose: 'REGISTRATION' }))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});

// ─── login ────────────────────────────────────────────────────────────────────
describe('login()', () => {
  it('returns accessToken, refreshToken, and user on valid credentials', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    bcrypt.compare.mockResolvedValue(true);
    signAccessToken.mockReturnValue('acc_tok');
    signRefreshToken.mockReturnValue('ref_tok');
    prisma.refreshToken.create.mockResolvedValue({});

    const result = await authService.login({ email: 'user@example.com', password: 'Password1' });

    expect(result).toMatchObject({ accessToken: 'acc_tok', refreshToken: 'ref_tok' });
    expect(result.user).toMatchObject({ id: TEST_USER_ID, role: 'USER' });
    expect(result.user.passwordHash).toBeUndefined();
    expect(prisma.refreshToken.create).toHaveBeenCalled();
  });

  it('throws 401 when email does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(authService.login({ email: 'ghost@example.com', password: 'Password1' }))
      .rejects.toMatchObject({ statusCode: 401 });
  });

  it('throws 403 when email is not verified', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser({ isVerified: false }));
    await expect(authService.login({ email: 'user@example.com', password: 'Password1' }))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  it('throws 403 when account is deactivated', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser({ isActive: false }));
    await expect(authService.login({ email: 'user@example.com', password: 'Password1' }))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  it('throws 401 for incorrect password', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    bcrypt.compare.mockResolvedValue(false);
    await expect(authService.login({ email: 'user@example.com', password: 'WrongPass' }))
      .rejects.toMatchObject({ statusCode: 401 });
  });
});

// ─── refreshToken ─────────────────────────────────────────────────────────────
describe('refreshToken()', () => {
  it('revokes old token and issues new tokens', async () => {
    verifyRefreshToken.mockReturnValue({ sub: TEST_USER_ID });
    prisma.refreshToken.findFirst.mockResolvedValue(createRefreshToken());
    prisma.refreshToken.update.mockResolvedValue({});
    prisma.user.findUnique.mockResolvedValue(createUser());
    signAccessToken.mockReturnValue('new_acc');
    signRefreshToken.mockReturnValue('new_ref');
    prisma.refreshToken.create.mockResolvedValue({});

    const result = await authService.refreshToken('old_token');

    expect(result).toEqual({ accessToken: 'new_acc', refreshToken: 'new_ref' });
    expect(prisma.refreshToken.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isRevoked: true } })
    );
  });

  it('throws 401 for an invalid JWT string', async () => {
    verifyRefreshToken.mockImplementation(() => { throw new Error('invalid'); });
    await expect(authService.refreshToken('bad.token')).rejects.toMatchObject({ statusCode: 401 });
  });

  it('throws 401 when token record is not in DB', async () => {
    verifyRefreshToken.mockReturnValue({ sub: TEST_USER_ID });
    prisma.refreshToken.findFirst.mockResolvedValue(null);
    await expect(authService.refreshToken('unregistered')).rejects.toMatchObject({ statusCode: 401 });
  });

  it('throws 401 and revokes when DB token has expired', async () => {
    verifyRefreshToken.mockReturnValue({ sub: TEST_USER_ID });
    prisma.refreshToken.findFirst.mockResolvedValue(
      createRefreshToken({ expiresAt: new Date(Date.now() - 1000) })
    );
    prisma.refreshToken.update.mockResolvedValue({});

    await expect(authService.refreshToken('expired')).rejects.toMatchObject({ statusCode: 401 });
    expect(prisma.refreshToken.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isRevoked: true } })
    );
  });
});

// ─── forgotPassword ───────────────────────────────────────────────────────────
describe('forgotPassword()', () => {
  it('returns undefined silently for non-existent email (anti-enumeration)', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    const result = await authService.forgotPassword('ghost@example.com');
    expect(result).toBeUndefined();
    expect(enqueueOtpEmail).not.toHaveBeenCalled();
  });

  it('invalidates old OTPs and sends new one for known email', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.updateMany.mockResolvedValue({ count: 1 });
    prisma.otp.create.mockResolvedValue({});

    await authService.forgotPassword('user@example.com');

    expect(prisma.otp.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ purpose: 'PASSWORD_RESET' }), data: { isUsed: true } })
    );
    expect(enqueueOtpEmail).toHaveBeenCalledWith('user@example.com', '123456', 'PASSWORD_RESET');
  });
});

// ─── resetPassword ────────────────────────────────────────────────────────────
describe('resetPassword()', () => {
  it('hashes new password and atomically revokes all sessions', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.findFirst.mockResolvedValue(createOtp({ purpose: 'PASSWORD_RESET' }));
    verifyOtpHash.mockResolvedValue(true);
    prisma.otp.update.mockResolvedValue({});
    bcrypt.hash.mockResolvedValue('new_hash');
    prisma.user.update.mockResolvedValue({});
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 2 });

    await authService.resetPassword({ email: 'user@example.com', otp: '123456', newPassword: 'NewPass1' });

    expect(bcrypt.hash).toHaveBeenCalledWith('NewPass1', 10);
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('throws 400 for non-existent user', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(authService.resetPassword({ email: 'ghost@example.com', otp: '123456', newPassword: 'NewPass1' }))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('throws 401 for wrong OTP', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.findFirst.mockResolvedValue(createOtp({ purpose: 'PASSWORD_RESET' }));
    verifyOtpHash.mockResolvedValue(false);
    prisma.otp.update.mockResolvedValue({});

    await expect(authService.resetPassword({ email: 'user@example.com', otp: 'wrong1', newPassword: 'NewPass1' }))
      .rejects.toMatchObject({ statusCode: 401 });
  });
});

// ─── logout ───────────────────────────────────────────────────────────────────
describe('logout()', () => {
  it('revokes the matching refresh token', async () => {
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });
    await authService.logout('some_token', TEST_USER_ID);
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isRevoked: true } })
    );
  });

  it('does nothing when refreshToken is undefined', async () => {
    await authService.logout(undefined, TEST_USER_ID);
    expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
  });
});

// ─── getMe ────────────────────────────────────────────────────────────────────
describe('getMe()', () => {
  it('returns user data without passwordHash', async () => {
    // Simulate what Prisma select:{passwordHash:false} would return — no passwordHash field
    const { passwordHash, ...safeUser } = createUser();
    prisma.user.findUnique.mockResolvedValue({ ...safeUser, profile: null, subscriptions: [] });

    const result = await authService.getMe(TEST_USER_ID);

    expect(result.id).toBe(TEST_USER_ID);
    expect(result.passwordHash).toBeUndefined();
  });

  it('throws 404 when user not found', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(authService.getMe('non-existent')).rejects.toMatchObject({ statusCode: 404 });
  });
});
