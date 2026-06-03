'use strict';

const prisma = require('../../config/database');

const getDivisions = () =>
  prisma.location.findMany({ where: { type: 'DIVISION' }, orderBy: { sortOrder: 'asc' } });

const getDistricts = (divisionId) =>
  prisma.location.findMany({
    where: { type: 'DISTRICT', parentId: parseInt(divisionId, 10) },
    orderBy: { nameEn: 'asc' },
  });

const getUpazilas = (districtId) =>
  prisma.location.findMany({
    where: { type: 'UPAZILA', parentId: parseInt(districtId, 10) },
    orderBy: { nameEn: 'asc' },
  });

module.exports = { getDivisions, getDistricts, getUpazilas };
