import { seedSystemRoles } from '../src/common/system-roles';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

const { buildCanonicalSnapshotFromRow } = require('../scripts/strategy-snapshot.cjs');

function envValue(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim().length > 0 ? value.trim() : undefined;
}

function generatedPassword(): string {
  return crypto.randomBytes(18).toString('base64url');
}

function loadDemoStrategy(file: string): any {
  const fullPath = path.join(__dirname, 'demo-strategies', file);
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

function demoStrategyData(strategy: any) {
  const info = strategy.info;
  return {
    name: info.name,
    description: info.description,
    family: info.family,
    category: 'OPTIONS',
    version: info.version,
    owner: info.owner,
    riskProfile: info.riskProfile,
    objective: info.objective,
    notes: info.notes,
    status: 'READY',
    creationMode: 'MANUAL',
    tags: strategy.tags,
    marketSelection: strategy.market,
    eligibility: strategy.eligibility,
    entryRules: strategy.entryRules,
    strikeConfig: strategy.strike,
    hedgeConfig: strategy.hedge,
    positionSizing: strategy.position,
    adjustments: strategy.adjustments,
    stopLossConfig: strategy.stopLoss,
    riskPolicy: strategy.riskPolicy,
    adjustmentPlan: strategy.adjustmentPlan,
    exitConfig: strategy.exit,
    portfolioRules: strategy.portfolio,
    journalConfig: strategy.journal,
    legRelationship: strategy.legRelationship,
    widthConfig: strategy.widthConfig,
    packageVersion: 1,
  };
}

function demoLegs(strategy: any) {
  return strategy.legs.map((leg: any) => ({
    id: leg.id,
    legNumber: leg.legNumber,
    action: leg.action,
    side: leg.side,
    strikeMethod: leg.strikeMethod,
    strikeDistance: leg.strikeDistance ?? 0,
    expiry: leg.expiry ?? 'WEEKLY',
    quantity: leg.quantity ?? 1,
    lotRatio: leg.lotRatio ?? 1,
    hedgeEnabled: leg.hedgeEnabled ?? false,
    adjustmentAllowed: leg.adjustmentAllowed ?? true,
    independentStop: leg.independentStop ?? false,
    independentExit: leg.independentExit ?? false,
    enabled: leg.enabled ?? true,
    delta: leg.delta ?? null,
    premium: leg.premium ?? null,
    probability: leg.probability ?? null,
    expectedMove: leg.expectedMove ?? null,
    aiEnabled: leg.aiEnabled ?? null,
    fixedPrice: leg.fixedPrice ?? null,
    targetCredit: leg.targetCredit ?? null,
    exitType: leg.exitType ?? null,
    exitValue: leg.exitValue ?? null,
    exitPercentage: leg.exitPercentage ?? null,
    timeExit: leg.timeExit ?? null,
    stopType: leg.stopType ?? null,
    stopValue: leg.stopValue ?? null,
    emergencyStop: leg.emergencyStop ?? null,
    trailingStop: leg.trailingStop ?? null,
  }));
}

async function main() {
  console.log('Seeding Kuber Alpha database...');
  const prisma = new PrismaClient();

  // Idempotent system roles (PermissionsGuard requires a Role row for users/roles permissions).
  const seededRoles = await seedSystemRoles(prisma);
  console.log(`Seeded ${seededRoles} system roles`);

  const isProduction = process.env.NODE_ENV === 'production';
  const adminEmail = envValue('SEED_ADMIN_EMAIL') || 'algoiq@kuberalpha.com';
  const adminUsername = envValue('SEED_ADMIN_USERNAME') || 'ALGOIQ';
  const adminName = envValue('SEED_ADMIN_NAME') || adminUsername;
  const adminPasswordEnv = envValue('SEED_ADMIN_PASSWORD');
  const samplePasswordEnv = envValue('SEED_SAMPLE_USER_PASSWORD');

  if (isProduction) {
    if (!adminPasswordEnv) {
      throw new Error('SEED_ADMIN_PASSWORD is required when seeding with NODE_ENV=production');
    }
    if (adminPasswordEnv.length < 12) {
      throw new Error('SEED_ADMIN_PASSWORD must be at least 12 characters in production');
    }
    if (!samplePasswordEnv) {
      throw new Error('SEED_SAMPLE_USER_PASSWORD is required when seeding with NODE_ENV=production');
    }
    if (samplePasswordEnv.length < 12) {
      throw new Error('SEED_SAMPLE_USER_PASSWORD must be at least 12 characters in production');
    }
  }

  // Super Admin: password comes from SEED_ADMIN_PASSWORD. In non-production,
  // when unset, a random temporary password is generated for newly created
  // users only (existing users keep their password unless the env var is set).
  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
  let superAdminPlain = adminPasswordEnv;
  if (!superAdminPlain) {
    superAdminPlain = generatedPassword();
    if (!existingAdmin) {
      console.log(
        `Generated temporary admin password for ${adminEmail} (set SEED_ADMIN_PASSWORD to choose it): ${superAdminPlain}`,
      );
    }
  }
  const superAdminPassword = await bcrypt.hash(superAdminPlain, 12);
  const superAdmin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      username: adminUsername,
      ...(adminPasswordEnv ? { password: superAdminPassword } : {}),
    },
    create: {
      email: adminEmail,
      username: adminUsername,
      name: adminName,
      password: superAdminPassword,
      role: 'admin',
      desk: 'Super Admin',
    },
  });
  console.log(`Super Admin: ${superAdmin.email} (${superAdmin.id})`);

  // Sample users. Password comes from SEED_SAMPLE_USER_PASSWORD; in
  // non-production a random password is generated for newly created users and
  // printed once so it is never committed to the repository.
  const users = [
    { email: 'trader@kuberalpha.com', name: 'Head Trader', role: 'trader', desk: 'Alpha Desk' },
    { email: 'analyst@kuberalpha.com', name: 'Senior Analyst', role: 'analyst', desk: 'Research' },
    { email: 'viewer@kuberalpha.com', name: 'Compliance Viewer', role: 'viewer', desk: 'Compliance' },
  ];

  let samplePlain = samplePasswordEnv;
  let generatedSamplePassword = false;
  if (!samplePlain) {
    samplePlain = generatedPassword();
    generatedSamplePassword = true;
  }
  const samplePassword = await bcrypt.hash(samplePlain, 12);
  for (const u of users) {
    const existing = await prisma.user.findUnique({ where: { email: u.email } });
    await prisma.user.upsert({
      where: { email: u.email },
      update: samplePasswordEnv ? { password: samplePassword } : {},
      create: { ...u, password: samplePassword },
    });
    if (!existing && generatedSamplePassword) {
      console.log(`Generated temporary password for ${u.email}: ${samplePlain}`);
    }
  }
  console.log(`Created/updated ${users.length} sample users`);

  // Demo strategies: canonical configuration from prisma/demo-strategies/*.json.
  // Safety: status READY (never ACTIVE), no StrategyInstance, no orders.
  for (const file of ['demo-short-straddle.strategy.json', 'demo-long-strangle.strategy.json']) {
    const strategy = loadDemoStrategy(file);
    const existing = await prisma.strategy.findUnique({ where: { id: strategy.id } });
    const data = demoStrategyData(strategy);
    const legs = demoLegs(strategy);
    const saved = await prisma.strategy.upsert({
      where: { id: strategy.id },
      update: data,
      create: {
        id: strategy.id,
        ownerId: superAdmin.id,
        ...data,
        legs: { create: legs },
      },
    });
    if (!existing) {
      // Canonical flat Strategy-row + legs snapshot so VersionsService.rollback
      // can restore the complete seeded definition.
      const snapshot = buildCanonicalSnapshotFromRow(
        { id: strategy.id, ownerId: superAdmin.id, ...data },
        legs,
      );
      await prisma.strategyVersion.create({
        data: {
          strategyId: strategy.id,
          version: 1,
          snapshot,
          changes: 'Canonical seed (legacy demo strategy repaired)',
          createdBy: 'demo-seed',
        },
      });
    }
    console.log(`Demo strategy: ${saved.name} (${saved.status})`);
  }

  console.log('Seed complete!');
  await prisma.$disconnect();
}

if (require.main === module) {
  main().catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  });
}
