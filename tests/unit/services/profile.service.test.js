'use strict';

jest.mock('../../../src/config/database', () => require('../../setup/factories').makePrismaMock());
jest.mock('@aws-sdk/client-s3', () => ({
  S3Client:           jest.fn().mockImplementation(() => ({ send: jest.fn().mockResolvedValue({}) })),
  DeleteObjectCommand: jest.fn(),
}));

const profileService = require('../../../src/modules/profile/profile.service');
const prisma         = require('../../../src/config/database');
const {
  TEST_USER_ID, TEST_PROFILE_ID, TEST_PHOTO_ID,
  createProfile, createPhoto,
} = require('../../setup/factories');

const BASE_PROFILE_DATA = {
  fullName:      'Test User',
  dateOfBirth:   '1995-06-15',
  gender:        'MALE',
  heightFeet:    5,
  heightInches:  8,
  complexion:    'FAIR',
  weightKg:      70,
  maritalStatus: 'NEVER_MARRIED',
  religion:      'ISLAM',
};

beforeEach(() => {
  jest.resetAllMocks();
  // Support both transaction styles: array of ops AND interactive callback form.
  prisma.$transaction.mockImplementation((arg) =>
    typeof arg === 'function' ? arg(prisma) : Promise.all(arg)
  );
  // S3Client.mockImplementation is wiped by resetAllMocks. Re-apply so the lazy
  // _s3 singleton (and any new instance created during this test) has a working send().
  require('@aws-sdk/client-s3').S3Client.mockImplementation(
    () => ({ send: jest.fn().mockResolvedValue({}) })
  );
});

// ─── getByUserId ──────────────────────────────────────────────────────────────
describe('getByUserId()', () => {
  it('returns the full profile when found', async () => {
    prisma.userProfile.findUnique.mockResolvedValue(createProfile());
    const result = await profileService.getByUserId(TEST_USER_ID);
    expect(result.userId).toBe(TEST_USER_ID);
  });

  it('throws 404 when profile does not exist', async () => {
    prisma.userProfile.findUnique.mockResolvedValue(null);
    await expect(profileService.getByUserId(TEST_USER_ID))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});

// ─── create ───────────────────────────────────────────────────────────────────
describe('create()', () => {
  it('creates a profile and triggers completion sync', async () => {
    prisma.userProfile.findUnique
      .mockResolvedValueOnce(null)   // existence check
      .mockResolvedValueOnce(createProfile()); // syncCompletion re-fetch
    prisma.userProfile.create.mockResolvedValue(createProfile());
    prisma.userProfile.update.mockResolvedValue({});

    const result = await profileService.create(TEST_USER_ID, BASE_PROFILE_DATA);

    expect(result.userId).toBe(TEST_USER_ID);
    expect(prisma.userProfile.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId:      TEST_USER_ID,
          dateOfBirth: new Date('1995-06-15'),
          gender:      'MALE',
        }),
      })
    );
  });

  it('throws 409 when profile already exists', async () => {
    prisma.userProfile.findUnique.mockResolvedValue(createProfile());
    await expect(profileService.create(TEST_USER_ID, BASE_PROFILE_DATA))
      .rejects.toMatchObject({ statusCode: 409 });
  });
});

// ─── update ───────────────────────────────────────────────────────────────────
describe('update()', () => {
  it('updates only the provided fields', async () => {
    prisma.userProfile.findUnique
      .mockResolvedValueOnce({ id: TEST_PROFILE_ID }) // requireProfile
      .mockResolvedValueOnce(createProfile());          // syncCompletion re-fetch
    prisma.userProfile.update.mockResolvedValue(createProfile());

    await profileService.update(TEST_USER_ID, { aboutMe: 'New bio' });

    expect(prisma.userProfile.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ aboutMe: 'New bio' }) })
    );
  });

  it('converts dateOfBirth string to Date', async () => {
    prisma.userProfile.findUnique
      .mockResolvedValueOnce({ id: TEST_PROFILE_ID })
      .mockResolvedValueOnce(createProfile());
    prisma.userProfile.update.mockResolvedValue(createProfile());

    await profileService.update(TEST_USER_ID, { dateOfBirth: '1996-01-01' });

    const call = prisma.userProfile.update.mock.calls[0][0];
    expect(call.data.dateOfBirth).toBeInstanceOf(Date);
  });

  it('throws 404 when profile not found', async () => {
    prisma.userProfile.findUnique.mockResolvedValue(null);
    await expect(profileService.update(TEST_USER_ID, { aboutMe: 'hi' }))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});

// ─── updateReligious / updateEducation / updateFamily / updatePreferences ──────
describe('section upserts', () => {
  beforeEach(() => {
    prisma.userProfile.findUnique
      .mockResolvedValue({ id: TEST_PROFILE_ID }); // requireProfile
  });

  it('updateReligious() upserts religiousDetail', async () => {
    prisma.religiousDetail.upsert.mockResolvedValue({ religion: 'ISLAM', details: {} });
    prisma.userProfile.update.mockResolvedValue({});
    prisma.userProfile.findUnique.mockResolvedValue(createProfile()); // for syncCompletion

    const result = await profileService.updateReligious(TEST_USER_ID, { religion: 'ISLAM', details: { mazhab: 'Hanafi' } });

    expect(prisma.religiousDetail.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where:  { profileId: TEST_PROFILE_ID },
        create: expect.objectContaining({ religion: 'ISLAM' }),
      })
    );
    expect(result.religion).toBe('ISLAM');
  });

  it('updateEducation() upserts educationCareer', async () => {
    prisma.educationCareer.upsert.mockResolvedValue({ educationLevel: 'MASTERS' });
    prisma.userProfile.update.mockResolvedValue({});
    prisma.userProfile.findUnique.mockResolvedValue(createProfile());

    await profileService.updateEducation(TEST_USER_ID, { educationLevel: 'MASTERS' });

    expect(prisma.educationCareer.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { profileId: TEST_PROFILE_ID } })
    );
  });

  it('updateFamily() upserts familyBackground', async () => {
    const data = { fatherName: 'Dad', motherName: 'Mom', familyType: 'NUCLEAR', financialStatus: 'MIDDLE' };
    prisma.familyBackground.upsert.mockResolvedValue(data);
    prisma.userProfile.update.mockResolvedValue({});
    prisma.userProfile.findUnique.mockResolvedValue(createProfile());

    await profileService.updateFamily(TEST_USER_ID, data);

    expect(prisma.familyBackground.upsert).toHaveBeenCalled();
  });

  it('updateGuardian() sets isManagedByGuardian=true atomically', async () => {
    const guardianData = { guardianName: 'Father', relationship: 'Father', phone: '01711000000' };
    prisma.guardianInfo.upsert.mockResolvedValue(guardianData);
    prisma.userProfile.update.mockResolvedValue({});

    await profileService.updateGuardian(TEST_USER_ID, guardianData);

    const transactionOps = prisma.$transaction.mock.calls[0][0];
    expect(transactionOps).toHaveLength(2); // upsert + profile update
    expect(prisma.userProfile.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isManagedByGuardian: true } })
    );
  });
});

// ─── updateVisibility ─────────────────────────────────────────────────────────
describe('updateVisibility()', () => {
  it('sets profileStatus to HIDDEN', async () => {
    prisma.userProfile.findUnique.mockResolvedValue({ id: TEST_PROFILE_ID });
    prisma.userProfile.update.mockResolvedValue({ id: TEST_PROFILE_ID, profileStatus: 'HIDDEN' });

    const result = await profileService.updateVisibility(TEST_USER_ID, { profileStatus: 'HIDDEN' });

    expect(result.profileStatus).toBe('HIDDEN');
  });

  it('throws 404 when profile not found', async () => {
    prisma.userProfile.findUnique.mockResolvedValue(null);
    await expect(profileService.updateVisibility(TEST_USER_ID, { profileStatus: 'ACTIVE' }))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});

// ─── uploadPhotos ─────────────────────────────────────────────────────────────
describe('uploadPhotos()', () => {
  const mockFiles = (n) => Array.from({ length: n }, (_, i) => ({
    location: `https://s3.example.com/profiles/photo${i}.jpg`,
    key:      `profiles/photo${i}.jpg`,
  }));

  beforeEach(() => {
    prisma.userProfile.findUnique.mockResolvedValue({ id: TEST_PROFILE_ID });
  });

  it('sets first uploaded photo as primary when no primary exists', async () => {
    prisma.userPhoto.count
      .mockResolvedValueOnce(0)  // existingCount
      .mockResolvedValueOnce(0); // primaryCount
    prisma.userPhoto.create.mockResolvedValue(createPhoto());
    prisma.userProfile.update.mockResolvedValue({});
    prisma.userProfile.findUnique.mockResolvedValue(createProfile());

    await profileService.uploadPhotos(TEST_USER_ID, mockFiles(1));

    expect(prisma.userPhoto.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ isPrimary: true }) })
    );
  });

  it('throws 400 when upload would exceed 6 photo limit', async () => {
    prisma.userPhoto.count
      .mockResolvedValueOnce(5)  // existingCount
      .mockResolvedValueOnce(1); // primaryCount

    await expect(profileService.uploadPhotos(TEST_USER_ID, mockFiles(2)))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('throws 400 when no files provided', async () => {
    await expect(profileService.uploadPhotos(TEST_USER_ID, []))
      .rejects.toMatchObject({ statusCode: 400 });
  });
});

// ─── deletePhoto ──────────────────────────────────────────────────────────────
describe('deletePhoto()', () => {
  it('deletes photo and promotes next photo when deleted was primary', async () => {
    const primary  = createPhoto({ isPrimary: true });
    const next     = createPhoto({ id: 'next-id', isPrimary: false });
    prisma.userProfile.findUnique.mockResolvedValue({ id: TEST_PROFILE_ID });
    prisma.userPhoto.findFirst
      .mockResolvedValueOnce(primary) // ownership check
      .mockResolvedValueOnce(next);   // next photo
    prisma.userPhoto.delete.mockResolvedValue({});
    prisma.userPhoto.update.mockResolvedValue({});
    prisma.userProfile.update.mockResolvedValue({});
    prisma.userProfile.findUnique.mockResolvedValue(createProfile());

    await profileService.deletePhoto(TEST_USER_ID, TEST_PHOTO_ID);

    expect(prisma.userPhoto.delete).toHaveBeenCalledWith({ where: { id: TEST_PHOTO_ID } });
    expect(prisma.userPhoto.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isPrimary: true } })
    );
  });

  it('throws 404 when photo not found or belongs to another user', async () => {
    prisma.userProfile.findUnique.mockResolvedValue({ id: TEST_PROFILE_ID });
    prisma.userPhoto.findFirst.mockResolvedValue(null);

    await expect(profileService.deletePhoto(TEST_USER_ID, 'wrong-photo-id'))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});

// ─── updatePhotoMeta ──────────────────────────────────────────────────────────
describe('updatePhotoMeta()', () => {
  it('clears other primary photos before promoting new primary', async () => {
    const photo = createPhoto({ isPrimary: false });
    prisma.userProfile.findUnique.mockResolvedValue({ id: TEST_PROFILE_ID });
    prisma.userPhoto.findFirst.mockResolvedValue(photo);
    prisma.userPhoto.updateMany.mockResolvedValue({ count: 1 });
    prisma.userPhoto.update.mockResolvedValue({ ...photo, isPrimary: true });

    await profileService.updatePhotoMeta(TEST_USER_ID, TEST_PHOTO_ID, { isPrimary: true });

    expect(prisma.userPhoto.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isPrimary: false } })
    );
    expect(prisma.userPhoto.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ isPrimary: true }) })
    );
  });

  it('throws 404 when photo not owned by user', async () => {
    prisma.userProfile.findUnique.mockResolvedValue({ id: TEST_PROFILE_ID });
    prisma.userPhoto.findFirst.mockResolvedValue(null);

    await expect(profileService.updatePhotoMeta(TEST_USER_ID, 'bad-id', { visibility: 'HIDDEN' }))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});

// ─── getPublicProfile ─────────────────────────────────────────────────────────
describe('getPublicProfile()', () => {
  const VIEWER_ID = 'viewer-uuid';

  it('returns own full profile without public-view processing', async () => {
    prisma.userProfile.findUnique.mockResolvedValue(createProfile());
    const result = await profileService.getPublicProfile(TEST_USER_ID, TEST_USER_ID);
    expect(result.userId).toBe(TEST_USER_ID);
  });

  it('throws 404 when target profile is not ACTIVE', async () => {
    prisma.userProfile.findFirst.mockResolvedValue(null);
    await expect(profileService.getPublicProfile(TEST_USER_ID, VIEWER_ID))
      .rejects.toMatchObject({ statusCode: 404 });
  });

  it('throws 404 when viewer has blocked target (or vice versa)', async () => {
    prisma.userProfile.findFirst.mockResolvedValue({ id: TEST_PROFILE_ID });
    prisma.block.findFirst.mockResolvedValue({ id: 'blk-1' }); // block exists

    await expect(profileService.getPublicProfile(TEST_USER_ID, VIEWER_ID))
      .rejects.toMatchObject({ statusCode: 404 });
  });

  it('returns profile with guardian null when viewer is not connected', async () => {
    prisma.userProfile.findFirst.mockResolvedValue({ id: TEST_PROFILE_ID });
    prisma.block.findFirst.mockResolvedValue(null);
    prisma.connection.findFirst.mockResolvedValue(null); // not connected
    prisma.userProfile.findUnique.mockResolvedValue({
      ...createProfile(),
      guardian: { guardianName: 'Father', phone: '017XXXXXXXX' },
    });
    prisma.profileView.create.mockResolvedValue({});
    prisma.userProfile.updateMany.mockResolvedValue({});

    const result = await profileService.getPublicProfile(TEST_USER_ID, VIEWER_ID);

    expect(result.guardian).toBeNull(); // stripped for non-connected viewers
  });

  it('exposes guardian info to connected viewer', async () => {
    const guardian = { guardianName: 'Father', phone: '017XXXXXXXX' };
    prisma.userProfile.findFirst.mockResolvedValue({ id: TEST_PROFILE_ID });
    prisma.block.findFirst.mockResolvedValue(null);
    prisma.connection.findFirst.mockResolvedValue({ id: 'conn-1' }); // connected
    prisma.userProfile.findUnique.mockResolvedValue({ ...createProfile(), guardian });
    prisma.profileView.create.mockResolvedValue({});
    prisma.userProfile.updateMany.mockResolvedValue({});

    const result = await profileService.getPublicProfile(TEST_USER_ID, VIEWER_ID);

    expect(result.guardian).toEqual(guardian);
    expect(result.isConnected).toBe(true);
  });
});
