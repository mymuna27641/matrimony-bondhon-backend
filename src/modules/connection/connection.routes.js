'use strict';

const { Router } = require('express');
const connectionController = require('./connection.controller');
const { authenticate } = require('../../middlewares/auth');

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /connections/interests/{receiverId}:
 *   post:
 *     tags: [Connections]
 *     summary: Send an interest to another user
 *     description: Free users can send 3 interests/day; Premium users have unlimited interests. Cannot re-send within 30 days of a decline.
 *     parameters:
 *       - in: path
 *         name: receiverId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       201:
 *         description: Interest sent
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Interest'
 *       400:
 *         description: Daily limit reached or 30-day cooldown active
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 *       409:
 *         description: Interest already pending or connection already exists
 */
router.post('/interests/:receiverId', connectionController.sendInterest);

/**
 * @swagger
 * /connections/interests/{interestId}:
 *   patch:
 *     tags: [Connections]
 *     summary: Accept or decline a received interest
 *     description: Accepting creates a Connection, unlocking messaging between both users.
 *     parameters:
 *       - in: path
 *         name: interestId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RespondInterestRequest'
 *     responses:
 *       200:
 *         description: Interest response recorded
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Interest'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.patch('/interests/:interestId', connectionController.respondToInterest);

/**
 * @swagger
 * /connections/interests/received:
 *   get:
 *     tags: [Connections]
 *     summary: Get received interests
 *     parameters:
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [PENDING, ACCEPTED, DECLINED] }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200:
 *         description: Paginated list of received interests
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Interest'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 */
router.get('/interests/received', connectionController.getReceivedInterests);

/**
 * @swagger
 * /connections/interests/sent:
 *   get:
 *     tags: [Connections]
 *     summary: Get sent interests
 *     parameters:
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [PENDING, ACCEPTED, DECLINED] }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200:
 *         description: Paginated list of sent interests
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Interest'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 */
router.get('/interests/sent', connectionController.getSentInterests);

/**
 * @swagger
 * /connections:
 *   get:
 *     tags: [Connections]
 *     summary: Get all accepted connections
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200:
 *         description: Paginated connection list
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Connection'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 */
router.get('/', connectionController.getConnections);

/**
 * @swagger
 * /connections/{connectionId}:
 *   delete:
 *     tags: [Connections]
 *     summary: Remove an accepted connection
 *     parameters:
 *       - in: path
 *         name: connectionId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Connection removed
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.delete('/:connectionId', connectionController.removeConnection);

module.exports = router;
