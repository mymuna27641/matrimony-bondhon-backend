'use strict';

const { Router } = require('express');
const paymentController = require('./payment.controller');
const { authenticate } = require('../../middlewares/auth');

const router = Router();

/**
 * @swagger
 * /payments/webhook/sslcommerz:
 *   post:
 *     tags: [Payments]
 *     summary: SSLCommerz payment webhook
 *     description: Called by SSLCommerz after payment completion. Signature verified internally. Do not call manually.
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/x-www-form-urlencoded:
 *           schema:
 *             type: object
 *             properties:
 *               tran_id:  { type: string }
 *               status:   { type: string }
 *               val_id:   { type: string }
 *     responses:
 *       200:
 *         description: Webhook processed
 */
router.post('/webhook/sslcommerz', paymentController.sslCommerzWebhook);

// Browser redirect endpoints — SSLCommerz POSTs here after payment, we redirect to frontend
router.post('/sslcommerz/success', paymentController.sslCommerzReturn);
router.post('/sslcommerz/fail',    paymentController.sslCommerzReturn);
router.post('/sslcommerz/cancel',  paymentController.sslCommerzReturn);

/**
 * @swagger
 * /payments/webhook/shurjopay:
 *   post:
 *     tags: [Payments]
 *     summary: ShurjoPay payment webhook
 *     description: Called by ShurjoPay after payment completion. Do not call manually.
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Webhook processed
 */
router.post('/webhook/shurjopay', paymentController.shurjopayWebhook);

router.use(authenticate);

/**
 * @swagger
 * /payments/history:
 *   get:
 *     tags: [Payments]
 *     summary: Get own payment history
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [PENDING, SUCCESS, FAILED, REFUNDED] }
 *     responses:
 *       200:
 *         description: Paginated payment history
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Payment'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 */
router.get('/history', paymentController.getHistory);

/**
 * @swagger
 * /payments/{paymentId}:
 *   get:
 *     tags: [Payments]
 *     summary: Get a single payment record
 *     parameters:
 *       - in: path
 *         name: paymentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Payment details
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Payment'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 */
router.get('/:paymentId', paymentController.getById);

module.exports = router;
