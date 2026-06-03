'use strict';

const jwt = require('jsonwebtoken');
const { config } = require('../config');
const prisma = require('../config/database');
const { ApiError } = require('../utils/ApiError');

const authenticate = async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return next(ApiError.unauthorized('Access token required'));
  }

  const token = authHeader.split(' ')[1];
  let payload;

  try {
    payload = jwt.verify(token, config.jwt.accessSecret);
  } catch {
    return next(ApiError.unauthorized('Invalid or expired access token'));
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, role: true, isActive: true },
  });

  if (!user) return next(ApiError.unauthorized('User not found'));
  if (!user.isActive) return next(ApiError.forbidden('Account is deactivated'));

  req.user = user;
  return next();
};

module.exports = { authenticate };
