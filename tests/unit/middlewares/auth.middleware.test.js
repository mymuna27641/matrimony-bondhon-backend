'use strict';

jest.mock('../../../src/config/database', () => ({
  user: { findUnique: jest.fn() },
}));

const jwt = require('jsonwebtoken');
const { authenticate } = require('../../../src/middlewares/auth');
const prisma = require('../../../src/config/database');
const { createUser, TEST_USER_ID } = require('../../setup/factories');

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;
const makeToken = (payload, secret = ACCESS_SECRET, opts = {}) =>
  jwt.sign(payload, secret, { expiresIn: '1h', ...opts });

const mockRes = () => ({ status: jest.fn().mockReturnThis(), json: jest.fn() });

describe('authenticate middleware', () => {
  beforeEach(() => jest.resetAllMocks());

  it('attaches req.user and calls next() for a valid Bearer token', async () => {
    const user = createUser();
    prisma.user.findUnique.mockResolvedValue({ id: user.id, role: user.role, isActive: true });
    const token = makeToken({ sub: TEST_USER_ID, role: 'USER' });

    const req  = { headers: { authorization: `Bearer ${token}` } };
    const next = jest.fn();

    await authenticate(req, mockRes(), next);

    expect(next).toHaveBeenCalledWith(); // no error
    expect(req.user).toEqual({ id: TEST_USER_ID, role: 'USER', isActive: true });
  });

  it('calls next(401) when Authorization header is missing', async () => {
    const req  = { headers: {} };
    const next = jest.fn();

    await authenticate(req, mockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
  });

  it('calls next(401) when Authorization header is not Bearer', async () => {
    const req  = { headers: { authorization: 'Basic abc123' } };
    const next = jest.fn();

    await authenticate(req, mockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
  });

  it('calls next(401) for an expired token', async () => {
    const token = makeToken({ sub: TEST_USER_ID, role: 'USER' }, ACCESS_SECRET, { expiresIn: -1 });
    const req   = { headers: { authorization: `Bearer ${token}` } };
    const next  = jest.fn();

    await authenticate(req, mockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
  });

  it('calls next(401) when user is not found in DB', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    const token = makeToken({ sub: 'ghost-id', role: 'USER' });
    const req   = { headers: { authorization: `Bearer ${token}` } };
    const next  = jest.fn();

    await authenticate(req, mockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
  });

  it('calls next(403) for a deactivated user', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: TEST_USER_ID, role: 'USER', isActive: false });
    const token = makeToken({ sub: TEST_USER_ID, role: 'USER' });
    const req   = { headers: { authorization: `Bearer ${token}` } };
    const next  = jest.fn();

    await authenticate(req, mockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });
});

describe('authorize middleware', () => {
  const { authorize } = require('../../../src/middlewares/authorize');

  it('calls next() when user role is in the allowed list', () => {
    const req  = { user: { role: 'SUPER_ADMIN' } };
    const next = jest.fn();
    authorize('SUPER_ADMIN', 'AGENT')(req, {}, next);
    expect(next).toHaveBeenCalledWith();
  });

  it('calls next(403) when user role is not in the allowed list', () => {
    const req  = { user: { role: 'USER' } };
    const next = jest.fn();
    authorize('SUPER_ADMIN')(req, {}, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });
});
