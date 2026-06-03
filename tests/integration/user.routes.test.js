'use strict';

jest.mock('../../src/config/database', () => require('../setup/factories').makePrismaMock());
jest.mock('../../src/config/redis', () => ({ on: jest.fn(), connect: jest.fn(), status: 'ready' }));
jest.mock('../../src/queues/email.queue', () => ({ enqueueOtpEmail: jest.fn(), enqueueWelcomeEmail: jest.fn() }));
jest.mock('../../src/queues/notification.queue', () => ({}));
jest.mock('../../src/middlewares/rateLimiter', () => ({
  globalRateLimiter: (req, res, next) => next(),
  authRateLimiter:   (req, res, next) => next(),
  otpRateLimiter:    (req, res, next) => next(),
}));
jest.mock('bcryptjs', () => ({ hash: jest.fn().mockResolvedValue('$hashed'), compare: jest.fn() }));

const request  = require('supertest');
const app      = require('../../src/app');
const prisma   = require('../../src/config/database');
const bcrypt   = require('bcryptjs');
const {
  TEST_USER_ID, TEST_ADMIN_ID, TEST_PLAN_ID,
  createUser, createAdmin, createPlan,
  makeAccessToken, makeAdminToken,
} = require('../setup/factories');

const API       = '/api/v1/users';
const USER_TOKEN  = makeAccessToken();
const ADMIN_TOKEN = makeAdminToken();

const SUMMARY = { id: TEST_USER_ID, email: 'user@example.com', role: 'USER', isActive: true, isVerified: true, profile: null };

beforeEach(() => {
  jest.resetAllMocks();
  prisma.$transaction.mockImplementation((ops) => Promise.all(ops));
  bcrypt.compare.mockResolvedValue(true);
  bcrypt.hash.mockResolvedValue('$hashed');
});

// Authenticate middleware DB stub — called once per request
const stubAuth = (user = createUser()) => prisma.user.findUnique.mockResolvedValueOnce(user);
const stubAdminAuth = () => stubAuth(createAdmin());

// ─── GET /users (admin only) ──────────────────────────────────────────────────
describe('GET /users', () => {
  it('200 — admin can list users with pagination', async () => {
    stubAdminAuth();
    prisma.user.findMany.mockResolvedValue([SUMMARY]);
    prisma.user.count.mockResolvedValue(1);
    prisma.$transaction.mockResolvedValue([[SUMMARY], 1]);

    const res = await request(app)
      .get(API)
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.pagination).toBeDefined();
  });

  it('403 — regular user cannot list users', async () => {
    stubAuth();

    const res = await request(app)
      .get(API)
      .set('Authorization', `Bearer ${USER_TOKEN}`);

    expect(res.status).toBe(403);
  });

  it('401 — unauthenticated request rejected', async () => {
    const res = await request(app).get(API);
    expect(res.status).toBe(401);
  });
});

// ─── GET /users/:id ───────────────────────────────────────────────────────────
describe('GET /users/:id', () => {
  it('200 — returns user data for authenticated request', async () => {
    stubAuth();
    prisma.user.findUnique.mockResolvedValueOnce({ ...SUMMARY, subscriptions: [] });

    const res = await request(app)
      .get(`${API}/${TEST_USER_ID}`)
      .set('Authorization', `Bearer ${USER_TOKEN}`);

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(TEST_USER_ID);
  });

  it('404 — when user does not exist', async () => {
    stubAuth();
    prisma.user.findUnique.mockResolvedValueOnce(null);

    const res = await request(app)
      .get(`${API}/00000000-0000-0000-0000-000000000000`)
      .set('Authorization', `Bearer ${USER_TOKEN}`);

    expect(res.status).toBe(404);
  });

  it('401 — without token', async () => {
    const res = await request(app).get(`${API}/${TEST_USER_ID}`);
    expect(res.status).toBe(401);
  });
});

// ─── PATCH /users/me/password ─────────────────────────────────────────────────
describe('PATCH /users/me/password', () => {
  it('200 — changes password with correct current password', async () => {
    stubAuth();
    prisma.user.findUnique.mockResolvedValueOnce(createUser()); // service findUnique
    prisma.user.update.mockResolvedValue({});
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    const res = await request(app)
      .patch(`${API}/me/password`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ currentPassword: 'Password1', newPassword: 'NewPass1A' });

    expect(res.status).toBe(200);
  });

  it('401 — wrong current password', async () => {
    stubAuth();
    prisma.user.findUnique.mockResolvedValueOnce(createUser());
    bcrypt.compare.mockResolvedValue(false);

    const res = await request(app)
      .patch(`${API}/me/password`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ currentPassword: 'Wrong1Pass', newPassword: 'NewPass1A' });

    expect(res.status).toBe(401);
  });

  it('400 — validation failure (weak new password)', async () => {
    stubAuth();

    const res = await request(app)
      .patch(`${API}/me/password`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ currentPassword: 'Password1', newPassword: 'weak' });

    expect(res.status).toBe(400);
  });
});

// ─── DELETE /users/me ─────────────────────────────────────────────────────────
describe('DELETE /users/me', () => {
  it('200 — deactivates own account', async () => {
    stubAuth();
    prisma.user.update.mockResolvedValue({});
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    const res = await request(app)
      .delete(`${API}/me`)
      .set('Authorization', `Bearer ${USER_TOKEN}`);

    expect(res.status).toBe(200);
  });

  it('401 — without token', async () => {
    const res = await request(app).delete(`${API}/me`);
    expect(res.status).toBe(401);
  });
});

// ─── PATCH /users/:id/status ──────────────────────────────────────────────────
describe('PATCH /users/:id/status', () => {
  it('200 — admin toggles user status', async () => {
    stubAdminAuth();
    prisma.user.findUnique.mockResolvedValueOnce(createUser({ isActive: true })); // target lookup
    prisma.user.update.mockResolvedValue({ ...SUMMARY, isActive: false });
    prisma.auditLog.create.mockResolvedValue({});
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    const res = await request(app)
      .patch(`${API}/${TEST_USER_ID}/status`)
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
      .send({ isActive: false, reason: 'Policy violation' });

    expect(res.status).toBe(200);
  });

  it('403 — regular user cannot toggle status', async () => {
    stubAuth();

    const res = await request(app)
      .patch(`${API}/${TEST_USER_ID}/status`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ isActive: false });

    expect(res.status).toBe(403);
  });

  it('400 — validation failure (missing isActive)', async () => {
    stubAdminAuth();

    const res = await request(app)
      .patch(`${API}/${TEST_USER_ID}/status`)
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
      .send({});

    expect(res.status).toBe(400);
  });
});

// ─── POST /users/:id/grant-premium ───────────────────────────────────────────
describe('POST /users/:id/grant-premium', () => {
  it('200 — admin grants premium subscription', async () => {
    stubAdminAuth();
    prisma.user.findUnique.mockResolvedValueOnce(createUser());
    prisma.subscriptionPlan.findUnique.mockResolvedValueOnce(createPlan());
    prisma.subscription.updateMany.mockResolvedValue({ count: 0 });
    prisma.subscription.create.mockResolvedValue({
      id: 'sub-1',
      plan: { name: 'GOLD' },
      startedAt: new Date(),
      expiresAt:  new Date(),
      isActive:   true,
    });
    prisma.userProfile.updateMany.mockResolvedValue({ count: 0 });
    prisma.auditLog.create.mockResolvedValue({});

    const res = await request(app)
      .post(`${API}/${TEST_USER_ID}/grant-premium`)
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
      .send({ planId: TEST_PLAN_ID });

    expect(res.status).toBe(200);
  });

  it('403 — regular user cannot grant premium', async () => {
    stubAuth();

    const res = await request(app)
      .post(`${API}/${TEST_USER_ID}/grant-premium`)
      .set('Authorization', `Bearer ${USER_TOKEN}`)
      .send({ planId: TEST_PLAN_ID });

    expect(res.status).toBe(403);
  });

  it('400 — validation failure (invalid planId UUID)', async () => {
    stubAdminAuth();

    const res = await request(app)
      .post(`${API}/${TEST_USER_ID}/grant-premium`)
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
      .send({ planId: 'not-a-uuid' });

    expect(res.status).toBe(400);
  });
});
