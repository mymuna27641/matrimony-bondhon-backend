'use strict';

const { Router } = require('express');
const messageController = require('./message.controller');
const { authenticate } = require('../../middlewares/auth');

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /messages/connections/{connectionId}:
 *   get:
 *     tags: [Messages]
 *     summary: Get messages for a connection (Premium)
 *     parameters:
 *       - in: path
 *         name: connectionId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 50 }
 *     responses:
 *       200:
 *         description: Paginated message history
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Message'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         description: Active Premium subscription required
 *   post:
 *     tags: [Messages]
 *     summary: Send a message in a connection (Premium)
 *     parameters:
 *       - in: path
 *         name: connectionId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SendMessageRequest'
 *     responses:
 *       201:
 *         description: Message sent
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Message'
 *       403:
 *         description: Active Premium subscription required
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.get('/connections/:connectionId', messageController.getMessages);
router.post('/connections/:connectionId', messageController.sendMessage);

/**
 * @swagger
 * /messages/{messageId}/read:
 *   patch:
 *     tags: [Messages]
 *     summary: Mark a message as read
 *     parameters:
 *       - in: path
 *         name: messageId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Marked as read
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.patch('/:messageId/read', messageController.markRead);

module.exports = router;
