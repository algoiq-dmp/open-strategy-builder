import { Prisma } from '@prisma/client';

/**
 * Sprint 33 — generic DB lease for background jobs across API replicas.
 *
 * `BackgroundJobLease` is one row per job. The first replica creates the row
 * (or an expired owner is replaced) and holds it until `expiresAt`; every
 * subsequent run of the job renews the lease for the same owner. A losing
 * replica gets `false` and skips the tick. Lease failure (DB error) is treated
 * as "not leader" so jobs do not run unguarded during a DB outage.
 */
export async function acquireJobLease(
  prisma: {
    backgroundJobLease: {
      findUnique: (args: unknown) => Promise<{ jobName: string; owner: string | null; expiresAt: Date | null } | null>;
      create: (args: unknown) => Promise<unknown>;
      update: (args: unknown) => Promise<unknown>;
      updateMany: (args: unknown) => Promise<{ count: number }>;
    };
  },
  jobName: string,
  owner: string,
  ttlMs: number,
  nowMs: number = Date.now(),
): Promise<boolean> {
  const now = new Date(nowMs);
  const expiresAt = new Date(nowMs + Math.max(1000, ttlMs));
  try {
    if (!prisma?.backgroundJobLease?.findUnique) return false;
    const existing = await prisma.backgroundJobLease.findUnique({ where: { jobName } });
    if (!existing) {
      try {
        await prisma.backgroundJobLease.create({
          data: { jobName, owner, expiresAt },
        });
        return true;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          return false;
        }
        throw error;
      }
    }
    if (existing.owner === owner) {
      await prisma.backgroundJobLease.update({
        where: { jobName },
        data: { expiresAt },
      });
      return true;
    }
    if (!existing.expiresAt || existing.expiresAt.getTime() < now.getTime()) {
      const updated = await prisma.backgroundJobLease.updateMany({
        where: {
          jobName,
          OR: [{ owner }, { expiresAt: { lt: now } }, { expiresAt: null }],
        },
        data: { owner, expiresAt },
      });
      return updated.count > 0;
    }
    return false;
  } catch {
    return false;
  }
}

export async function releaseJobLease(
  prisma: {
    backgroundJobLease?: {
      updateMany: (args: unknown) => Promise<{ count: number }>;
    };
  },
  jobName: string,
  owner: string,
): Promise<void> {
  try {
    await prisma?.backgroundJobLease?.updateMany?.({
      where: { jobName, owner },
      data: { owner: null, expiresAt: null },
    });
  } catch {
    /* best effort */
  }
}
