'use strict';

// ─── Infrastructure mocks (must be before app import) ────────────────────────
jest.mock('../../src/config/database', () => require('../setup/factories').makePrismaMock());
jest.mock('../../src/config/redis', () => ({ on: jest.fn(), connect: jest.fn(), status: 'ready' }));
jest.mock('../../src/queues/email.queue', () => ({
  enqueueOtpEmail:     jest.fn().mockResolvedValue({}),
  enqueueWelcomeEmail: jest.fn().mockResolvedValue({}),
}));
jest.mock('../../src/queues/notification.queue', () => ({}));
jest.mock('../../src/middlewares/rateLimiter', () => ({
  globalRateLimiter: (req, res, next) => next(),
  authRateLimiter:   (req, res, next) => next(),
  otpRateLimiter:    (req, res, next) => next(),
}));
jest.mock('../../src/utils/otp', () => ({
  generateOtp: jest.fn().mockReturnValue('123456'),
  hashOtp:     jest.fn().mockResolvedValue('$hashed'),
  verifyOtp:   jest.fn().mockResolvedValue(true),
}));
jest.mock('bcryptjs', () => ({
  hash:    jest.fn().mockResolvedValue('$2a$10$hashed'),
  compare: jest.fn().mockResolvedValue(true),
}));

// ─── Imports ──────────────────────────────────────────────────────────────────
const request  = require('supertest');
const app      = require('../../src/app');
const prisma   = require('../../src/config/database');
const bcrypt   = require('bcryptjs');
const { verifyOtp: verifyOtpHash } = require('../../src/utils/otp');
const {
  TEST_USER_ID, createUser, createOtp, createRefreshToken,
  makeAccessToken, makeRefreshToken,
} = require('../setup/factories');

const API = '/api/v1/auth';

// ─── Setup ────────────────────────────────────────────────────────────────────
beforeEach(() => {
  jest.resetAllMocks();
  prisma.$transaction.mockImplementation((ops) => Promise.all(ops));
  require('../../src/utils/otp').generateOtp.mockReturnValue('123456');
  require('../../src/utils/otp').hashOtp.mockResolvedValue('$hashed');
  require('../../src/utils/otp').verifyOtp.mockResolvedValue(true);
  require('bcryptjs').hash.mockResolvedValue('$2a$10$hashed');
  require('bcryptjs').compare.mockResolvedValue(true);
  require('../../src/queues/email.queue').enqueueOtpEmail.mockResolvedValue({});
  require('../../src/queues/email.queue').enqueueWelcomeEmail.mockResolvedValue({});
});

// ─── POST /auth/register ──────────────────────────────────────────────────────
describe('POST /auth/register', () => {
  it('201 — creates user and returns userId', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({ id: TEST_USER_ID });
    prisma.otp.create.mockResolvedValue({});

    const res = await request(app).post(`${API}/register`).send({
      email:    'new@example.com',
      password: 'Password1',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.userId).toBe(TEST_USER_ID);
  });

  it('409 — when email already registered', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());

    const res = await request(app).post(`${API}/register`).send({
      email:    'user@example.com',
      password: 'Password1',
    });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  it('400 — on Zod validation failure (invalid email)', async () => {
    const res = await request(app).post(`${API}/register`).send({
      email:    'not-an-email',
      password: 'Password1',
    });

    expect(res.status).toBe(400);
    expect(res.body.errors).toBeDefined();
  });

  it('400 — on weak password (no uppercase)', async () => {
    const res = await request(app).post(`${API}/register`).send({
      email:    'new@example.com',
      password: 'password1',
    });

    expect(res.status).toBe(400);
  });
});

// ─── POST /auth/verify-otp ────────────────────────────────────────────────────
describe('POST /auth/verify-otp', () => {
  it('200 — verifies REGISTRATION OTP and returns userId', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser({ isVerified: false }));
    prisma.otp.findFirst.mockResolvedValue(createOtp());
    prisma.otp.update.mockResolvedValue({});
    prisma.user.update.mockResolvedValue({});

    const res = await request(app).post(`${API}/verify-otp`).send({
      email:   'user@example.com',
      otp:     '123456',
      purpose: 'REGISTRATION',
    });

    expect(res.status).toBe(200);
    expect(res.body.data.userId).toBeDefined();
  });

  it('401 — for wrong OTP', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.findFirst.mockResolvedValue(createOtp());
    verifyOtpHash.mockResolvedValue(false);
    prisma.otp.update.mockResolvedValue({});

    const res = await request(app).post(`${API}/verify-otp`).send({
      email:   'user@example.com',
      otp:     '000000',
      purpose: 'REGISTRATION',
    });

    expect(res.status).toBe(401);
  });

  it('400 — on Zod failure (OTP not 6 digits)', async () => {
    const res = await request(app).post(`${API}/verify-otp`).send({
      email:   'user@example.com',
      otp:     '12',
      purpose: 'REGISTRATION',
    });

    expect(res.status).toBe(400);
  });
});

// ─── POST /auth/resend-otp ────────────────────────────────────────────────────
describe('POST /auth/resend-otp', () => {
  it('200 — resends OTP', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.findFirst.mockResolvedValue(null);
    prisma.otp.updateMany.mockResolvedValue({ count: 0 });
    prisma.otp.create.mockResolvedValue({});

    const res = await request(app).post(`${API}/resend-otp`).send({
      email:   'user@example.com',
      purpose: 'REGISTRATION',
    });

    expect(res.status).toBe(200);
  });

  it('404 — for unknown email', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const res = await request(app).post(`${API}/resend-otp`).send({
      email:   'ghost@example.com',
      purpose: 'REGISTRATION',
    });

    expect(res.status).toBe(404);
  });
});

// ─── POST /auth/login ─────────────────────────────────────────────────────────
describe('POST /auth/login', () => {
  it('200 — returns tokens and user on valid credentials', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.refreshToken.create.mockResolvedValue({});

    const res = await request(app).post(`${API}/login`).send({
      email:    'user@example.com',
      password: 'Password1',
    });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('accessToken');
    expect(res.body.data).toHaveProperty('refreshToken');
    expect(res.body.data.user).toHaveProperty('id');
  });

  it('401 — for non-existent email', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const res = await request(app).post(`${API}/login`).send({
      email:    'ghost@example.com',
      password: 'Password1',
    });

    expect(res.status).toBe(401);
  });

  it('403 — for unverified user', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser({ isVerified: false }));

    const res = await request(app).post(`${API}/login`).send({
      email:    'user@example.com',
      password: 'Password1',
    });

    expect(res.status).toBe(403);
  });

  it('401 — for wrong password', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    bcrypt.compare.mockResolvedValue(false);

    const res = await request(app).post(`${API}/login`).send({
      email:    'user@example.com',
      password: 'WrongPassword1',
    });

    expect(res.status).toBe(401);
  });

  it('400 — on missing required fields', async () => {
    const res = await request(app).post(`${API}/login`).send({ email: 'user@example.com' });
    expect(res.status).toBe(400);
  });
});

// ─── POST /auth/refresh-token ─────────────────────────────────────────────────
describe('POST /auth/refresh-token', () => {
  it('200 — rotates and returns new tokens', async () => {
    const oldToken    = makeRefreshToken();
    prisma.refreshToken.findFirst.mockResolvedValue(createRefreshToken());
    prisma.refreshToken.update.mockResolvedValue({});
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.refreshToken.create.mockResolvedValue({});

    const res = await request(app).post(`${API}/refresh-token`).send({ refreshToken: oldToken });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('accessToken');
    expect(res.body.data).toHaveProperty('refreshToken');
  });

  it('401 — for an invalid token string', async () => {
    const res = await request(app).post(`${API}/refresh-token`).send({ refreshToken: 'bad.token.value' });
    expect(res.status).toBe(401);
  });
});

// ─── POST /auth/forgot-password ───────────────────────────────────────────────
describe('POST /auth/forgot-password', () => {
  it('200 — always responds 200 regardless of email existence (anti-enumeration)', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const res = await request(app).post(`${API}/forgot-password`).send({ email: 'ghost@example.com' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('200 — and sends OTP when email exists', async () => {
    const { enqueueOtpEmail } = require('../../src/queues/email.queue');
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.updateMany.mockResolvedValue({ count: 0 });
    prisma.otp.create.mockResolvedValue({});

    const res = await request(app).post(`${API}/forgot-password`).send({ email: 'user@example.com' });

    expect(res.status).toBe(200);
    expect(enqueueOtpEmail).toHaveBeenCalledWith('user@example.com', '123456', 'PASSWORD_RESET');
  });
});

// ─── POST /auth/reset-password ────────────────────────────────────────────────
describe('POST /auth/reset-password', () => {
  it('200 — resets password and revokes sessions', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.otp.findFirst.mockResolvedValue(createOtp({ purpose: 'PASSWORD_RESET' }));
    prisma.otp.update.mockResolvedValue({});
    prisma.user.update.mockResolvedValue({});
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    const res = await request(app).post(`${API}/reset-password`).send({
      email:       'user@example.com',
      otp:         '123456',
      newPassword: 'NewSecure1',
    });

    expect(res.status).toBe(200);
  });

  it('400 — on validation failure (OTP not 6 digits)', async () => {
    const res = await request(app).post(`${API}/reset-password`).send({
      email:       'user@example.com',
      otp:         '12',
      newPassword: 'NewSecure1',
    });

    expect(res.status).toBe(400);
  });
});

// ─── GET /auth/me & POST /auth/logout (authenticated) ────────────────────────
describe('Authenticated routes', () => {
  let token;

  beforeEach(() => {
    token = makeAccessToken();
    // authenticate middleware DB call
    prisma.user.findUnique.mockResolvedValue(createUser());
  });

  it('GET /auth/me — 200 for authenticated user', async () => {
    // Second findUnique call (in getMe service)
    prisma.user.findUnique
      .mockResolvedValueOnce(createUser())  // authenticate
      .mockResolvedValueOnce({ ...createUser(), profile: null, subscriptions: [] }); // getMe

    const res = await request(app)
      .get(`${API}/me`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(TEST_USER_ID);
  });

  it('GET /auth/me — 401 without token', async () => {
    const res = await request(app).get(`${API}/me`);
    expect(res.status).toBe(401);
  });

  it('POST /auth/logout — 200 for authenticated user', async () => {
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    const res = await request(app)
      .post(`${API}/logout`)
      .set('Authorization', `Bearer ${token}`)
      .send({ refreshToken: makeRefreshToken() });

    expect(res.status).toBe(200);
  });

  it('POST /auth/logout — 401 without token', async () => {
    const res = await request(app).post(`${API}/logout`).send({ refreshToken: 'x' });
    expect(res.status).toBe(401);
  });
});
