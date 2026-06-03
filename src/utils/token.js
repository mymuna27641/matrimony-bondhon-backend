'use strict';

const jwt = require('jsonwebtoken');
const { config } = require('../config');

const signAccessToken = (userId, role) =>
  jwt.sign({ sub: userId, role }, config.jwt.accessSecret, {
    expiresIn: config.jwt.accessExpiresIn,
  });

const signRefreshToken = (userId) =>
  jwt.sign({ sub: userId }, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiresIn,
  });

const verifyRefreshToken = (token) => jwt.verify(token, config.jwt.refreshSecret);

const verifyAccessToken = (token) => jwt.verify(token, config.jwt.accessSecret);

module.exports = { signAccessToken, signRefreshToken, verifyRefreshToken, verifyAccessToken };
