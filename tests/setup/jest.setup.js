'use strict';

// Must be set before any src/ module is imported, because config/index.js
// validates required env vars at require-time.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/bondhon_test';
process.env.JWT_ACCESS_SECRET = 'test_jwt_access_secret_minimum_32_characters_long';
process.env.JWT_REFRESH_SECRET = 'test_jwt_refresh_secret_minimum_32_characters_long';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '30d';
process.env.SMTP_HOST = 'localhost';
process.env.SMTP_PORT = '587';
process.env.SMTP_USER = 'test@test.com';
process.env.SMTP_PASS = 'testpass';
process.env.AWS_REGION = 'ap-south-1';
process.env.AWS_ACCESS_KEY_ID = 'test-access-key';
process.env.AWS_SECRET_ACCESS_KEY = 'test-secret-key';
process.env.S3_PUBLIC_BUCKET = 'bondhon-public';
process.env.S3_PRIVATE_BUCKET = 'bondhon-private-nid';
process.env.REDIS_HOST = 'localhost';
process.env.REDIS_PORT = '6379';
process.env.OTP_EXPIRY_MINUTES = '5';
process.env.OTP_MAX_ATTEMPTS = '3';
process.env.OTP_LOCKOUT_MINUTES = '10';
process.env.OTP_LENGTH = '6';
