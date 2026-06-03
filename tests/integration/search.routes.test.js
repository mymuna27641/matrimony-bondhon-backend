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

const request = require('supertest');
const app     = require('../../src/app');
const prisma  = require('../../src/config/database');
const {
  TEST_USER_ID, createUser, createProfile, createSubscription,
  makeAccessToken,
} = require('../setup/factories');

const API   = '/api/v1/search';
const TOKEN = makeAccessToken();

const profileCard = () => ({
  ...createProfile(),
  educationCareer: { educationLevel: 'MASTERS', profession: 'Engineer' },
  photos: [],
});

beforeEach(() => {
  jest.resetAllMocks();
  prisma.$transaction.mockImplementation((ops) => Promise.all(ops));
  // Auth middleware stub
  prisma.user.findUnique.mockResolvedValue(createUser());
});

// ─── GET /search ──────────────────────────────────────────────────────────────
describe('GET /search', () => {
  beforeEach(() => {
    prisma.subscription.findFirst.mockResolvedValue(null);
    prisma.block.findMany.mockResolvedValue([]);
    prisma.userProfile.findMany.mockResolvedValue([profileCard()]);
    prisma.userProfile.count.mockResolvedValue(1);
    prisma.$transaction.mockResolvedValue([[profileCard()], 1]);
  });

  it('200 — returns paginated search results', async () => {
    const res = await request(app)
      .get(API)
      .set('Authorization', `Bearer ${TOKEN}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.pagination).toBeDefined();
  });

  it('200 — accepts valid basic filter params', async () => {
    const res = await request(app)
      .get(API)
      .query({ gender: 'FEMALE', minAge: '22', maxAge: '30', religion: 'ISLAM', sortBy: 'newest' })
      .set('Authorization', `Bearer ${TOKEN}`);

    expect(res.status).toBe(200);
  });

  it('400 — rejects invalid gender enum value', async () => {
    const res = await request(app)
      .get(API)
      .query({ gender: 'UNKNOWN' })
      .set('Authorization', `Bearer ${TOKEN}`);

    expect(res.status).toBe(400);
  });

  it('400 — rejects invalid sortBy value', async () => {
    const res = await request(app)
      .get(API)
      .query({ sortBy: 'random' })
      .set('Authorization', `Bearer ${TOKEN}`);

    expect(res.status).toBe(400);
  });

  it('400 — rejects minAge below 18', async () => {
    const res = await request(app)
      .get(API)
      .query({ minAge: '15' })
      .set('Authorization', `Bearer ${TOKEN}`);

    expect(res.status).toBe(400);
  });

  it('401 — unauthenticated request rejected', async () => {
    const res = await request(app).get(API);
    expect(res.status).toBe(401);
  });

  it('200 — premium filters are silently ignored for free users', async () => {
    const res = await request(app)
      .get(API)
      .query({ complexion: 'FAIR', keyword: 'doctor' })
      .set('Authorization', `Bearer ${TOKEN}`);

    // Still 200 — filters ignored, not rejected
    expect(res.status).toBe(200);
  });
});

// ─── GET /search/suggestions ──────────────────────────────────────────────────
describe('GET /search/suggestions', () => {
  it('403 — free user gets Forbidden', async () => {
    prisma.subscription.findFirst.mockResolvedValue(null);

    const res = await request(app)
      .get(`${API}/suggestions`)
      .set('Authorization', `Bearer ${TOKEN}`);

    expect(res.status).toBe(403);
  });

  it('403 — Silver plan user gets Forbidden', async () => {
    prisma.subscription.findFirst.mockResolvedValue(
      createSubscription({ plan: { name: 'SILVER' } })
    );

    const res = await request(app)
      .get(`${API}/suggestions`)
      .set('Authorization', `Bearer ${TOKEN}`);

    expect(res.status).toBe(403);
  });

  it('200 — Gold user gets match suggestions', async () => {
    prisma.subscription.findFirst.mockResolvedValue(createSubscription({ plan: { name: 'GOLD' } }));
    prisma.userProfile.findUnique.mockResolvedValueOnce(createUser()) // auth
      .mockResolvedValueOnce(createProfile({ gender: 'MALE', partnerPreference: null })); // getMe
    // Re-stub auth call that happens BEFORE service calls
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.userProfile.findUnique.mockResolvedValue(
      createProfile({ gender: 'MALE', partnerPreference: null })
    );
    prisma.block.findMany.mockResolvedValue([]);
    prisma.userProfile.findMany.mockResolvedValue([profileCard()]);

    const res = await request(app)
      .get(`${API}/suggestions`)
      .set('Authorization', `Bearer ${TOKEN}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    if (res.body.data.length > 0) {
      expect(res.body.data[0]).toHaveProperty('matchScore');
    }
  });

  it('401 — unauthenticated request rejected', async () => {
    const res = await request(app).get(`${API}/suggestions`);
    expect(res.status).toBe(401);
  });
});
