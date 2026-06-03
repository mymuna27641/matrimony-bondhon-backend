'use strict';

require('dotenv').config();

const { Worker } = require('bullmq');
const nodemailer = require('nodemailer');
const { bullmqConnection } = require('../../config/redis');
const { config } = require('../../config');
const logger = require('../../config/logger');

const transporter = nodemailer.createTransport({
  host: config.email.host,
  port: config.email.port,
  secure: config.email.secure,
  auth: { user: config.email.user, pass: config.email.pass },
});

// Verify SMTP connection on startup so misconfiguration surfaces immediately
transporter.verify((err) => {
  if (err) logger.error('SMTP connection failed:', err.message);
  else logger.info('SMTP ready — email worker listening');
});

const worker = new Worker(
  'email',
  async (job) => {
    const { name, data } = job;
    logger.info(`Processing email job: ${name}`);

    if (name === 'send-otp') {
      await transporter.sendMail({
        from: config.email.from,
        to: data.to,
        subject: 'Your BondhonApp Verification Code',
        html: `
          <h2>Verification Code</h2>
          <p>Your OTP for <strong>${data.purpose}</strong> is:</p>
          <h1 style="letter-spacing:8px">${data.otp}</h1>
          <p>This code expires in 5 minutes. Do not share it with anyone.</p>
        `,
      });
    }

    if (name === 'welcome') {
      await transporter.sendMail({
        from: config.email.from,
        to: data.to,
        subject: 'Welcome to BondhonApp!',
        html: `<h2>Welcome, ${data.name}!</h2><p>Your account is now verified.</p>`,
      });
    }

    if (name === 'notification') {
      await transporter.sendMail({
        from: config.email.from,
        to: data.to,
        subject: data.subject,
        html: data.body,
      });
    }
  },
  { connection: bullmqConnection, concurrency: parseInt(process.env.QUEUE_CONCURRENCY, 10) || 5 }
);

worker.on('completed', (job) => logger.info(`Email job ${job.id} completed`));
worker.on('failed', (job, err) => logger.error(`Email job ${job.id} failed: ${err.message}`));

module.exports = worker;
