'use strict';

const { z } = require('zod');

const listSchema = z.object({
  query: z.object({
    page:     z.string().optional(),
    limit:    z.string().optional(),
    role:     z.enum(['USER', 'AGENT', 'SUPER_ADMIN']).optional(),
    search:   z.string().max(100).optional(),
    isActive: z.enum(['true', 'false']).optional(),
  }),
});

const changePasswordSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Must contain uppercase')
      .regex(/[0-9]/, 'Must contain a number'),
  }),
});

const toggleStatusSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid user ID') }),
  body: z.object({
    isActive: z.boolean(),
    reason:   z.string().max(500).optional(),
  }),
});

const grantPremiumSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid user ID') }),
  body: z.object({
    planId:         z.string().uuid('Invalid plan ID'),
    durationMonths: z.number().int().min(1).max(24).optional(),
  }),
});

const updateSettingsSchema = z.object({
  body: z.object({
    showFullName:  z.boolean().optional(),
    profileHidden: z.boolean().optional(),
  }).refine(
    (d) => d.showFullName !== undefined || d.profileHidden !== undefined,
    { message: 'At least one setting field is required.' }
  ),
});

module.exports = { listSchema, changePasswordSchema, toggleStatusSchema, grantPremiumSchema, updateSettingsSchema };
