import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding Kuber Alpha database...');

  // Super Admin: ALGOIQ / 301105
  const superAdminPassword = await bcrypt.hash('301105', 12);
  const superAdmin = await prisma.user.upsert({
    where: { email: 'algoiq@kuberalpha.com' },
    update: {},
    create: {
      email: 'algoiq@kuberalpha.com',
      name: 'ALGOIQ',
      password: superAdminPassword,
      role: 'admin',
      desk: 'Super Admin',
    },
  });
  console.log(`Super Admin: ${superAdmin.email} (${superAdmin.id})`);

  // Sample users
  const users = [
    { email: 'trader@kuberalpha.com', name: 'Head Trader', role: 'trader', desk: 'Alpha Desk' },
    { email: 'analyst@kuberalpha.com', name: 'Senior Analyst', role: 'analyst', desk: 'Research' },
    { email: 'viewer@kuberalpha.com', name: 'Compliance Viewer', role: 'viewer', desk: 'Compliance' },
  ];

  for (const u of users) {
    const pwd = await bcrypt.hash('password123', 12);
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: { ...u, password: pwd },
    });
  }
  console.log(`Created ${users.length} sample users`);

  // Demo strategy: Short Straddle (linked to Super Admin)
  const straddle = await prisma.strategy.upsert({
    where: { id: 'demo-short-straddle' },
    update: {},
    create: {
      id: 'demo-short-straddle',
      name: 'NIFTY Short Straddle',
      description: 'Sell ATM Call + Sell ATM Put on NIFTY',
      family: 'SHORT_STRADDLE',
      category: 'OPTIONS',
      version: '1.0.0',
      ownerId: superAdmin.id,
      owner: 'ALGOIQ',
      riskProfile: 'MODERATE',
      objective: 'Theta decay capture with defined risk',
      status: 'ACTIVE',
      tags: ['NIFTY', 'STADDLE', 'THETA'],
      marketSelection: JSON.parse('{"indices":["NIFTY"],"sectors":[],"type":"INDEX"}'),
      entryRules: JSON.parse('{"rules":[{"field":"IV","operator":"ABOVE","value":"18"},{"field":"DAYS_TO_EXPIRY","operator":"BETWEEN","value":"1,7"}]}'),
      strikeConfig: JSON.parse('{"method":"ATM","offset":0}'),
      stopLossConfig: JSON.parse('{"type":"PERCENTAGE","value":200,"unit":"POINTS"}'),
      exitConfig: JSON.parse('{"type":"TARGET","value":50,"unit":"PERCENT"}'),
      legs: {
        create: [
          { legNumber: 1, action: 'SELL', side: 'CE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1, lotRatio: 1 },
          { legNumber: 2, action: 'SELL', side: 'PE', strikeMethod: 'ATM', strikeDistance: 0, expiry: 'WEEKLY', quantity: 1, lotRatio: 1 },
        ],
      },
    },
  });
  console.log(`Demo strategy: ${straddle.name}`);

  // Demo strategy: Long Strangle
  await prisma.strategy.upsert({
    where: { id: 'demo-long-strangle' },
    update: {},
    create: {
      id: 'demo-long-strangle',
      name: 'BANKNIFTY Long Strangle',
      description: 'Buy OTM Call + Buy OTM Put on BANKNIFTY — volatility play',
      family: 'LONG_STRANGLE',
      category: 'OPTIONS',
      version: '1.0.0',
      ownerId: superAdmin.id,
      owner: 'ALGOIQ',
      riskProfile: 'HIGH',
      objective: 'Volatility expansion capture',
      status: 'ACTIVE',
      tags: ['BANKNIFTY', 'STRANGLE', 'VEGA'],
      legs: {
        create: [
          { legNumber: 1, action: 'BUY', side: 'CE', strikeMethod: 'OTM', strikeDistance: 2, expiry: 'WEEKLY', quantity: 1, lotRatio: 1 },
          { legNumber: 2, action: 'BUY', side: 'PE', strikeMethod: 'OTM', strikeDistance: 2, expiry: 'WEEKLY', quantity: 1, lotRatio: 1 },
        ],
      },
    },
  });
  console.log('Demo strategy: BANKNIFTY Long Strangle');

  console.log('Seed complete!');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
