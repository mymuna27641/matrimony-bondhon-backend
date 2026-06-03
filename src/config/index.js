'use strict';

const requiredVars = [
  'DATABASE_URL',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
];

requiredVars.forEach((v) => {
  if (!process.env[v]) {
    throw new Error(`Missing required environment variable: ${v}`);
  }
});

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT, 10) || 5000,
  apiPrefix: process.env.API_PREFIX || '/api/v1',
  serverUrl: process.env.APP_URL || `http://localhost:${parseInt(process.env.PORT, 10) || 5000}`,

  db: {
    url: process.env.DATABASE_URL,
  },

  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
  },

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  },

  email: {
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.EMAIL_FROM || 'BondhonApp <noreply@bondhonapp.com>',
  },

  aws: {
    region: process.env.AWS_REGION || 'ap-south-1',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    publicBucket: process.env.S3_PUBLIC_BUCKET || 'bondhon-public',
    privateBucket: process.env.S3_PRIVATE_BUCKET || 'bondhon-private-nid',
    endpoint: process.env.S3_ENDPOINT || undefined,
    // Public domain for the public bucket (R2 r2.dev / custom domain, or CDN).
    // Required on R2 because the S3 endpoint above is not browser-accessible.
    publicUrl: process.env.AWS_PUBLIC_URL || process.env.R2_PUBLIC_URL || undefined,
  },

  otp: {
    expiryMinutes: parseInt(process.env.OTP_EXPIRY_MINUTES, 10) || 5,
    maxAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS, 10) || 3,
    lockoutMinutes: parseInt(process.env.OTP_LOCKOUT_MINUTES, 10) || 10,
    length: parseInt(process.env.OTP_LENGTH, 10) || 6,
  },

  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000,
    max: parseInt(process.env.RATE_LIMIT_MAX, 10) || 500,
  },

  clientWebUrl: process.env.CLIENT_WEB_URL || 'http://localhost:5173',
  clientAppUrl: process.env.CLIENT_APP_URL || 'bondhonapp://',

  // Comma-separated list of browser origins allowed by CORS. Falls back to the
  // single web + app URLs when CORS_ORIGINS is not set (dev convenience).
  corsOrigins: (process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',')
    : [process.env.CLIENT_WEB_URL || 'http://localhost:5173', process.env.CLIENT_APP_URL || 'bondhonapp://']
  )
    .map((o) => o.trim())
    .filter(Boolean),

  // Swagger UI is gated: on by default in non-production, opt-in via
  // ENABLE_SWAGGER=true in production.
  enableSwagger:
    process.env.ENABLE_SWAGGER === 'true' ||
    (process.env.ENABLE_SWAGGER !== 'false' && process.env.NODE_ENV !== 'production'),

  sslcommerz: {
    storeId: process.env.SSLCOMMERZ_STORE_ID || '',
    storePassword: process.env.SSLCOMMERZ_STORE_PASSWORD || '',
    isSandbox: process.env.SSLCOMMERZ_SANDBOX !== 'false',
  },

  log: {
    level: process.env.LOG_LEVEL || 'debug',
    dir: process.env.LOG_DIR || 'logs',
  },
};

module.exports = { config };
