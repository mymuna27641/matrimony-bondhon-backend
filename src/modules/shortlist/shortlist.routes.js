'use strict';

const { Router } = require('express');
const shortlistController = require('./shortlist.controller');
const { authenticate } = require('../../middlewares/auth');

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /shortlist:
 *   get:
 *     tags: [Shortlist]
 *     summary: Get own private shortlist
 *     description: Shortlisted profiles are private — no notification is sent to the bookmarked user.
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200:
 *         description: Paginated shortlist
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/UserProfile'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 */
router.get('/', shortlistController.getShortlist);

/**
 * @swagger
 * /shortlist/{targetUserId}:
 *   post:
 *     tags: [Shortlist]
 *     summary: Add a profile to shortlist
 *     parameters:
 *       - in: path
 *         name: targetUserId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       201:
 *         description: Added to shortlist
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 *       409:
 *         description: Already in shortlist
 *   delete:
 *     tags: [Shortlist]
 *     summary: Remove a profile from shortlist
 *     parameters:
 *       - in: path
 *         name: targetUserId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Removed from shortlist
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.post('/:targetUserId', shortlistController.add);
router.delete('/:targetUserId', shortlistController.remove);

module.exports = router;
