'use strict';

const jwt = require('jsonwebtoken');
const { signAccessToken, signRefreshToken, verifyRefreshToken } = require('../../../src/utils/token');

const ACCESS_SECRET  = process.env.JWT_ACCESS_SECRET;
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;
const USER_ID = 'test-user-uuid';

describe('signAccessToken()', () => {
  it('returns a valid JWT signed with the access secret', () => {
    const token = signAccessToken(USER_ID, 'USER');
    const payload = jwt.verify(token, ACCESS_SECRET);
    expect(payload.sub).toBe(USER_ID);
    expect(payload.role).toBe('USER');
  });

  it('includes role claim', () => {
    const token = signAccessToken(USER_ID, 'SUPER_ADMIN');
    const { role } = jwt.decode(token);
    expect(role).toBe('SUPER_ADMIN');
  });
});

describe('signRefreshToken()', () => {
  it('returns a valid JWT signed with the refresh secret', () => {
    const token = signRefreshToken(USER_ID);
    const payload = jwt.verify(token, REFRESH_SECRET);
    expect(payload.sub).toBe(USER_ID);
  });

  it('does not include role claim', () => {
    const token = signRefreshToken(USER_ID);
    const { role } = jwt.decode(token);
    expect(role).toBeUndefined();
  });
});

describe('verifyRefreshToken()', () => {
  it('returns payload for a valid refresh token', () => {
    const token = signRefreshToken(USER_ID);
    const payload = verifyRefreshToken(token);
    expect(payload.sub).toBe(USER_ID);
  });

  it('throws for a token signed with the wrong secret', () => {
    const bad = jwt.sign({ sub: USER_ID }, 'wrong-secret');
    expect(() => verifyRefreshToken(bad)).toThrow();
  });

  it('throws for an expired token', () => {
    const expired = jwt.sign({ sub: USER_ID }, REFRESH_SECRET, { expiresIn: -1 });
    expect(() => verifyRefreshToken(expired)).toThrow(/expired/i);
  });

  it('throws for a malformed token string', () => {
    expect(() => verifyRefreshToken('not.a.token')).toThrow();
  });
});
