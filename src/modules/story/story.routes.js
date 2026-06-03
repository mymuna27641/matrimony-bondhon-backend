'use strict';

const { Router } = require('express');
const storyController = require('./story.controller');
const { authenticate } = require('../../middlewares/auth');
const { authorize } = require('../../middlewares/authorize');
const { profilePhotoUpload } = require('../../middlewares/upload');

const router = Router();

/**
 * @swagger
 * /stories:
 *   get:
 *     tags: [Stories]
 *     summary: Get published success stories (public)
 *     security: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 10 }
 *     responses:
 *       200:
 *         description: Published success stories
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/SuccessStory'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 */
router.get('/', storyController.getPublishedStories);

router.use(authenticate);

/**
 * @swagger
 * /stories:
 *   post:
 *     tags: [Stories]
 *     summary: Submit a success story
 *     description: User submits a marriage story. Requires account to be in PROPOSAL_FIXED status. Admin review required before publishing.
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [storyText]
 *             properties:
 *               storyText:
 *                 type: string
 *                 maxLength: 5000
 *               user2Id:
 *                 type: string
 *                 format: uuid
 *                 description: Optional — the other person's user ID
 *               photo:
 *                 type: string
 *                 format: binary
 *                 description: Optional wedding photo
 *     responses:
 *       201:
 *         description: Story submitted for admin review
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/SuccessStory'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 */
router.post('/', profilePhotoUpload.single('photo'), storyController.submit);

/**
 * @swagger
 * /stories/pending:
 *   get:
 *     tags: [Stories]
 *     summary: Get pending stories for review (Super Admin)
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200:
 *         description: Pending stories
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/SuccessStory'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/pending', authorize('SUPER_ADMIN'), storyController.getPending);

/**
 * @swagger
 * /stories/{storyId}/approve:
 *   patch:
 *     tags: [Stories]
 *     summary: Approve and publish a story (Super Admin)
 *     parameters:
 *       - in: path
 *         name: storyId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Story published
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.patch('/:storyId/approve', authorize('SUPER_ADMIN'), storyController.approve);

/**
 * @swagger
 * /stories/{storyId}/reject:
 *   patch:
 *     tags: [Stories]
 *     summary: Reject a story with a note (Super Admin)
 *     parameters:
 *       - in: path
 *         name: storyId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [note]
 *             properties:
 *               note: { type: string }
 *     responses:
 *       200:
 *         description: Story rejected
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.patch('/:storyId/reject', authorize('SUPER_ADMIN'), storyController.reject);

module.exports = router;
