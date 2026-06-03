'use strict';

const shortlistService = require('./shortlist.service');
const { success, created, paginated } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const getShortlist = catchAsync(async (req, res) => {
  const { data, pagination } = await shortlistService.getShortlist(req.user.id, req.query);
  return paginated(res, data, pagination);
});

const add = catchAsync(async (req, res) => {
  const item = await shortlistService.add(req.user.id, req.params.targetUserId);
  return created(res, item, 'Added to shortlist.');
});

const remove = catchAsync(async (req, res) => {
  await shortlistService.remove(req.user.id, req.params.targetUserId);
  return success(res, null, 'Removed from shortlist.');
});

module.exports = { getShortlist, add, remove };
