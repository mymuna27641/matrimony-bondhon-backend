'use strict';

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { config } = require('../config');
const { ApiError } = require('../utils/ApiError');
const { getS3Client, toPublicUrl } = require('../utils/storage');

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB

const imageFilter = (_req, file, cb) => {
  if (!ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
    return cb(ApiError.badRequest('Only JPEG, PNG, WebP images are allowed'), false);
  }
  return cb(null, true);
};

const useS3 = !!(config.aws.accessKeyId && config.aws.secretAccessKey);

// Visit every uploaded file regardless of how it arrived (single/array/fields)
// so a post-upload normaliser can run uniformly across all three.
const eachFile = (req, fn) => {
  if (req.file) fn(req.file);
  if (Array.isArray(req.files)) {
    req.files.forEach(fn);
  } else if (req.files && typeof req.files === 'object') {
    Object.values(req.files).forEach((arr) => arr.forEach(fn));
  }
};

// Wrap a multer instance so an `after(req)` normaliser runs once the upload
// finishes. This gives the S3 and local-disk branches an identical
// .array/.single/.fields interface, and guarantees every file ends up with a
// `.location` the services can store.
const wrap = (instance, after) => {
  const run = (method, ...args) => (req, res, next) => {
    instance[method](...args)(req, res, (err) => {
      if (err) return next(err);
      after(req);
      next();
    });
  };
  return {
    array: (field, max) => run('array', field, max),
    single: (field) => run('single', field),
    fields: (spec) => run('fields', spec),
  };
};

let profilePhotoUpload;
let nidDocumentUpload;

if (useS3) {
  // ─── S3 / R2 storage (production) ───────────────────────────────────────────
  const multerS3 = require('multer-s3');
  const s3 = getS3Client();

  const makeS3Upload = (bucket, folder) =>
    multer({
      storage: multerS3({
        s3,
        bucket,
        contentType: multerS3.AUTO_CONTENT_TYPE,
        key: (_req, file, cb) => {
          const ext = path.extname(file.originalname);
          cb(null, `${folder}/${uuidv4()}${ext}`);
        },
      }),
      fileFilter: imageFilter,
      limits: { fileSize: MAX_IMAGE_SIZE },
    });

  // Public bucket → store a browser-reachable public URL (R2 endpoint is private).
  const publicAfter = (req) =>
    eachFile(req, (f) => {
      f.location = toPublicUrl(f.key);
    });

  // Private bucket → store the bare object key; reads presign it on demand.
  const privateAfter = (req) =>
    eachFile(req, (f) => {
      f.location = f.key;
    });

  profilePhotoUpload = wrap(makeS3Upload(config.aws.publicBucket, 'profiles'), publicAfter);
  nidDocumentUpload = wrap(makeS3Upload(config.aws.privateBucket, 'nid'), privateAfter);
} else {
  // ─── Local disk storage (development fallback) ──────────────────────────────
  const makeLocalUpload = (folder) => {
    const dest = path.join(process.cwd(), 'uploads', folder);
    fs.mkdirSync(dest, { recursive: true });

    const instance = multer({
      storage: multer.diskStorage({
        destination: (_req, _file, cb) => cb(null, dest),
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname);
          cb(null, `${uuidv4()}${ext}`);
        },
      }),
      fileFilter: imageFilter,
      limits: { fileSize: MAX_IMAGE_SIZE },
    });

    // Attach a `location` so services read it identically to the S3 branch.
    const after = (req) =>
      eachFile(req, (f) => {
        f.location = `${config.serverUrl}/uploads/${folder}/${f.filename}`;
      });

    return wrap(instance, after);
  };

  profilePhotoUpload = makeLocalUpload('profiles');
  nidDocumentUpload = makeLocalUpload('nid');
}

module.exports = {
  profilePhotoUpload,
  nidDocumentUpload,
  s3: useS3 ? getS3Client() : null,
};
