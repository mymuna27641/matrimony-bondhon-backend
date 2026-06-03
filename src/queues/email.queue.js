'use strict';

const { Queue } = require('bullmq');
const { bullmqConnection } = require('../config/redis');

const emailQueue = new Queue('email', {
  connection: bullmqConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});

const enqueueOtpEmail = (to, otp, purpose) =>
  emailQueue.add('send-otp', { to, otp, purpose });

const enqueueWelcomeEmail = (to, name) =>
  emailQueue.add('welcome', { to, name });

const enqueueNotificationEmail = (to, subject, body) =>
  emailQueue.add('notification', { to, subject, body });

module.exports = { emailQueue, enqueueOtpEmail, enqueueWelcomeEmail, enqueueNotificationEmail };
