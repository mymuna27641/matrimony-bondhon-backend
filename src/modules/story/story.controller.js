'use strict';

const storyService = require('./story.service');
const { success, created, paginated } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const getPublishedStories = catchAsync(async (req, res) => {
  const { data, pagination } = await storyService.getPublished(req.query);
  return paginated(res, data, pagination);
});

const submit = catchAsync(async (req, res) => {
  const story = await storyService.submit(req.user.id, req.body, req.file);
  return created(res, story, 'Story submitted for review.');
});

const getPending = catchAsync(async (req, res) => {
  const { data, pagination } = await storyService.getPending(req.query);
  return paginated(res, data, pagination);
});

const approve = catchAsync(async (req, res) => {
  await storyService.approve(req.params.storyId, req.user.id);
  return success(res, null, 'Story approved and published.');
});

const reject = catchAsync(async (req, res) => {
  await storyService.reject(req.params.storyId, req.body.note, req.user.id);
  return success(res, null, 'Story rejected.');
});

module.exports = { getPublishedStories, submit, getPending, approve, reject };
