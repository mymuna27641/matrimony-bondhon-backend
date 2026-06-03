'use strict';

const { Router } = require('express');
const reportController = require('./report.controller');
const { authenticate } = require('../../middlewares/auth');
const { authorize } = require('../../middlewares/authorize');

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /reports/{reportedUserId}:
 *   post:
 *     tags: [Reports]
 *     summary: File a report against a user
 *     description: 3 or more confirmed reports auto-suspend the reported profile pending admin review.
 *     parameters:
 *       - in: path
 *         name: reportedUserId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/FileReportRequest'
 *     responses:
 *       201:
 *         description: Report filed
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Report'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 */
router.post('/:reportedUserId', reportController.fileReport);

/**
 * @swagger
 * /reports/block/{targetUserId}:
 *   post:
 *     tags: [Reports]
 *     summary: Block a user
 *     description: Removes all mutual connections and hides profiles from each other.
 *     parameters:
 *       - in: path
 *         name: targetUserId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: User blocked
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 *   delete:
 *     tags: [Reports]
 *     summary: Unblock a user
 *     parameters:
 *       - in: path
 *         name: targetUserId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: User unblocked
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.post('/block/:targetUserId', reportController.blockUser);
router.delete('/block/:targetUserId', reportController.unblockUser);

/**
 * @swagger
 * /reports/blocked:
 *   get:
 *     tags: [Reports]
 *     summary: Get own block list
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200:
 *         description: Blocked users list
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/UserSummary'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 */
router.get('/blocked', reportController.getBlockedList);

/**
 * @swagger
 * /reports:
 *   get:
 *     tags: [Reports]
 *     summary: List all filed reports (Super Admin)
 *     parameters:
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [PENDING, REVIEWED, ACTION_TAKEN, DISMISSED] }
 *       - in: query
 *         name: reason
 *         schema: { type: string, enum: [FAKE_PROFILE, HARASSMENT, INAPPROPRIATE_PHOTO, SPAM] }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200:
 *         description: Paginated report list
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Report'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/', authorize('SUPER_ADMIN'), reportController.listReports);

/**
 * @swagger
 * /reports/{reportId}/review:
 *   patch:
 *     tags: [Reports]
 *     summary: Review and action a report (Super Admin)
 *     parameters:
 *       - in: path
 *         name: reportId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ReviewReportRequest'
 *     responses:
 *       200:
 *         description: Report reviewed
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Report'
 */
router.patch('/:reportId/review', authorize('SUPER_ADMIN'), reportController.reviewReport);

module.exports = router;
