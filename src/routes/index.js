'use strict';

const { Router } = require('express');

const authRoutes = require('../modules/auth/auth.routes');
const userRoutes = require('../modules/user/user.routes');
const profileRoutes = require('../modules/profile/profile.routes');
const searchRoutes = require('../modules/search/search.routes');
const connectionRoutes = require('../modules/connection/connection.routes');
const messageRoutes = require('../modules/message/message.routes');
const shortlistRoutes = require('../modules/shortlist/shortlist.routes');
const subscriptionRoutes = require('../modules/subscription/subscription.routes');
const paymentRoutes = require('../modules/payment/payment.routes');
const agentRoutes = require('../modules/agent/agent.routes');
const notificationRoutes = require('../modules/notification/notification.routes');
const verificationRoutes = require('../modules/verification/verification.routes');
const storyRoutes = require('../modules/story/story.routes');
const reportRoutes = require('../modules/report/report.routes');
const locationRoutes = require('../modules/location/location.routes');
const adminRoutes = require('../modules/admin/admin.routes');

const router = Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/profiles', profileRoutes);
router.use('/search', searchRoutes);
router.use('/connections', connectionRoutes);
router.use('/messages', messageRoutes);
router.use('/shortlist', shortlistRoutes);
router.use('/subscriptions', subscriptionRoutes);
router.use('/payments', paymentRoutes);
router.use('/agents', agentRoutes);
router.use('/notifications', notificationRoutes);
router.use('/verifications', verificationRoutes);
router.use('/stories', storyRoutes);
router.use('/reports', reportRoutes);
router.use('/locations', locationRoutes);
router.use('/admin', adminRoutes);

module.exports = router;
