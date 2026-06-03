'use strict';

// ─── Object storage helpers (AWS S3 / Cloudflare R2) ──────────────────────────
// R2 is S3-compatible, so the same client/commands work — the only differences
// are: region is "auto", a custom endpoint is required, and public access is
// served from a separate public domain (r2.dev or a custom domain), NOT from
// the S3 API endpoint. These helpers centralise that so the rest of the app
// never has to care which provider is behind it.

const { config } = require('../config');

let _client;

// Shared, lazily-created S3 client. Reused by uploads, deletes, and presigning
// so we never spin up duplicate clients/connection pools.
const getS3Client = () => {
  if (!_client) {
    const { S3Client } = require('@aws-sdk/client-s3');
    _client = new S3Client({
      region: config.aws.region,
      credentials: {
        accessKeyId: config.aws.accessKeyId,
        secretAccessKey: config.aws.secretAccessKey,
      },
      // R2 (and other S3-compatibles) need an explicit endpoint + path-style.
      // Also disable the SDK's default CRC32 checksums: since @aws-sdk v3.729
      // these are sent as a streaming trailer that Cloudflare R2 rejects,
      // breaking PutObject. WHEN_REQUIRED keeps them off unless a command opts in.
      ...(config.aws.endpoint && {
        endpoint: config.aws.endpoint,
        forcePathStyle: true,
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
      }),
    });
  }
  return _client;
};

const isHttpUrl = (v) => typeof v === 'string' && /^https?:\/\//i.test(v);

// Build a browser-reachable URL for a PUBLIC-bucket object key.
// On R2 the upload endpoint is private, so public files must be served from
// AWS_PUBLIC_URL (the bucket's r2.dev domain or a custom domain).
const toPublicUrl = (key) => {
  if (!key) return key;
  if (isHttpUrl(key)) return key; // already a full URL (local-dev fallback)
  const base = config.aws.publicUrl;
  if (base) return `${base.replace(/\/$/, '')}/${key}`;
  // Fallback for real AWS S3 public buckets when no explicit public URL is set.
  return `https://${config.aws.publicBucket}.s3.${config.aws.region}.amazonaws.com/${key}`;
};

// Reduce a stored value (full public URL or bare key) back to its object key,
// so we can target it for deletion regardless of how it was stored.
const extractKey = (value, bucket = config.aws.publicBucket) => {
  if (!value) return null;
  if (!isHttpUrl(value)) return value; // already a key
  try {
    const pathname = new URL(value).pathname.replace(/^\//, '');
    const prefix = `${bucket}/`; // path-style URLs include the bucket segment
    return pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname;
  } catch {
    return null;
  }
};

// Presigned, time-limited GET URL for a PRIVATE-bucket object (e.g. NID docs).
// Private objects are stored as bare keys; callers presign them on read.
const getSignedPrivateUrl = async (value, expiresIn = 900) => {
  if (!value) return null;
  if (isHttpUrl(value)) return value; // local-dev fallback already serves a URL
  if (!config.aws.accessKeyId) return value; // S3 not configured (dev)
  const { GetObjectCommand } = require('@aws-sdk/client-s3');
  const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
  const command = new GetObjectCommand({
    Bucket: config.aws.privateBucket,
    Key: extractKey(value, config.aws.privateBucket),
  });
  return getSignedUrl(getS3Client(), command, { expiresIn });
};

module.exports = {
  getS3Client,
  toPublicUrl,
  extractKey,
  getSignedPrivateUrl,
  isHttpUrl,
};
