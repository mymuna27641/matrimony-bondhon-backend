'use strict';

const { Router } = require('express');
const agentController = require('./agent.controller');
const { authenticate } = require('../../middlewares/auth');
const { authorize } = require('../../middlewares/authorize');

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /agents/me/dashboard:
 *   get:
 *     tags: [Agents]
 *     summary: Agent dashboard overview
 *     responses:
 *       200:
 *         description: Agent stats and referral info
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/AgentDashboard'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/me/dashboard', authorize('AGENT'), agentController.getDashboard);

/**
 * @swagger
 * /agents/me/referrals:
 *   get:
 *     tags: [Agents]
 *     summary: List users referred by this agent
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *       - in: query
 *         name: plan
 *         schema: { type: string, enum: [FREE, SILVER, GOLD, PLATINUM, ANNUAL] }
 *       - in: query
 *         name: from
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: to
 *         schema: { type: string, format: date }
 *     responses:
 *       200:
 *         description: Referred users list
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       userId:           { type: string, format: uuid }
 *                       registeredAt:     { type: string, format: date-time }
 *                       currentPlan:      { type: string }
 *                       commissionEarned: { type: number }
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 */
router.get('/me/referrals', authorize('AGENT'), agentController.getReferrals);

/**
 * @swagger
 * /agents/me/commissions:
 *   get:
 *     tags: [Agents]
 *     summary: Get commission ledger entries
 *     parameters:
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [PENDING, APPROVED, PAID] }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200:
 *         description: Commission entries
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id:            { type: string, format: uuid }
 *                       amountBdt:     { type: number }
 *                       ratePercentage: { type: number }
 *                       status:        { type: string }
 *                       createdAt:     { type: string, format: date-time }
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 */
router.get('/me/commissions', authorize('AGENT'), agentController.getCommissions);

/**
 * @swagger
 * /agents/me/payout-request:
 *   post:
 *     tags: [Agents]
 *     summary: Submit a payout request
 *     description: Available when pending commission exceeds the platform's minimum payout threshold.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/PayoutRequest'
 *     responses:
 *       201:
 *         description: Payout request submitted
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/AgentPayout'
 *       400:
 *         description: Below minimum threshold or no pending commission
 */
router.post('/me/payout-request', authorize('AGENT'), agentController.requestPayout);

/**
 * @swagger
 * /agents/me/payouts:
 *   get:
 *     tags: [Agents]
 *     summary: Get payout history
 *     responses:
 *       200:
 *         description: List of payout records
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/AgentPayout'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 */
router.get('/me/payouts', authorize('AGENT'), agentController.getPayouts);

/**
 * @swagger
 * /agents/me/profile:
 *   patch:
 *     tags: [Agents]
 *     summary: Update own contact / payout details
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               phone:      { type: string }
 *               email:      { type: string, format: email }
 *               payoutInfo: { type: object }
 *     responses:
 *       200:
 *         description: Profile updated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.patch('/me/profile', authorize('AGENT'), agentController.updateProfile);

/**
 * @swagger
 * /agents:
 *   get:
 *     tags: [Agents]
 *     summary: List all agents (Super Admin)
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *       - in: query
 *         name: isActive
 *         schema: { type: boolean }
 *       - in: query
 *         name: division
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Paginated agent list
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Agent'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 *   post:
 *     tags: [Agents]
 *     summary: Create a new agent (Super Admin)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateAgentRequest'
 *     responses:
 *       201:
 *         description: Agent created
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Agent'
 */
router.post('/', authorize('SUPER_ADMIN'), agentController.createAgent);
router.get('/', authorize('SUPER_ADMIN'), agentController.listAgents);

/**
 * @swagger
 * /agents/{agentId}:
 *   get:
 *     tags: [Agents]
 *     summary: Get agent details (Super Admin)
 *     parameters:
 *       - in: path
 *         name: agentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Agent detail with commission summary
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Agent'
 *   patch:
 *     tags: [Agents]
 *     summary: Update agent info (Super Admin)
 *     parameters:
 *       - in: path
 *         name: agentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               assignedDivision: { type: string }
 *               email:            { type: string, format: email }
 *               phone:            { type: string }
 *     responses:
 *       200:
 *         description: Agent updated
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Agent'
 */
router.get('/:agentId', authorize('SUPER_ADMIN'), agentController.getAgent);
router.patch('/:agentId', authorize('SUPER_ADMIN'), agentController.updateAgent);

/**
 * @swagger
 * /agents/{agentId}/status:
 *   patch:
 *     tags: [Agents]
 *     summary: Toggle agent active status (Super Admin)
 *     parameters:
 *       - in: path
 *         name: agentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Status toggled
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Agent'
 */
router.patch('/:agentId/status', authorize('SUPER_ADMIN'), agentController.toggleAgentStatus);

/**
 * @swagger
 * /agents/{agentId}/commission-rate:
 *   patch:
 *     tags: [Agents]
 *     summary: Set agent commission rate (Super Admin)
 *     description: New rate applies to future transactions only; past commissions are unchanged.
 *     parameters:
 *       - in: path
 *         name: agentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [rate]
 *             properties:
 *               rate: { type: number, minimum: 0, maximum: 100, example: 25 }
 *     responses:
 *       200:
 *         description: Rate updated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.patch('/:agentId/commission-rate', authorize('SUPER_ADMIN'), agentController.setCommissionRate);

/**
 * @swagger
 * /agents/payouts/{payoutId}/approve:
 *   post:
 *     tags: [Agents]
 *     summary: Approve an agent payout request (Super Admin)
 *     parameters:
 *       - in: path
 *         name: payoutId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               transactionRef: { type: string }
 *               adminNote:      { type: string }
 *     responses:
 *       200:
 *         description: Payout approved
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/AgentPayout'
 */
router.post('/payouts/:payoutId/approve', authorize('SUPER_ADMIN'), agentController.approvePayout);

/**
 * @swagger
 * /agents/payouts/{payoutId}/reject:
 *   post:
 *     tags: [Agents]
 *     summary: Reject an agent payout request (Super Admin)
 *     parameters:
 *       - in: path
 *         name: payoutId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [adminNote]
 *             properties:
 *               adminNote: { type: string, example: Minimum threshold not met }
 *     responses:
 *       200:
 *         description: Payout rejected
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.post('/payouts/:payoutId/reject', authorize('SUPER_ADMIN'), agentController.rejectPayout);

module.exports = router;
