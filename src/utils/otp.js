'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { config } = require('../config');

const generateOtp = () => {
  const digits = '0123456789';
  let otp = '';
  const bytes = crypto.randomBytes(config.otp.length);
  for (let i = 0; i < config.otp.length; i++) {
    otp += digits[bytes[i] % 10];
  }
  return otp;
};

const hashOtp = async (otp) => bcrypt.hash(otp, 10);

const verifyOtp = async (plain, hashed) => bcrypt.compare(plain, hashed);

module.exports = { generateOtp, hashOtp, verifyOtp };
