'use strict';

require('dotenv').config();

const http = require('http');
const app = require('./src/app');
const { config } = require('./src/config');
const logger = require('./src/config/logger');
const prisma = require('./src/config/database');
const { redis } = require('./src/config/redis');
const { initSocket, getIO } = require('./src/config/socket');
const emailWorker = require('./src/queues/workers/email.worker');

const PORT = config.port;

async function bootstrap() {
  await prisma.$connect();
  logger.info('PostgreSQL connected via Prisma');

  // lazyConnect is on, so the first command establishes the connection.
  await redis.ping();
  logger.info('Redis connected');

  const httpServer = http.createServer(app);
  initSocket(httpServer);

  httpServer.listen(PORT, () => {
    logger.info(`BondhonApp API running on port ${PORT} [${config.nodeEnv}]`);
  });

  // ── Graceful shutdown ───────────────────────────────────────────────────────
  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received — shutting down gracefully`);

    // Force-exit if cleanup hangs (e.g. a stuck connection) so the orchestrator
    // can replace the container instead of waiting forever.
    const forceTimer = setTimeout(() => {
      logger.error('Graceful shutdown timed out — forcing exit');
      process.exit(1);
    }, 15000);
    forceTimer.unref();

    try {
      // Stop accepting new HTTP connections, then tear down everything else.
      await new Promise((resolve) => httpServer.close(resolve));

      const io = getIO();
      if (io) await io.close();

      await emailWorker.close();
      await prisma.$disconnect();
      redis.disconnect();

      clearTimeout(forceTimer);
      logger.info('Server closed cleanly');
      process.exit(0);
    } catch (err) {
      logger.error('Error during shutdown:', err);
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  // Log and shut down gracefully rather than dying instantly mid-request.
  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled Rejection:', reason);
    shutdown('unhandledRejection');
  });

  process.on('uncaughtException', (err) => {
    logger.error('Uncaught Exception:', err);
    shutdown('uncaughtException');
  });
}

bootstrap().catch((err) => {
  logger.error('Bootstrap failed:', err);
  process.exit(1);
});
