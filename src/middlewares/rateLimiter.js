'use strict';

const rateLimit = require('express-rate-limit');
const { config } = require('../config');

const ADMIN_PATH_PREFIX = `${config.apiPrefix}/admin`;
const LOCALHOST = new Set(['::1', '127.0.0.1', '::ffff:127.0.0.1']);

const globalRateLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    // Skip admin routes (handled by adminRateLimiter) and localhost in dev.
    if (req.path.startsWith(ADMIN_PATH_PREFIX)) return true;
    if (config.nodeEnv === 'development' && LOCALHOST.has(req.ip)) return true;
    return false;
  },
  message: { success: false, message: 'Too many requests, please try again later.' },
});

const adminRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please try again later.' },
});

const otpRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many OTP requests. Try again in 10 minutes.' },
});

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many auth attempts. Try again later.' },
});

module.exports = { globalRateLimiter, otpRateLimiter, authRateLimiter, adminRateLimiter };
