'use strict';

const adminService = require('./admin.service');
const { success, created, paginated } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const getDashboard = catchAsync(async (_req, res) => {
  const data = await adminService.getDashboard();
  return success(res, data);
});

const getSettings = catchAsync(async (_req, res) => {
  const data = await adminService.getSettings();
  return success(res, data);
});

const updateSetting = catchAsync(async (req, res) => {
  const data = await adminService.updateSetting(req.body.key, req.body.value, req.user.id);
  return success(res, data);
});

const getBanners = catchAsync(async (_req, res) => {
  const data = await adminService.getBanners();
  return success(res, data);
});

const createBanner = catchAsync(async (req, res) => {
  const data = await adminService.createBanner(req.body, req.user.id);
  return created(res, data);
});

const updateBanner = catchAsync(async (req, res) => {
  const data = await adminService.updateBanner(req.params.bannerId, req.body);
  return success(res, data);
});

const deleteBanner = catchAsync(async (req, res) => {
  await adminService.deleteBanner(req.params.bannerId);
  return success(res, null, 'Banner deleted.');
});

const getAnnouncements = catchAsync(async (_req, res) => {
  const data = await adminService.getAnnouncements();
  return success(res, data);
});

const createAnnouncement = catchAsync(async (req, res) => {
  const data = await adminService.createAnnouncement(req.body, req.user.id);
  return created(res, data);
});

const deleteAnnouncement = catchAsync(async (req, res) => {
  await adminService.deleteAnnouncement(req.params.announcementId);
  return success(res, null, 'Announcement deleted.');
});

const userGrowthReport = catchAsync(async (req, res) => {
  const data = await adminService.userGrowthReport(req.query);
  return success(res, data);
});

const revenueReport = catchAsync(async (req, res) => {
  const data = await adminService.revenueReport(req.query);
  return success(res, data);
});

const agentPerformanceReport = catchAsync(async (req, res) => {
  const data = await adminService.agentPerformanceReport(req.query);
  return success(res, data);
});

const conversionReport = catchAsync(async (req, res) => {
  const data = await adminService.conversionReport(req.query);
  return success(res, data);
});

const getAuditLogs = catchAsync(async (req, res) => {
  const { data, pagination } = await adminService.getAuditLogs(req.query);
  return paginated(res, data, pagination);
});

const listPayments = catchAsync(async (req, res) => {
  const { data, pagination, stats } = await adminService.listPayments(req.query);
  return res.json({ success: true, data, pagination, stats });
});

const getPendingApprovals = catchAsync(async (req, res) => {
  const { data, pagination } = await adminService.getPendingApprovals(req.query);
  return paginated(res, data, pagination);
});

const getPendingApprovalsCount = catchAsync(async (_req, res) => {
  const data = await adminService.getPendingApprovalsCount();
  return success(res, data);
});

const approveProfile = catchAsync(async (req, res) => {
  const data = await adminService.approveProfile(req.params.userId, req.user.id);
  return success(res, data, 'Profile approved.');
});

const rejectProfile = catchAsync(async (req, res) => {
  const data = await adminService.rejectProfile(req.params.userId, req.body.reason, req.user.id);
  return success(res, data, 'Profile rejected.');
});

module.exports = {
  getDashboard, getSettings, updateSetting,
  getBanners, createBanner, updateBanner, deleteBanner,
  getAnnouncements, createAnnouncement, deleteAnnouncement,
  userGrowthReport, revenueReport, agentPerformanceReport, conversionReport,
  getAuditLogs,
  listPayments,
  getPendingApprovals, getPendingApprovalsCount, approveProfile, rejectProfile,
};
