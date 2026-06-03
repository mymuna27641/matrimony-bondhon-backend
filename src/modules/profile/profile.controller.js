'use strict';

const profileService = require('./profile.service');
const { success, created } = require('../../utils/ApiResponse');
const { catchAsync } = require('../../utils/catchAsync');

const getMyProfile = catchAsync(async (req, res) => {
  const profile = await profileService.getByUserId(req.user.id);
  return success(res, profile);
});

const createProfile = catchAsync(async (req, res) => {
  const profile = await profileService.create(req.user.id, req.body);
  return created(res, profile, 'Profile created.');
});

const updateProfile = catchAsync(async (req, res) => {
  const profile = await profileService.update(req.user.id, req.body);
  return success(res, profile, 'Profile updated.');
});

const updateReligious = catchAsync(async (req, res) => {
  const data = await profileService.updateReligious(req.user.id, req.body);
  return success(res, data);
});

const updateEducation = catchAsync(async (req, res) => {
  const data = await profileService.updateEducation(req.user.id, req.body);
  return success(res, data);
});

const updateFamily = catchAsync(async (req, res) => {
  const data = await profileService.updateFamily(req.user.id, req.body);
  return success(res, data);
});

const updatePreferences = catchAsync(async (req, res) => {
  const data = await profileService.updatePreferences(req.user.id, req.body);
  return success(res, data);
});

const updateGuardian = catchAsync(async (req, res) => {
  const data = await profileService.updateGuardian(req.user.id, req.body);
  return success(res, data);
});

const updateVisibility = catchAsync(async (req, res) => {
  const data = await profileService.updateVisibility(req.user.id, req.body);
  return success(res, data);
});

const uploadPhotos = catchAsync(async (req, res) => {
  const photos = await profileService.uploadPhotos(req.user.id, req.files);
  return created(res, photos, 'Photos uploaded.');
});

const deletePhoto = catchAsync(async (req, res) => {
  await profileService.deletePhoto(req.user.id, req.params.photoId);
  return success(res, null, 'Photo deleted.');
});

const updatePhotoMeta = catchAsync(async (req, res) => {
  const photo = await profileService.updatePhotoMeta(req.user.id, req.params.photoId, req.body);
  return success(res, photo);
});

const submitForReview = catchAsync(async (req, res) => {
  const data = await profileService.submitForReview(req.user.id);
  return success(res, data, 'Profile submitted for admin review.');
});

const getPublicProfile = catchAsync(async (req, res) => {
  const profile = await profileService.getPublicProfile(req.params.userId, req.user.id);
  return success(res, profile);
});

module.exports = {
  getMyProfile, createProfile, updateProfile, updateReligious, updateEducation,
  updateFamily, updatePreferences, updateGuardian, updateVisibility, submitForReview,
  uploadPhotos, deletePhoto, updatePhotoMeta, getPublicProfile,
};
