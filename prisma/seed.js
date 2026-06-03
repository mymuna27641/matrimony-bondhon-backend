'use strict';

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  // ── Subscription Plans ────────────────────────────────────────────────────
  const plans = [
    {
      name: 'FREE',
      durationMonths: 0,
      priceBdt: 0,
      sortOrder: 0,
      features: { dailyInterests: 3, messaging: false, aiMatches: false, whoViewedMe: false, priorityListing: false, nidAssist: false },
    },
    {
      name: 'SILVER',
      durationMonths: 1,
      priceBdt: 499,
      sortOrder: 1,
      features: { dailyInterests: 10, messaging: true, aiMatches: false, whoViewedMe: false, priorityListing: false, nidAssist: false },
    },
    {
      name: 'GOLD',
      durationMonths: 3,
      priceBdt: 1199,
      sortOrder: 2,
      features: { dailyInterests: -1, messaging: true, aiMatches: true, whoViewedMe: true, priorityListing: true, nidAssist: false },
    },
    {
      name: 'PLATINUM',
      durationMonths: 6,
      priceBdt: 1999,
      sortOrder: 3,
      features: { dailyInterests: -1, messaging: true, aiMatches: true, whoViewedMe: true, priorityListing: true, nidAssist: true },
    },
    {
      name: 'ANNUAL',
      durationMonths: 12,
      priceBdt: 2999,
      sortOrder: 4,
      features: { dailyInterests: -1, messaging: true, aiMatches: true, whoViewedMe: true, priorityListing: true, nidAssist: true },
    },
  ];

  for (const plan of plans) {
    await prisma.subscriptionPlan.upsert({
      where: { name: plan.name },
      update: plan,
      create: plan,
    });
  }
  console.log('Subscription plans seeded.');

  // ── Super Admin ───────────────────────────────────────────────────────────
  const adminEmail = 'admin@bondhonapp.com';
  const adminPassword = await bcrypt.hash('Admin@123', 12);

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      passwordHash: adminPassword,
      role: 'SUPER_ADMIN',
      isActive: true,
      isVerified: true,
    },
  });
  console.log('Super admin seeded.');

  // ── Platform Settings ─────────────────────────────────────────────────────
  const settings = [
    { key: 'global_commission_rate', value: '20', valueType: 'NUMBER', description: 'Default agent commission rate (%)' },
    { key: 'min_payout_threshold', value: '500', valueType: 'NUMBER', description: 'Minimum commission (BDT) before payout request' },
    { key: 'self_registration_enabled', value: 'true', valueType: 'BOOLEAN', description: 'Allow open self-registration' },
    { key: 'maintenance_mode', value: 'false', valueType: 'BOOLEAN', description: 'Put platform in maintenance mode' },
    { key: 'free_daily_interest_limit', value: '3', valueType: 'NUMBER', description: 'Max interests a free user can send per day' },
    { key: 'free_daily_profile_view_limit', value: '10', valueType: 'NUMBER', description: 'Max profiles a free user can view per day' },
  ];

  for (const s of settings) {
    await prisma.platformSetting.upsert({
      where: { key: s.key },
      update: {},
      create: s,
    });
  }
  console.log('Platform settings seeded.');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
