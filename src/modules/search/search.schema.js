'use strict';

const { z } = require('zod');

const searchSchema = z.object({
  query: z.object({
    page:          z.coerce.number().int().min(1).optional(),
    limit:         z.coerce.number().int().min(1).max(50).optional(),
    gender:        z.enum(['MALE', 'FEMALE']).optional(),
    minAge:        z.coerce.number().int().min(18).max(80).optional(),
    maxAge:        z.coerce.number().int().min(18).max(80).optional(),
    minHeight:     z.coerce.number().int().min(3).max(8).optional(),
    maxHeight:     z.coerce.number().int().min(3).max(8).optional(),
    division:      z.string().max(100).optional(),
    district:      z.string().max(100).optional(),
    maritalStatus: z.enum(['NEVER_MARRIED', 'DIVORCED', 'WIDOWED']).optional(),
    education:     z.enum(['BELOW_SSC','SSC','HSC','DIPLOMA','BACHELOR','MASTERS','PHD','MADRASA','OTHER']).optional(),
    religion:      z.enum(['ISLAM','HINDUISM','BUDDHISM','CHRISTIANITY','OTHER']).optional(),
    // Premium-only filters — validated here, enforced in service
    incomeRange:   z.string().max(50).optional(),
    complexion:    z.enum(['FAIR', 'WHEATISH', 'DARK']).optional(),
    keyword:       z.string().max(200).optional(),
    sortBy:        z.enum(['lastActive', 'newest']).optional(),
  }),
});

module.exports = { searchSchema };
