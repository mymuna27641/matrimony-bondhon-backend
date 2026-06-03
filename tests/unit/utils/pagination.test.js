'use strict';

const { paginate, buildPaginationMeta } = require('../../../src/utils/pagination');

describe('paginate()', () => {
  it('returns correct skip and take for page 1', () => {
    expect(paginate(1, 20)).toEqual({ skip: 0, take: 20 });
  });

  it('returns correct skip for page 2', () => {
    expect(paginate(2, 20)).toEqual({ skip: 20, take: 20 });
  });

  it('defaults to page=1 and limit=20 when args are undefined', () => {
    expect(paginate()).toEqual({ skip: 0, take: 20 });
  });

  it('clamps take to 100 maximum', () => {
    const { take } = paginate(1, 9999);
    expect(take).toBe(100);
  });

  it('treats invalid page strings as page 1', () => {
    expect(paginate('abc', 10)).toEqual({ skip: 0, take: 10 });
  });

  it('treats page < 1 as page 1', () => {
    expect(paginate(0, 10)).toEqual({ skip: 0, take: 10 });
  });
});

describe('buildPaginationMeta()', () => {
  it('builds meta for first page', () => {
    const meta = buildPaginationMeta(100, 20, 0);
    expect(meta).toEqual({
      total: 100,
      page: 1,
      limit: 20,
      totalPages: 5,
      hasNext: true,
      hasPrev: false,
    });
  });

  it('builds meta for last page', () => {
    const meta = buildPaginationMeta(100, 20, 80);
    expect(meta).toMatchObject({ page: 5, hasNext: false, hasPrev: true });
  });

  it('builds meta for middle page', () => {
    const meta = buildPaginationMeta(100, 20, 40);
    expect(meta).toMatchObject({ page: 3, hasNext: true, hasPrev: true });
  });

  it('handles empty results', () => {
    const meta = buildPaginationMeta(0, 20, 0);
    expect(meta).toMatchObject({ total: 0, totalPages: 0, hasNext: false, hasPrev: false });
  });

  it('handles result count smaller than page size', () => {
    const meta = buildPaginationMeta(7, 20, 0);
    expect(meta).toMatchObject({ totalPages: 1, hasNext: false });
  });
});
