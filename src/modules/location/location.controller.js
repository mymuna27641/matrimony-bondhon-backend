'use strict';

const locationService = require('./location.service');
const { success } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const getDivisions = catchAsync(async (_req, res) => {
  const data = await locationService.getDivisions();
  return success(res, data);
});

const getDistricts = catchAsync(async (req, res) => {
  const data = await locationService.getDistricts(req.params.divisionId);
  return success(res, data);
});

const getUpazilas = catchAsync(async (req, res) => {
  const data = await locationService.getUpazilas(req.params.districtId);
  return success(res, data);
});

module.exports = { getDivisions, getDistricts, getUpazilas };
