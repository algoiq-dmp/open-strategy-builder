import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const systemRoles = [
    { name: 'admin', displayName: 'Administrator', description: 'Full system access', level: 100, isSystem: true, permissions: [
      'strategies:read', 'strategies:write', 'strategies:delete', 'strategies:deploy',
      'templates:read', 'templates:write',
      'library:read', 'library:write',
      'adjustments:read', 'adjustments:write',
      'compiler:read', 'compiler:write',
      'knowledge:read', 'knowledge:write',
      'users:read', 'users:write',
      'roles:read', 'roles:write',
      'settings:read', 'settings:write',
      'audit:read',
    ]},
    { name: 'trader', displayName: 'Trader', description: 'Can create and deploy strategies', level: 60, isSystem: true, permissions: [
      'strategies:read', 'strategies:write', 'strategies:deploy',
      'templates:read',
      'library:read',
      'adjustments:read', 'adjustments:write',
      'compiler:read', 'compiler:write',
      'knowledge:read', 'knowledge:write',
      'settings:read',
    ]},
    { name: 'analyst', displayName: 'Analyst', description: 'Can create strategies but not deploy', level: 30, isSystem: true, permissions: [
      'strategies:read', 'strategies:write',
      'templates:read',
      'library:read',
      'adjustments:read',
      'compiler:read', 'compiler:write',
      'knowledge:read',
    ]},
    { name: 'viewer', displayName: 'Viewer', description: 'Read-only access', level: 0, isSystem: true, permissions: [
      'strategies:read',
      'templates:read',
      'library:read',
      'compiler:read',
      'knowledge:read',
    ]},
  ];

  for (const role of systemRoles) {
    await prisma.role.upsert({
      where: { name: role.name },
      update: { displayName: role.displayName, description: role.description, level: role.level, permissions: role.permissions },
      create: role,
    });
    console.log(`Role seeded: ${role.name}`);
  }

  console.log('Seed complete.');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
