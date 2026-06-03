'use strict';

const express = require('express');
const path = require('path');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const hpp = require('hpp');

const swaggerUi = require('swagger-ui-express');
const { config } = require('./config');
const logger = require('./config/logger');
const swaggerSpec = require('./config/swagger');
const { globalRateLimiter } = require('./middlewares/rateLimiter');
const errorHandler = require('./middlewares/errorHandler');
const { ApiError } = require('./utils/ApiError');
const routes = require('./routes');

const app = express();

// Behind a reverse proxy (nginx/traefik/load balancer) in production: trust the
// first proxy hop so req.ip, rate limiting and secure-cookie logic see the real
// client IP from X-Forwarded-For instead of the proxy's address.
if (config.nodeEnv === 'production') {
  app.set('trust proxy', 1);
}

// ── Security ────────────────────────────────────────────────────────────────
app.use(
  helmet({
    contentSecurityPolicy: false, // disabled so Swagger UI loads its inline scripts
  })
);
app.use(hpp());
app.use(
  cors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  })
);

// ── Parsing ──────────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use(cookieParser());

// ── Compression & Logging ────────────────────────────────────────────────────
app.use(compression());
app.use(
  morgan('combined', {
    stream: { write: (msg) => logger.http(msg.trim()) },
    skip: () => config.nodeEnv === 'test',
  })
);

// ── Global Rate Limit ────────────────────────────────────────────────────────
app.use(globalRateLimiter);

// ── Health Check ─────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Swagger API Docs (gated; off in production unless ENABLE_SWAGGER=true) ─────
if (config.enableSwagger) {
  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, {
      customSiteTitle: 'BondhonApp API Docs',
      swaggerOptions: {
        persistAuthorization: true,
        docExpansion: 'none',
        filter: true,
        tagsSorter: 'alpha',
      },
    })
  );
  app.get('/api-docs.json', (_req, res) => res.json(swaggerSpec));
  logger.info('Swagger UI enabled at /api-docs');
}

// ── Static uploads (local dev fallback when S3 is not configured) ────────────
// Override Helmet's same-origin CORP so the frontend (different port) can load images.
app.use('/uploads', (_req, res, next) => {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}, express.static(path.join(process.cwd(), 'uploads')));

// ── API Routes ───────────────────────────────────────────────────────────────
app.use(config.apiPrefix, routes);

// ── 404 ──────────────────────────────────────────────────────────────────────
app.use((_req, _res, next) => {
  next(ApiError.notFound('Route not found'));
});

// ── Global Error Handler ─────────────────────────────────────────────────────
app.use(errorHandler);

module.exports = app;
