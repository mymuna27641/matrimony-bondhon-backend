'use strict';

const { Queue } = require('bullmq');
const { bullmqConnection } = require('../config/redis');

const notificationQueue = new Queue('notification', {
  connection: bullmqConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 3000 },
    removeOnComplete: 200,
    removeOnFail: 500,
  },
});

const enqueuePushNotification = (userId, title, body, data = {}) =>
  notificationQueue.add('push', { userId, title, body, data });

module.exports = { notificationQueue, enqueuePushNotification };
