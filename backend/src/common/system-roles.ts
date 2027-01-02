/**
 * Built-in system roles and idempotent upsert shared by prisma/seed.ts and tests.
 */
import type { PrismaClient } from '@prisma/client';

export const SYSTEM_ROLES = [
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
  { name: 'trader', displayName: 'Trader', description: 'Can create and manage strategies', level: 60, isSystem: true, permissions: [
    'strategies:read', 'strategies:write', 'strategies:deploy',
    'templates:read',
    'library:read',
    'adjustments:read', 'adjustments:write',
    'compiler:read', 'compiler:write',
    'knowledge:read', 'knowledge:write',
    'settings:read',
  ]},
  { name: 'risk_approver', displayName: 'Risk Approver', description: 'Independent maker-checker for Master Risk Governance approvals', level: 80, isSystem: true, permissions: [
    'strategies:read',
    'templates:read',
    'library:read',
    'compiler:read',
    'knowledge:read',
    'settings:read',
    'audit:read',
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

/** Idempotently upserts the five built-in system roles (safe to call repeatedly). */
export async function seedSystemRoles(db: PrismaClient | any): Promise<number> {
  for (const role of SYSTEM_ROLES) {
    await db.role.upsert({
      where: { name: role.name },
      update: {
        displayName: role.displayName,
        description: role.description,
        level: role.level,
        isSystem: role.isSystem,
        permissions: role.permissions,
      },
      create: role,
    });
  }
  return SYSTEM_ROLES.length;
}

