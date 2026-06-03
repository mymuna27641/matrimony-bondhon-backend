'use strict';

const jwt = require('jsonwebtoken');

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;

// ─── Fixed IDs ────────────────────────────────────────────────────────────────
const TEST_USER_ID    = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const TEST_ADMIN_ID   = 'b2c3d4e5-f6a7-8901-bcde-f12345678901';
const TEST_PROFILE_ID = 'c3d4e5f6-a7b8-9012-cdef-123456789012';
const TEST_PHOTO_ID   = 'd4e5f6a7-b8c9-0123-defa-234567890123';
const TEST_PLAN_ID    = 'e5f6a7b8-c9d0-1234-efab-345678901234';
const TEST_OTP_ID     = 'f6a7b8c9-d0e1-2345-fabc-456789012345';

// ─── Model factories ──────────────────────────────────────────────────────────

const createUser = (overrides = {}) => ({
  id: TEST_USER_ID,
  email: 'user@example.com',
  phone: null,
  // bcrypt hash of 'Password1' — pre-computed so tests don't need real bcrypt
  passwordHash: '$2a$10$XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
  role: 'USER',
  isActive: true,
  isVerified: true,
  referredByAgentId: null,
  createdAt: new Date('2024-01-01T00:00:00Z'),
  updatedAt: new Date('2024-01-01T00:00:00Z'),
  ...overrides,
});

const createAdmin = (overrides = {}) =>
  createUser({ id: TEST_ADMIN_ID, email: 'admin@example.com', role: 'SUPER_ADMIN', ...overrides });

const createProfile = (overrides = {}) => ({
  id: TEST_PROFILE_ID,
  userId: TEST_USER_ID,
  fullName: 'Test User',
  dateOfBirth: new Date('1995-06-15'),
  gender: 'MALE',
  heightFeet: 5,
  heightInches: 8,
  complexion: 'FAIR',
  weightKg: 70,
  bloodGroup: 'B+',
  maritalStatus: 'NEVER_MARRIED',
  numberOfChildren: 0,
  disabilityInfo: null,
  religion: 'ISLAM',
  currentCountry: 'Bangladesh',
  currentCity: 'Dhaka',
  permanentDivision: 'Dhaka',
  permanentDistrict: 'Dhaka',
  permanentUpazila: 'Dhanmondi',
  aboutMe: 'A test profile.',
  partnerExpectations: 'Caring and kind.',
  profileStatus: 'ACTIVE',
  isManagedByGuardian: false,
  profileCompletionPct: 60,
  lastActiveAt: new Date(),
  phoneVerified: false,
  nidVerified: false,
  premiumBadge: false,
  successBadge: false,
  showFullName: true,
  createdAt: new Date('2024-01-01T00:00:00Z'),
  updatedAt: new Date('2024-01-01T00:00:00Z'),
  religiousDetails: null,
  educationCareer: null,
  familyBackground: null,
  familyMembers: [],
  partnerPreference: null,
  photos: [],
  guardian: null,
  ...overrides,
});

const createOtp = (overrides = {}) => ({
  id: TEST_OTP_ID,
  userId: TEST_USER_ID,
  email: 'user@example.com',
  phone: null,
  otpHash: '$2a$10$otpHashPlaceholder',
  purpose: 'REGISTRATION',
  attempts: 0,
  isUsed: false,
  expiresAt: new Date(Date.now() + 5 * 60 * 1000), // 5 min from now
  createdAt: new Date(),
  ...overrides,
});

const createRefreshToken = (overrides = {}) => ({
  id: 'rt-0000-0000-0000-000000000001',
  userId: TEST_USER_ID,
  tokenHash: 'sha256hashoftokenvalue',
  deviceInfo: null,
  isRevoked: false,
  expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
  createdAt: new Date(),
  ...overrides,
});

const createPlan = (overrides = {}) => ({
  id: TEST_PLAN_ID,
  name: 'GOLD',
  durationMonths: 3,
  priceBdt: 500,
  features: { dailyInterests: 10, messaging: true, aiMatches: true },
  isActive: true,
  sortOrder: 3,
  ...overrides,
});

const createSubscription = (overrides = {}) => ({
  id: 'sub-0000-0000-0000-000000000001',
  userId: TEST_USER_ID,
  planId: TEST_PLAN_ID,
  startedAt: new Date(),
  expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  isActive: true,
  paymentId: null,
  grantedBy: null,
  plan: createPlan(),
  ...overrides,
});

const createPhoto = (overrides = {}) => ({
  id: TEST_PHOTO_ID,
  profileId: TEST_PROFILE_ID,
  photoUrl: 'https://bondhon-public.s3.ap-south-1.amazonaws.com/profiles/test-photo.jpg',
  isPrimary: true,
  visibility: 'PUBLIC',
  displayOrder: 0,
  createdAt: new Date(),
  ...overrides,
});

// ─── JWT helpers ──────────────────────────────────────────────────────────────

const makeAccessToken = (userId = TEST_USER_ID, role = 'USER') =>
  jwt.sign({ sub: userId, role }, ACCESS_SECRET, { expiresIn: '1h' });

const makeAdminToken = () => makeAccessToken(TEST_ADMIN_ID, 'SUPER_ADMIN');

const makeRefreshToken = (userId = TEST_USER_ID) =>
  jwt.sign({ sub: userId }, REFRESH_SECRET, { expiresIn: '30d' });

// ─── Prisma mock factory ──────────────────────────────────────────────────────
// Returns a fresh deep-mock of the PrismaClient shape. Call this inside
// jest.mock() factory or in beforeEach after jest.resetAllMocks().

const makePrismaMock = () => {
  const model = () => ({
    findUnique:  jest.fn(),
    findFirst:   jest.fn(),
    findMany:    jest.fn(),
    create:      jest.fn(),
    update:      jest.fn(),
    updateMany:  jest.fn(),
    delete:      jest.fn(),
    count:       jest.fn(),
    upsert:      jest.fn(),
  });

  return {
    user:             model(),
    otp:              model(),
    refreshToken:     model(),
    agent:            model(),
    subscription:     model(),
    subscriptionPlan: model(),
    userProfile:      model(),
    userPhoto:        model(),
    religiousDetail:  model(),
    educationCareer:  model(),
    familyBackground: model(),
    partnerPreference:model(),
    guardianInfo:     model(),
    block:            model(),
    connection:       model(),
    profileView:      model(),
    auditLog:         model(),
    // Default: resolves each operation in the array
    $transaction: jest.fn((ops) => Promise.all(ops)),
  };
};

module.exports = {
  TEST_USER_ID,
  TEST_ADMIN_ID,
  TEST_PROFILE_ID,
  TEST_PHOTO_ID,
  TEST_PLAN_ID,
  TEST_OTP_ID,
  createUser,
  createAdmin,
  createProfile,
  createOtp,
  createRefreshToken,
  createPlan,
  createSubscription,
  createPhoto,
  makeAccessToken,
  makeAdminToken,
  makeRefreshToken,
  makePrismaMock,
};
