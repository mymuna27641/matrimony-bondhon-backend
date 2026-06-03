'use strict';

const Redis = require('ioredis');
const { config } = require('./index');
const logger = require('./logger');

// General-purpose Redis client (used by auth service, session storage, etc.)
const redis = new Redis({
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password || undefined,
  lazyConnect: true,
  retryStrategy: (times) => Math.min(times * 100, 3000),
});

redis.on('connect', () => logger.info('Redis connected'));
redis.on('error', (err) => logger.error('Redis error:', err));
redis.on('reconnecting', () => logger.warn('Redis reconnecting'));

// BullMQ connection options — must NOT use a shared ioredis instance.
// BullMQ creates its own internal connections from this config object,
// and requires maxRetriesPerRequest: null for blocking commands.
const bullmqConnection = {
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password || undefined,
  maxRetriesPerRequest: null,
};

module.exports = { redis, bullmqConnection };
