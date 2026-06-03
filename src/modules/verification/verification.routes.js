'use strict';

const { Router } = require('express');
const verificationController = require('./verification.controller');
const { authenticate } = require('../../middlewares/auth');
const { authorize } = require('../../middlewares/authorize');
const { nidDocumentUpload } = require('../../middlewares/upload');

const router = Router();

router.use(authenticate);

/**
 * @swagger
 * /verifications/nid:
 *   post:
 *     tags: [Verification]
 *     summary: Submit NID documents for verification
 *     description: Uploads NID front, NID back, and a selfie to private S3. Admin reviews manually.
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [nidFront, nidBack, selfie]
 *             properties:
 *               nidFront:
 *                 type: string
 *                 format: binary
 *                 description: NID front image (JPEG/PNG, max 5 MB)
 *               nidBack:
 *                 type: string
 *                 format: binary
 *                 description: NID back image (JPEG/PNG, max 5 MB)
 *               selfie:
 *                 type: string
 *                 format: binary
 *                 description: Selfie holding NID (JPEG/PNG, max 5 MB)
 *     responses:
 *       201:
 *         description: Submitted for review
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/NidVerification'
 *       400:
 *         description: Missing files or invalid format
 *       409:
 *         description: NID already submitted or approved
 */
router.post(
  '/nid',
  nidDocumentUpload.fields([
    { name: 'nidFront', maxCount: 1 },
    { name: 'nidBack',  maxCount: 1 },
    { name: 'selfie',   maxCount: 1 },
  ]),
  verificationController.submitNid
);

/**
 * @swagger
 * /verifications/nid/status:
 *   get:
 *     tags: [Verification]
 *     summary: Get own NID verification status
 *     responses:
 *       200:
 *         description: Current verification status
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/NidVerification'
 */
router.get('/nid/status', verificationController.getNidStatus);

/**
 * @swagger
 * /verifications/nid/queue:
 *   get:
 *     tags: [Verification]
 *     summary: Get pending NID verification queue (Super Admin)
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200:
 *         description: Paginated pending NID submissions
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/NidVerification'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/nid/queue', authorize('SUPER_ADMIN'), verificationController.getNidQueue);

/**
 * @swagger
 * /verifications/nid/{verificationId}/approve:
 *   patch:
 *     tags: [Verification]
 *     summary: Approve an NID submission (Super Admin)
 *     description: Sets nid_verified badge on the user's profile.
 *     parameters:
 *       - in: path
 *         name: verificationId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: NID approved
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 */
router.patch('/nid/:verificationId/approve', authorize('SUPER_ADMIN'), verificationController.approveNid);

/**
 * @swagger
 * /verifications/nid/{verificationId}/reject:
 *   patch:
 *     tags: [Verification]
 *     summary: Reject an NID submission with reason (Super Admin)
 *     parameters:
 *       - in: path
 *         name: verificationId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RejectNidRequest'
 *     responses:
 *       200:
 *         description: NID rejected — user notified
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.patch('/nid/:verificationId/reject', authorize('SUPER_ADMIN'), verificationController.rejectNid);

module.exports = router;
