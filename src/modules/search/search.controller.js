'use strict';

const searchService = require('./search.service');
const { paginated, success } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const search = catchAsync(async (req, res) => {
  const { data, pagination } = await searchService.search(req.user, req.query);
  return paginated(res, data, pagination);
});

const getSuggestions = catchAsync(async (req, res) => {
  const matches = await searchService.getSuggestions(req.user.id);
  return success(res, matches);
});

module.exports = { search, getSuggestions };
