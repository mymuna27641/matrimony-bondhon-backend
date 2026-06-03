'use strict';

const { Router } = require('express');
const adminController = require('./admin.controller');
const { authenticate } = require('../../middlewares/auth');
const { authorize } = require('../../middlewares/authorize');
const { adminRateLimiter } = require('../../middlewares/rateLimiter');

const router = Router();

router.use(adminRateLimiter, authenticate, authorize('SUPER_ADMIN'));

/**
 * @swagger
 * /admin/dashboard:
 *   get:
 *     tags: [Admin]
 *     summary: Get super-admin dashboard overview
 *     responses:
 *       200:
 *         description: Real-time platform stats
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/AdminDashboard'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 */
router.get('/dashboard', adminController.getDashboard);

/**
 * @swagger
 * /admin/settings:
 *   get:
 *     tags: [Admin]
 *     summary: Get all platform settings
 *     responses:
 *       200:
 *         description: Key-value platform settings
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
 *                         $ref: '#/components/schemas/PlatformSetting'
 *   patch:
 *     tags: [Admin]
 *     summary: Update a platform setting
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateSettingRequest'
 *     responses:
 *       200:
 *         description: Setting updated
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/PlatformSetting'
 */
router.get('/settings', adminController.getSettings);
router.patch('/settings', adminController.updateSetting);

/**
 * @swagger
 * /admin/banners:
 *   get:
 *     tags: [Admin]
 *     summary: Get all homepage banners
 *     responses:
 *       200:
 *         description: Banner list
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
 *                         $ref: '#/components/schemas/Banner'
 *   post:
 *     tags: [Admin]
 *     summary: Create a homepage banner
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BannerRequest'
 *     responses:
 *       201:
 *         description: Banner created
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Banner'
 */
router.get('/banners', adminController.getBanners);
router.post('/banners', adminController.createBanner);

/**
 * @swagger
 * /admin/banners/{bannerId}:
 *   patch:
 *     tags: [Admin]
 *     summary: Update a banner
 *     parameters:
 *       - in: path
 *         name: bannerId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BannerRequest'
 *     responses:
 *       200:
 *         description: Banner updated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 *   delete:
 *     tags: [Admin]
 *     summary: Delete a banner
 *     parameters:
 *       - in: path
 *         name: bannerId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Banner deleted
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.patch('/banners/:bannerId', adminController.updateBanner);
router.delete('/banners/:bannerId', adminController.deleteBanner);

/**
 * @swagger
 * /admin/announcements:
 *   get:
 *     tags: [Admin]
 *     summary: Get all announcements
 *     responses:
 *       200:
 *         description: Announcement list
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
 *                         $ref: '#/components/schemas/Announcement'
 *   post:
 *     tags: [Admin]
 *     summary: Create an in-app announcement
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AnnouncementRequest'
 *     responses:
 *       201:
 *         description: Announcement created
 *         content:
 *           application/json:
 *             schema:
 *               allOf:
 *                 - $ref: '#/components/schemas/SuccessResponse'
 *                 - type: object
 *                   properties:
 *                     data:
 *                       $ref: '#/components/schemas/Announcement'
 */
router.get('/announcements', adminController.getAnnouncements);
router.post('/announcements', adminController.createAnnouncement);

/**
 * @swagger
 * /admin/announcements/{announcementId}:
 *   delete:
 *     tags: [Admin]
 *     summary: Delete an announcement
 *     parameters:
 *       - in: path
 *         name: announcementId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Deleted
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 */
router.delete('/announcements/:announcementId', adminController.deleteAnnouncement);

/**
 * @swagger
 * /admin/reports/users:
 *   get:
 *     tags: [Admin]
 *     summary: User growth report
 *     parameters:
 *       - in: query
 *         name: from
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: to
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: groupBy
 *         schema: { type: string, enum: [day, week, month], default: day }
 *     responses:
 *       200:
 *         description: User growth data points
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
 *                         type: object
 *                         properties:
 *                           date:        { type: string, format: date }
 *                           newUsers:    { type: integer }
 *                           totalUsers:  { type: integer }
 */
router.get('/reports/users', adminController.userGrowthReport);

/**
 * @swagger
 * /admin/reports/revenue:
 *   get:
 *     tags: [Admin]
 *     summary: Revenue report
 *     parameters:
 *       - in: query
 *         name: from
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: to
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: groupBy
 *         schema: { type: string, enum: [day, week, month], default: month }
 *     responses:
 *       200:
 *         description: Revenue breakdown by plan and payment method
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
 *                         total:         { type: number }
 *                         byPlan:        { type: object }
 *                         byMethod:      { type: object }
 *                         timeSeries:    { type: array }
 */
router.get('/reports/revenue', adminController.revenueReport);

/**
 * @swagger
 * /admin/reports/agents:
 *   get:
 *     tags: [Admin]
 *     summary: Agent performance report
 *     parameters:
 *       - in: query
 *         name: from
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: to
 *         schema: { type: string, format: date }
 *     responses:
 *       200:
 *         description: Agent referral and conversion stats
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
 *                         type: object
 *                         properties:
 *                           agentId:          { type: string }
 *                           referralCount:    { type: integer }
 *                           paidConversions:  { type: integer }
 *                           commissionEarned: { type: number }
 */
router.get('/reports/agents', adminController.agentPerformanceReport);

/**
 * @swagger
 * /admin/reports/conversions:
 *   get:
 *     tags: [Admin]
 *     summary: Free-to-premium conversion report
 *     parameters:
 *       - in: query
 *         name: from
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: to
 *         schema: { type: string, format: date }
 *     responses:
 *       200:
 *         description: Conversion rates by plan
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
 *                         conversionRate: { type: number, example: 14.2 }
 *                         byPlan:         { type: object }
 */
router.get('/reports/conversions', adminController.conversionReport);

/**
 * @swagger
 * /admin/audit-logs:
 *   get:
 *     tags: [Admin]
 *     summary: Get admin audit logs
 *     parameters:
 *       - in: query
 *         name: entityType
 *         schema: { type: string, example: User }
 *       - in: query
 *         name: adminId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *     responses:
 *       200:
 *         description: Paginated audit log
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/AuditLog'
 *                 pagination:
 *                   $ref: '#/components/schemas/PaginationMeta'
 */
router.get('/audit-logs', adminController.getAuditLogs);

router.get('/payments', adminController.listPayments);

router.get('/approvals', adminController.getPendingApprovals);
router.get('/approvals/count', adminController.getPendingApprovalsCount);
router.patch('/approvals/:userId/approve', adminController.approveProfile);
router.patch('/approvals/:userId/reject', adminController.rejectProfile);

module.exports = router;
