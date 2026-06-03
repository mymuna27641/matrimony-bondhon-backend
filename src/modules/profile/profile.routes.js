'use strict';

const { Router } = require('express');
const profileController = require('./profile.controller');
const { authenticate } = require('../../middlewares/auth');
const { profilePhotoUpload } = require('../../middlewares/upload');
const { validate } = require('../../middlewares/validate');
const {
  createProfileSchema, updateProfileSchema, updateReligiousSchema,
  updateEducationSchema, updateFamilySchema, updatePreferencesSchema,
  updateGuardianSchema, updateVisibilitySchema, updatePhotoMetaSchema,
} = require('./profile.schema');

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /profiles/me:
 *   get:
 *     tags: [Profiles]
 *     summary: Get own full profile
 *     responses:
 *       200:
 *         description: Full profile with all nested sections
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/UserProfile'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *   post:
 *     tags: [Profiles]
 *     summary: Create profile (first-time setup)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ProfileBase'
 *     responses:
 *       201:
 *         description: Profile created
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/UserProfile'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *   patch:
 *     tags: [Profiles]
 *     summary: Update core profile fields
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ProfileBase'
 *     responses:
 *       200:
 *         description: Profile updated
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/UserProfile'
 */
router.get('/me', profileController.getMyProfile);
router.post('/me', validate(createProfileSchema), profileController.createProfile);
router.patch('/me', validate(updateProfileSchema), profileController.updateProfile);

/**
 * @swagger
 * /profiles/me/religious:
 *   patch:
 *     tags: [Profiles]
 *     summary: Update religion-specific details
 *     description: Fields inside `details` vary by religion (Islam, Hinduism, Buddhism, Christianity).
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ReligiousDetailRequest'
 *     responses:
 *       200:
 *         description: Religious details updated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 */
router.patch('/me/religious', validate(updateReligiousSchema), profileController.updateReligious);

/**
 * @swagger
 * /profiles/me/education:
 *   patch:
 *     tags: [Profiles]
 *     summary: Update education & career details
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/EducationCareerRequest'
 *     responses:
 *       200:
 *         description: Education details updated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.patch('/me/education', validate(updateEducationSchema), profileController.updateEducation);

/**
 * @swagger
 * /profiles/me/family:
 *   patch:
 *     tags: [Profiles]
 *     summary: Update family background
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/FamilyBackgroundRequest'
 *     responses:
 *       200:
 *         description: Family background updated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.patch('/me/family', validate(updateFamilySchema), profileController.updateFamily);

/**
 * @swagger
 * /profiles/me/preferences:
 *   patch:
 *     tags: [Profiles]
 *     summary: Update partner preferences
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PartnerPreferenceRequest'
 *     responses:
 *       200:
 *         description: Preferences updated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.patch('/me/preferences', validate(updatePreferencesSchema), profileController.updatePreferences);

/**
 * @swagger
 * /profiles/me/guardian:
 *   patch:
 *     tags: [Profiles]
 *     summary: Update guardian / Wali information
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/GuardianInfoRequest'
 *     responses:
 *       200:
 *         description: Guardian info updated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.patch('/me/guardian', validate(updateGuardianSchema), profileController.updateGuardian);

/**
 * @swagger
 * /profiles/me/visibility:
 *   patch:
 *     tags: [Profiles]
 *     summary: Set profile visibility (Active / Hidden)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/VisibilityRequest'
 *     responses:
 *       200:
 *         description: Visibility updated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.patch('/me/visibility', validate(updateVisibilitySchema), profileController.updateVisibility);
router.patch('/me/submit', profileController.submitForReview);

/**
 * @swagger
 * /profiles/me/photos:
 *   post:
 *     tags: [Profiles]
 *     summary: Upload profile photos (max 6 total, 5 MB each)
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               photos:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *     responses:
 *       201:
 *         description: Photos uploaded
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/UserPhoto'
 *       400:
 *         description: Invalid file type or size limit exceeded
 */
router.post('/me/photos', profilePhotoUpload.array('photos', 6), profileController.uploadPhotos);

/**
 * @swagger
 * /profiles/me/photos/{photoId}:
 *   delete:
 *     tags: [Profiles]
 *     summary: Delete a profile photo
 *     parameters:
 *       - in: path
 *         name: photoId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Photo deleted
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 *   patch:
 *     tags: [Profiles]
 *     summary: Update photo visibility or set as primary
 *     parameters:
 *       - in: path
 *         name: photoId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               visibility:   { type: string, enum: [PUBLIC, MEMBERS_ONLY, CONNECTIONS_ONLY, HIDDEN] }
 *               isPrimary:    { type: boolean }
 *               displayOrder: { type: integer }
 *     responses:
 *       200:
 *         description: Photo updated
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/UserPhoto'
 */
router.delete('/me/photos/:photoId', profileController.deletePhoto);
router.patch('/me/photos/:photoId', validate(updatePhotoMetaSchema), profileController.updatePhotoMeta);

/**
 * @swagger
 * /profiles/{userId}:
 *   get:
 *     tags: [Profiles]
 *     summary: View another user's public profile
 *     description: Records a profile view. Contact info and photos are filtered based on viewer's plan and connection status.
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Public profile
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/UserProfile'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.get('/:userId', profileController.getPublicProfile);

module.exports = router;
