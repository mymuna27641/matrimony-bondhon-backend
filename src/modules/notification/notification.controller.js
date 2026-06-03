'use strict';

const notificationService = require('./notification.service');
const { success, paginated } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const getNotifications = catchAsync(async (req, res) => {
  const { data, pagination } = await notificationService.getForUser(req.user.id, req.query);
  return paginated(res, data, pagination);
});

const markRead = catchAsync(async (req, res) => {
  await notificationService.markRead(req.user.id, req.params.notificationId);
  return success(res, null, 'Marked as read.');
});

const markAllRead = catchAsync(async (req, res) => {
  await notificationService.markAllRead(req.user.id);
  return success(res, null, 'All notifications marked as read.');
});

const remove = catchAsync(async (req, res) => {
  await notificationService.remove(req.user.id, req.params.notificationId);
  return success(res, null, 'Notification deleted.');
});

module.exports = { getNotifications, markRead, markAllRead, remove };
