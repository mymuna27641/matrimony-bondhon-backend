'use strict';

const { ApiError } = require('../utils/ApiError');

const authorize = (...roles) =>
  (req, _res, next) => {
    if (!roles.includes(req.user?.role)) {
      return next(ApiError.forbidden('Insufficient permissions'));
    }
    return next();
  };

module.exports = { authorize };
