'use strict';

jest.mock('../../../src/config/database', () => require('../../setup/factories').makePrismaMock());
jest.mock('bcryptjs', () => ({ hash: jest.fn(), compare: jest.fn() }));

const userService = require('../../../src/modules/user/user.service');
const prisma      = require('../../../src/config/database');
const bcrypt      = require('bcryptjs');
const {
  TEST_USER_ID, TEST_ADMIN_ID, TEST_PLAN_ID,
  createUser, createAdmin, createPlan,
} = require('../../setup/factories');

const SUMMARY = { id: TEST_USER_ID, email: 'user@example.com', role: 'USER', isActive: true, isVerified: true, profile: null };

beforeEach(() => {
  jest.resetAllMocks();
  prisma.$transaction.mockImplementation((ops) => Promise.all(ops));
});

// ─── list ─────────────────────────────────────────────────────────────────────
describe('list()', () => {
  it('returns paginated users for SUPER_ADMIN', async () => {
    prisma.user.findMany.mockResolvedValue([createUser()]);
    prisma.user.count.mockResolvedValue(1);

    const { data, pagination } = await userService.list({ page: '1', limit: '20' });

    expect(data).toHaveLength(1);
    expect(pagination.total).toBe(1);
  });

  it('filters by role when provided', async () => {
    prisma.user.findMany.mockResolvedValue([]);
    prisma.user.count.mockResolvedValue(0);

    await userService.list({ role: 'AGENT' });

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ role: 'AGENT' }) })
    );
  });

  it('filters by isActive=true when provided as string "true"', async () => {
    prisma.user.findMany.mockResolvedValue([]);
    prisma.user.count.mockResolvedValue(0);

    await userService.list({ isActive: 'true' });

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ isActive: true }) })
    );
  });

  it('includes search across email, phone, and profile name', async () => {
    prisma.user.findMany.mockResolvedValue([]);
    prisma.user.count.mockResolvedValue(0);
    prisma.$transaction.mockResolvedValue([[], 0]);

    await userService.list({ search: 'Ahmed' });

    const call = prisma.user.findMany.mock.calls[0][0];
    // user.service builds a flat where with a top-level OR (not AND) for search
    expect(Array.isArray(call.where.OR)).toBe(true);
    expect(call.where.OR).toHaveLength(3);
  });
});

// ─── getById ──────────────────────────────────────────────────────────────────
describe('getById()', () => {
  it('returns user with subscriptions when found', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...SUMMARY, subscriptions: [] });

    const result = await userService.getById(TEST_USER_ID);

    expect(result.id).toBe(TEST_USER_ID);
  });

  it('throws 404 when user not found', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(userService.getById('non-existent')).rejects.toMatchObject({ statusCode: 404 });
  });
});

// ─── changePassword ───────────────────────────────────────────────────────────
describe('changePassword()', () => {
  it('hashes new password and revokes all refresh tokens', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    bcrypt.compare.mockResolvedValue(true);
    bcrypt.hash.mockResolvedValue('new_hash');
    prisma.user.update.mockResolvedValue({});
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    await userService.changePassword(TEST_USER_ID, { currentPassword: 'Password1', newPassword: 'NewPass1' });

    expect(bcrypt.hash).toHaveBeenCalledWith('NewPass1', 10);
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('throws 401 when current password is wrong', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    bcrypt.compare.mockResolvedValue(false);

    await expect(userService.changePassword(TEST_USER_ID, { currentPassword: 'wrong', newPassword: 'New1Pass' }))
      .rejects.toMatchObject({ statusCode: 401 });
  });

  it('throws 404 when user not found', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(userService.changePassword('ghost-id', { currentPassword: 'x', newPassword: 'y' }))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});

// ─── deactivate ───────────────────────────────────────────────────────────────
describe('deactivate()', () => {
  it('sets isActive=false and revokes all sessions', async () => {
    prisma.user.update.mockResolvedValue({});
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 2 });

    await userService.deactivate(TEST_USER_ID);

    expect(prisma.$transaction).toHaveBeenCalled();
    const [userOp] = prisma.$transaction.mock.calls[0][0];
    // The first operation is a user update — verify it was called with isActive: false
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isActive: false } })
    );
  });
});

// ─── toggleStatus ─────────────────────────────────────────────────────────────
describe('toggleStatus()', () => {
  it('activates a user and logs to audit', async () => {
    const target = createUser({ isActive: false });
    prisma.user.findUnique.mockResolvedValue(target);
    prisma.user.update.mockResolvedValue({ ...SUMMARY, isActive: true });
    prisma.auditLog.create.mockResolvedValue({});

    const result = await userService.toggleStatus(TEST_USER_ID, { isActive: true }, TEST_ADMIN_ID);

    expect(result.isActive).toBe(true);
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: 'USER_ACTIVATED' }) })
    );
  });

  it('revokes all sessions when deactivating', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser({ isActive: true }));
    prisma.user.update.mockResolvedValue({ ...SUMMARY, isActive: false });
    prisma.auditLog.create.mockResolvedValue({});
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    await userService.toggleStatus(TEST_USER_ID, { isActive: false }, TEST_ADMIN_ID);

    const ops = prisma.$transaction.mock.calls[0][0];
    // deactivation adds a third operation (revoke tokens)
    expect(ops).toHaveLength(3);
  });

  it('throws 404 when target user not found', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(userService.toggleStatus('ghost', { isActive: false }, TEST_ADMIN_ID))
      .rejects.toMatchObject({ statusCode: 404 });
  });

  it('throws 403 when trying to modify a SUPER_ADMIN', async () => {
    prisma.user.findUnique.mockResolvedValue(createAdmin());
    await expect(userService.toggleStatus(TEST_ADMIN_ID, { isActive: false }, TEST_ADMIN_ID))
      .rejects.toMatchObject({ statusCode: 403 });
  });
});

// ─── grantPremium ─────────────────────────────────────────────────────────────
describe('grantPremium()', () => {
  it('deactivates existing subscription and creates a new one', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.subscriptionPlan.findUnique.mockResolvedValue(createPlan());
    prisma.subscription.updateMany.mockResolvedValue({ count: 1 });
    const newSub = { id: 'sub-new', plan: { name: 'GOLD' }, startedAt: new Date(), expiresAt: new Date(), isActive: true };
    prisma.subscription.create.mockResolvedValue(newSub);
    prisma.userProfile.updateMany.mockResolvedValue({ count: 1 });
    prisma.auditLog.create.mockResolvedValue({});

    const result = await userService.grantPremium(TEST_USER_ID, { planId: TEST_PLAN_ID }, TEST_ADMIN_ID);

    expect(result).toMatchObject({ plan: { name: 'GOLD' } });
    expect(prisma.subscription.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: TEST_USER_ID, isActive: true } })
    );
  });

  it('uses custom durationMonths when provided', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.subscriptionPlan.findUnique.mockResolvedValue(createPlan({ durationMonths: 3 }));
    prisma.subscription.updateMany.mockResolvedValue({});
    prisma.subscription.create.mockResolvedValue({ id: 'sub-1', plan: { name: 'GOLD' }, startedAt: new Date(), expiresAt: new Date(), isActive: true });
    prisma.userProfile.updateMany.mockResolvedValue({});
    prisma.auditLog.create.mockResolvedValue({});

    await userService.grantPremium(TEST_USER_ID, { planId: TEST_PLAN_ID, durationMonths: 6 }, TEST_ADMIN_ID);

    const createCall = prisma.subscription.create.mock.calls[0][0];
    const expiresAt  = new Date(createCall.data.expiresAt);
    const startedAt  = new Date(createCall.data.startedAt);
    const diffMonths = (expiresAt.getFullYear() - startedAt.getFullYear()) * 12 +
                       (expiresAt.getMonth() - startedAt.getMonth());
    expect(diffMonths).toBe(6);
  });

  it('throws 404 when user not found', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.subscriptionPlan.findUnique.mockResolvedValue(createPlan());
    await expect(userService.grantPremium('ghost', { planId: TEST_PLAN_ID }, TEST_ADMIN_ID))
      .rejects.toMatchObject({ statusCode: 404 });
  });

  it('throws 400 for inactive plan', async () => {
    prisma.user.findUnique.mockResolvedValue(createUser());
    prisma.subscriptionPlan.findUnique.mockResolvedValue(createPlan({ isActive: false }));
    await expect(userService.grantPremium(TEST_USER_ID, { planId: TEST_PLAN_ID }, TEST_ADMIN_ID))
      .rejects.toMatchObject({ statusCode: 400 });
  });
});
