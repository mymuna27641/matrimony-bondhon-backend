'use strict';

/**
 * R2 / S3 storage smoke test.
 *
 * Verifies your object-storage credentials and config end-to-end:
 *   1. PUT a tiny object into the PUBLIC bucket
 *   2. fetch it back over the public URL (AWS_PUBLIC_URL) — proves public access
 *   3. PUT a tiny object into the PRIVATE bucket
 *   4. presign a GET and fetch it — proves presigning works
 *   5. delete both test objects (cleanup)
 *
 * Usage:  node scripts/r2-check.js     (or: npm run r2:check)
 * Reads the same .env the app uses, so it validates the real deployment config.
 */

require('dotenv').config();

const { config } = require('../src/config');
const { getS3Client, toPublicUrl, getSignedPrivateUrl } = require('../src/utils/storage');

const PASS = (m) => console.log(`\x1b[32m✓\x1b[0m ${m}`);
const FAIL = (m) => console.log(`\x1b[31m✗\x1b[0m ${m}`);
const INFO = (m) => console.log(`  ${m}`);

async function main() {
  console.log('\n── R2 / S3 storage smoke test ──\n');

  // ── Preflight: required config ───────────────────────────────────────────────
  const missing = [];
  if (!config.aws.accessKeyId) missing.push('AWS_ACCESS_KEY_ID');
  if (!config.aws.secretAccessKey) missing.push('AWS_SECRET_ACCESS_KEY');
  if (missing.length) {
    FAIL(`Missing env: ${missing.join(', ')}`);
    INFO('Without credentials the app uses local-disk storage — nothing to test.');
    process.exit(1);
  }

  INFO(`endpoint:       ${config.aws.endpoint || '(AWS default)'}`);
  INFO(`region:         ${config.aws.region}`);
  INFO(`public bucket:  ${config.aws.publicBucket}`);
  INFO(`private bucket: ${config.aws.privateBucket}`);
  INFO(`public URL:     ${config.aws.publicUrl || '(none — falling back to S3 host)'}`);
  console.log('');

  if (config.aws.endpoint && !config.aws.publicUrl) {
    FAIL('AWS_PUBLIC_URL is not set — public photos will not be browser-reachable on R2.');
    console.log('');
  }

  const { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
  const s3 = getS3Client();
  const stamp = Date.now();
  const publicKey = `_smoketest/${stamp}.txt`;
  const privateKey = `_smoketest/${stamp}.txt`;
  const body = `bondhon r2 smoke test ${new Date(stamp).toISOString()}`;

  let failures = 0;
  const cleanup = [];

  // ── 1. PUT to public bucket ──────────────────────────────────────────────────
  try {
    await s3.send(new PutObjectCommand({
      Bucket: config.aws.publicBucket,
      Key: publicKey,
      Body: body,
      ContentType: 'text/plain',
    }));
    cleanup.push([config.aws.publicBucket, publicKey]);
    PASS(`PUT public object  → ${config.aws.publicBucket}/${publicKey}`);
  } catch (err) {
    failures++;
    FAIL(`PUT public failed: ${err.name} — ${err.message}`);
    INFO('Check: bucket name, credentials, endpoint, and the checksum fix in storage.js.');
  }

  // ── 2. Fetch over the public URL ─────────────────────────────────────────────
  if (cleanup.length) {
    const url = toPublicUrl(publicKey);
    try {
      const res = await fetch(url);
      const text = await res.text();
      if (res.ok && text === body) {
        PASS(`GET public URL     → ${url}`);
      } else if (res.ok) {
        failures++;
        FAIL(`Public URL returned 200 but body mismatched: ${url}`);
      } else {
        failures++;
        FAIL(`GET public URL → HTTP ${res.status} at ${url}`);
        INFO('Likely: public access not enabled on the bucket, or AWS_PUBLIC_URL is wrong.');
      }
    } catch (err) {
      failures++;
      FAIL(`GET public URL threw: ${err.message}`);
    }
  }

  // ── 3. PUT to private bucket ─────────────────────────────────────────────────
  let privateOk = false;
  try {
    await s3.send(new PutObjectCommand({
      Bucket: config.aws.privateBucket,
      Key: privateKey,
      Body: body,
      ContentType: 'text/plain',
    }));
    cleanup.push([config.aws.privateBucket, privateKey]);
    privateOk = true;
    PASS(`PUT private object → ${config.aws.privateBucket}/${privateKey}`);
  } catch (err) {
    failures++;
    FAIL(`PUT private failed: ${err.name} — ${err.message}`);
  }

  // ── 4. Presign + fetch the private object ────────────────────────────────────
  if (privateOk) {
    try {
      const signed = await getSignedPrivateUrl(privateKey, 120);
      const res = await fetch(signed);
      const text = await res.text();
      if (res.ok && text === body) {
        PASS('GET presigned URL  → private object retrieved');
      } else {
        failures++;
        FAIL(`Presigned GET → HTTP ${res.status}`);
      }
    } catch (err) {
      failures++;
      FAIL(`Presigned GET threw: ${err.message}`);
    }
  }

  // ── 5. Cleanup ───────────────────────────────────────────────────────────────
  for (const [Bucket, Key] of cleanup) {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket, Key }));
    } catch (err) {
      INFO(`(cleanup) could not delete ${Bucket}/${Key}: ${err.message}`);
    }
  }
  if (cleanup.length) PASS(`Cleanup            → removed ${cleanup.length} test object(s)`);

  console.log('');
  if (failures === 0) {
    PASS('All checks passed — storage is ready. 🎉\n');
    process.exit(0);
  } else {
    FAIL(`${failures} check(s) failed — see messages above.\n`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\nUnexpected error:', err);
  process.exit(1);
});
