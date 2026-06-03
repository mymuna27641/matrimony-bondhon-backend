'use strict';

const paginate = (page = 1, limit = 20) => {
  const take = Math.min(parseInt(limit, 10) || 20, 100);
  const skip = (Math.max(parseInt(page, 10) || 1, 1) - 1) * take;
  return { skip, take };
};

const buildPaginationMeta = (total, take, skip) => ({
  total,
  page: Math.floor(skip / take) + 1,
  limit: take,
  totalPages: Math.ceil(total / take),
  hasNext: skip + take < total,
  hasPrev: skip > 0,
});

module.exports = { paginate, buildPaginationMeta };
