'use strict';

jest.mock('../../../src/config/database', () => require('../../setup/factories').makePrismaMock());

const searchService = require('../../../src/modules/search/search.service');
const prisma        = require('../../../src/config/database');
const {
  TEST_USER_ID, createUser, createProfile, createSubscription,
} = require('../../setup/factories');

const FREE_USER  = { id: TEST_USER_ID, role: 'USER', isActive: true };
const ADMIN_USER = { id: 'admin-id', role: 'SUPER_ADMIN', isActive: true };

const profileCard = (overrides = {}) => ({
  ...createProfile(),
  educationCareer: { educationLevel: 'MASTERS', profession: 'Engineer' },
  photos: [],
  ...overrides,
});

beforeEach(() => jest.resetAllMocks());

// ─── search() ─────────────────────────────────────────────────────────────────
describe('search()', () => {
  beforeEach(() => {
    // Default: no active subscription, no blocks
    prisma.subscription.findFirst.mockResolvedValue(null);
    prisma.block.findMany.mockResolvedValue([]);
    prisma.userProfile.findMany.mockResolvedValue([profileCard()]);
    prisma.userProfile.count.mockResolvedValue(1);
    prisma.$transaction.mockImplementation((ops) => Promise.all(ops));
  });

  it('returns paginated results for a free user', async () => {
    const { data, pagination } = await searchService.search(FREE_USER, {});
    expect(Array.isArray(data)).toBe(true);
    expect(pagination).toHaveProperty('total', 1);
  });

  it('excludes own profile from results', async () => {
    await searchService.search(FREE_USER, {});
    const call  = prisma.userProfile.findMany.mock.calls[0][0];
    const notSelf = call.where.AND.find((c) => c.userId);
    expect(notSelf.userId).toEqual({ not: TEST_USER_ID });
  });

  it('excludes blocked users from results', async () => {
    prisma.block.findMany.mockResolvedValue([
      { blockerId: TEST_USER_ID, blockedId: 'blocked-user' },
    ]);
    await searchService.search(FREE_USER, {});
    const call   = prisma.userProfile.findMany.mock.calls[0][0];
    const notIn  = call.where.AND.find((c) => c.userId?.notIn);
    expect(notIn.userId.notIn).toContain('blocked-user');
  });

  it('applies gender filter when provided', async () => {
    await searchService.search(FREE_USER, { gender: 'FEMALE' });
    const call = prisma.userProfile.findMany.mock.calls[0][0];
    expect(call.where.AND).toEqual(expect.arrayContaining([{ gender: 'FEMALE' }]));
  });

  it('applies religion filter when provided', async () => {
    await searchService.search(FREE_USER, { religion: 'ISLAM' });
    const call = prisma.userProfile.findMany.mock.calls[0][0];
    expect(call.where.AND).toEqual(expect.arrayContaining([{ religion: 'ISLAM' }]));
  });

  it('converts minAge/maxAge to dateOfBirth bounds', async () => {
    await searchService.search(FREE_USER, { minAge: '22', maxAge: '30' });
    const call    = prisma.userProfile.findMany.mock.calls[0][0];
    const dobClause = call.where.AND.find((c) => c.dateOfBirth);
    expect(dobClause.dateOfBirth).toHaveProperty('lte');
    expect(dobClause.dateOfBirth).toHaveProperty('gte');
  });

  it('applies height bounds when provided', async () => {
    await searchService.search(FREE_USER, { minHeight: '5', maxHeight: '6' });
    const call = prisma.userProfile.findMany.mock.calls[0][0];
    expect(call.where.AND).toEqual(
      expect.arrayContaining([
        { heightFeet: { gte: 5 } },
        { heightFeet: { lte: 6 } },
      ])
    );
  });

  it('does NOT apply premium filters (complexion/keyword) for free users', async () => {
    await searchService.search(FREE_USER, { complexion: 'FAIR', keyword: 'engineer' });
    const call = prisma.userProfile.findMany.mock.calls[0][0];
    // Should NOT have complexion or keyword in the WHERE clause
    const hasComplexion = call.where.AND.some((c) => c.complexion);
    const hasKeyword    = call.where.AND.some((c) => c.OR);
    expect(hasComplexion).toBe(false);
    expect(hasKeyword).toBe(false);
  });

  it('DOES apply premium filters for users with an active subscription', async () => {
    prisma.subscription.findFirst.mockResolvedValue(createSubscription());
    await searchService.search(FREE_USER, { complexion: 'FAIR', keyword: 'doctor' });
    const call = prisma.userProfile.findMany.mock.calls[0][0];
    const hasComplexion = call.where.AND.some((c) => c.complexion);
    const hasKeyword    = call.where.AND.some((c) => c.OR);
    expect(hasComplexion).toBe(true);
    expect(hasKeyword).toBe(true);
  });

  it('gives SUPER_ADMIN full access to premium filters without subscription check', async () => {
    await searchService.search(ADMIN_USER, { complexion: 'DARK', keyword: 'teacher' });
    expect(prisma.subscription.findFirst).not.toHaveBeenCalled();
    const call          = prisma.userProfile.findMany.mock.calls[0][0];
    const hasComplexion = call.where.AND.some((c) => c.complexion);
    expect(hasComplexion).toBe(true);
  });

  it('sorts by createdAt desc when sortBy=newest', async () => {
    await searchService.search(FREE_USER, { sortBy: 'newest' });
    const call = prisma.userProfile.findMany.mock.calls[0][0];
    expect(call.orderBy).toEqual({ createdAt: 'desc' });
  });

  it('defaults to sorting by lastActiveAt desc', async () => {
    await searchService.search(FREE_USER, {});
    const call = prisma.userProfile.findMany.mock.calls[0][0];
    expect(call.orderBy).toEqual({ lastActiveAt: 'desc' });
  });

  it('enforces max limit of 50', async () => {
    await searchService.search(FREE_USER, { limit: '200' });
    const call = prisma.userProfile.findMany.mock.calls[0][0];
    expect(call.take).toBe(50);
  });
});

// ─── getSuggestions() ─────────────────────────────────────────────────────────
describe('getSuggestions()', () => {
  const goldSub  = createSubscription({ plan: { name: 'GOLD' } });
  const silverSub = createSubscription({ plan: { name: 'SILVER' } });

  it('throws 403 when user has no subscription', async () => {
    prisma.subscription.findFirst.mockResolvedValue(null);
    await expect(searchService.getSuggestions(TEST_USER_ID))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  it('throws 403 for Silver-plan users (below Gold)', async () => {
    prisma.subscription.findFirst.mockResolvedValue(silverSub);
    await expect(searchService.getSuggestions(TEST_USER_ID))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  it('throws 404 when user has no profile', async () => {
    prisma.subscription.findFirst.mockResolvedValue(goldSub);
    prisma.userProfile.findUnique.mockResolvedValue(null);
    await expect(searchService.getSuggestions(TEST_USER_ID))
      .rejects.toMatchObject({ statusCode: 404 });
  });

  it('returns scored matches sorted by matchScore desc for Gold users', async () => {
    prisma.subscription.findFirst.mockResolvedValue(goldSub);
    prisma.userProfile.findUnique.mockResolvedValue(
      createProfile({ gender: 'MALE', partnerPreference: { minAge: 20, maxAge: 30, preferredDistricts: ['Dhaka'] } })
    );
    prisma.block.findMany.mockResolvedValue([]);
    // Two candidates with different district match
    prisma.userProfile.findMany.mockResolvedValue([
      profileCard({ permanentDistrict: 'Dhaka',      dateOfBirth: new Date('1997-01-01') }), // district match
      profileCard({ permanentDistrict: 'Chittagong', dateOfBirth: new Date('1997-01-01') }), // no district match
    ]);

    const results = await searchService.getSuggestions(TEST_USER_ID);

    // Both returned, district-matched one should be ranked higher
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]).toHaveProperty('matchScore');
    if (results.length >= 2) {
      expect(results[0].matchScore).toBeGreaterThanOrEqual(results[1].matchScore);
    }
  });

  it('returns at most 10 suggestions', async () => {
    prisma.subscription.findFirst.mockResolvedValue(goldSub);
    prisma.userProfile.findUnique.mockResolvedValue(createProfile({ gender: 'MALE', partnerPreference: null }));
    prisma.block.findMany.mockResolvedValue([]);
    // Provide 15 candidates
    prisma.userProfile.findMany.mockResolvedValue(
      Array.from({ length: 15 }, (_, i) => profileCard({ id: `prof-${i}`, userId: `user-${i}` }))
    );

    const results = await searchService.getSuggestions(TEST_USER_ID);
    expect(results.length).toBeLessThanOrEqual(10);
  });

  it('searches for opposite gender (FEMALE for MALE user)', async () => {
    prisma.subscription.findFirst.mockResolvedValue(goldSub);
    prisma.userProfile.findUnique.mockResolvedValue(createProfile({ gender: 'MALE', partnerPreference: null }));
    prisma.block.findMany.mockResolvedValue([]);
    prisma.userProfile.findMany.mockResolvedValue([]);

    await searchService.getSuggestions(TEST_USER_ID);

    const call = prisma.userProfile.findMany.mock.calls[0][0];
    expect(call.where.AND).toEqual(expect.arrayContaining([{ gender: 'FEMALE' }]));
  });
});
