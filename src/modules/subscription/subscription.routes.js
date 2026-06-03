'use strict';

const { Router } = require('express');
const subscriptionController = require('./subscription.controller');
const { authenticate } = require('../../middlewares/auth');

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /subscriptions/plans:
 *   get:
 *     tags: [Subscriptions]
 *     summary: Get all available subscription plans
 *     security: []
 *     responses:
 *       200:
 *         description: List of active plans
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
 *                         $ref: '#/components/schemas/SubscriptionPlan'
 */
router.get('/plans', subscriptionController.getPlans);

/**
 * @swagger
 * /subscriptions/me:
 *   get:
 *     tags: [Subscriptions]
 *     summary: Get own active subscription
 *     responses:
 *       200:
 *         description: Active subscription or null if on Free plan
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Subscription'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 */
router.get('/me', subscriptionController.getMySubscription);

/**
 * @swagger
 * /subscriptions/checkout:
 *   post:
 *     tags: [Subscriptions]
 *     summary: Initiate payment checkout for a plan
 *     description: Returns a gateway redirect URL (SSLCommerz / ShurjoPay). Complete payment through the gateway; subscription activates via webhook.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CheckoutRequest'
 *     responses:
 *       200:
 *         description: Checkout initiated
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       type: object
 *                       properties:
 *                         paymentId:   { type: string, format: uuid }
 *                         redirectUrl: { type: string, format: uri }
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 */
router.post('/checkout', subscriptionController.initCheckout);

module.exports = router;
