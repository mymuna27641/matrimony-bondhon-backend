'use strict';

const messageService = require('./message.service');
const { success, created, paginated } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const getMessages = catchAsync(async (req, res) => {
  const { data, pagination } = await messageService.getMessages(req.user.id, req.params.connectionId, req.query);
  return paginated(res, data, pagination);
});

const sendMessage = catchAsync(async (req, res) => {
  const message = await messageService.send(req.user.id, req.params.connectionId, req.body.content);
  return created(res, message);
});

const markRead = catchAsync(async (req, res) => {
  await messageService.markRead(req.user.id, req.params.messageId);
  return success(res, null, 'Marked as read.');
});

module.exports = { getMessages, sendMessage, markRead };
