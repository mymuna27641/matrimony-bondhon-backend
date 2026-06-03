'use strict';

const { z } = require('zod');

const GENDER       = ['MALE', 'FEMALE'];
const COMPLEXION   = ['FAIR', 'WHEATISH', 'DARK'];
const MARITAL      = ['NEVER_MARRIED', 'DIVORCED', 'WIDOWED'];
const RELIGION     = ['ISLAM', 'HINDUISM', 'BUDDHISM', 'CHRISTIANITY', 'OTHER'];
const EDU_LEVEL    = ['BELOW_SSC','SSC','HSC','DIPLOMA','BACHELOR','MASTERS','PHD','MADRASA','OTHER'];
const FAMILY_TYPE  = ['JOINT', 'NUCLEAR'];
const FAMILY_FIN   = ['LOWER_MIDDLE', 'MIDDLE', 'UPPER_MIDDLE', 'AFFLUENT'];
const PHOTO_VIS    = ['PUBLIC', 'MEMBERS_ONLY', 'CONNECTIONS_ONLY', 'HIDDEN'];
const PROFILE_STAT = ['ACTIVE', 'HIDDEN'];
const OPEN_OPTS    = ['YES', 'NO', 'MAYBE'];

const isoDate = z.string().refine((v) => !isNaN(Date.parse(v)), { message: 'Invalid date format' });

const coreProfileFields = {
  fullName:         z.string().min(2).max(100),
  dateOfBirth:      isoDate,
  gender:           z.enum(GENDER),
  heightFeet:       z.number().int().min(3).max(8),
  heightInches:     z.number().int().min(0).max(11),
  complexion:       z.enum(COMPLEXION),
  weightKg:         z.number().min(20).max(250),
  bloodGroup:       z.string().max(5).optional(),
  maritalStatus:    z.enum(MARITAL),
  numberOfChildren: z.number().int().min(0).max(20).default(0).optional(),
  disabilityInfo:   z.string().max(300).optional(),
  religion:         z.enum(RELIGION),
  currentCountry:   z.string().max(100).optional(),
  currentCity:      z.string().max(100).optional(),
  permanentDivision:  z.string().max(100).optional(),
  permanentDistrict:  z.string().max(100).optional(),
  permanentUpazila:   z.string().max(100).optional(),
  aboutMe:              z.string().max(500).optional(),
  partnerExpectations:  z.string().max(300).optional(),
  isManagedByGuardian:  z.boolean().optional(),
};

const createProfileSchema = z.object({
  body: z.object({
    ...coreProfileFields,
    // Make truly required fields explicit
    fullName:      coreProfileFields.fullName,
    dateOfBirth:   coreProfileFields.dateOfBirth,
    gender:        coreProfileFields.gender,
    heightFeet:    coreProfileFields.heightFeet,
    heightInches:  coreProfileFields.heightInches,
    complexion:    coreProfileFields.complexion,
    weightKg:      coreProfileFields.weightKg,
    maritalStatus: coreProfileFields.maritalStatus,
    religion:      coreProfileFields.religion,
  }),
});

const updateProfileSchema = z.object({
  body: z.object(
    Object.fromEntries(Object.entries(coreProfileFields).map(([k, v]) => [k, v.optional()]))
  ).refine(
    (data) => Object.values(data).some((v) => v !== undefined),
    { message: 'At least one field is required' }
  ),
});

const updateReligiousSchema = z.object({
  body: z.object({
    religion: z.enum(RELIGION),
    details:  z.record(z.unknown()),
  }),
});

const updateEducationSchema = z.object({
  body: z.object({
    educationLevel:    z.enum(EDU_LEVEL),
    institutionName:   z.string().max(200).optional(),
    subjectField:      z.string().max(200).optional(),
    profession:        z.string().max(200).optional(),
    monthlyIncomeRange: z.string().max(100).optional(),
  }),
});

const updateFamilySchema = z.object({
  body: z.object({
    fatherName:       z.string().min(2).max(100),
    fatherOccupation: z.string().max(100).optional(),
    motherName:       z.string().min(2).max(100),
    motherOccupation: z.string().max(100).optional(),
    brothersCount:    z.number().int().min(0).max(20).default(0).optional(),
    brothersMarried:  z.number().int().min(0).max(20).default(0).optional(),
    sistersCount:     z.number().int().min(0).max(20).default(0).optional(),
    sistersMarried:   z.number().int().min(0).max(20).default(0).optional(),
    familyType:       z.enum(FAMILY_TYPE),
    financialStatus:  z.enum(FAMILY_FIN),
  }),
});

const updatePreferencesSchema = z.object({
  body: z.object({
    minAge:                    z.number().int().min(18).max(80).optional(),
    maxAge:                    z.number().int().min(18).max(80).optional(),
    minHeightFeet:             z.number().int().min(3).max(8).optional(),
    maxHeightFeet:             z.number().int().min(3).max(8).optional(),
    preferredEducationLevels:  z.array(z.enum(EDU_LEVEL)).optional(),
    preferredDistricts:        z.array(z.string()).optional(),
    religiousPreference:       z.string().max(200).optional(),
    professionPreference:      z.string().max(200).optional(),
    openToPreviouslyMarried:   z.enum(OPEN_OPTS).optional(),
    openToWithChildren:        z.enum(OPEN_OPTS).optional(),
  }),
});

const updateGuardianSchema = z.object({
  body: z.object({
    guardianName:     z.string().min(2).max(100),
    relationship:     z.string().min(2).max(50),
    phone:            z.string().min(10).max(20),
    isPrimaryContact: z.boolean().optional(),
  }),
});

const updateVisibilitySchema = z.object({
  body: z.object({
    profileStatus: z.enum(PROFILE_STAT),
  }),
});

const updatePhotoMetaSchema = z.object({
  params: z.object({ photoId: z.string().uuid() }),
  body: z.object({
    visibility:   z.enum(PHOTO_VIS).optional(),
    isPrimary:    z.boolean().optional(),
    displayOrder: z.number().int().min(0).optional(),
  }).refine(
    (data) => Object.values(data).some((v) => v !== undefined),
    { message: 'At least one field is required' }
  ),
});

module.exports = {
  createProfileSchema,
  updateProfileSchema,
  updateReligiousSchema,
  updateEducationSchema,
  updateFamilySchema,
  updatePreferencesSchema,
  updateGuardianSchema,
  updateVisibilitySchema,
  updatePhotoMetaSchema,
};
