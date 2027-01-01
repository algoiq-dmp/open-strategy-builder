import { describe, it, expect, afterEach } from 'vitest';
import {
  isDailyCheckBlockingApproval,
  morningCheckWindowState,
  shouldRetryFailedDailyCheck,
  strategyCheckDateIst,
} from '../modules/strategy-testing/daily-checklist';
import { StrategyTestingService } from '../modules/strategy-testing/strategy-testing.service';

const utc = (y: number, mo: number, d: number, h: number, mi: number) => Date.UTC(y, mo - 1, d, h, mi);

describe('Sprint 1 - daily morning check scheduling and onboarding approval gate', () => {
  afterEach(() => {
    delete process.env.STRATEGY_TESTING_MORNING_CHECK_WINDOW_START;
    delete process.env.STRATEGY_TESTING_MORNING_CHECK_WINDOW_END;
    delete process.env.STRATEGY_TESTING_MORNING_CHECK_WEEKDAYS_ONLY;
  });

  it('treats an approval-only daily failure as non-blocking for onboarding release eligibility, but fails closed otherwise', () => {
    const approvalOnly = {
      status: 'FAILED',
      items: [
        { key: 'market_data_timestamp', passed: true },
        { key: 'approval_status_verified', passed: false },
      ],
    };
    expect(isDailyCheckBlockingApproval(approvalOnly)).toBe(false);
    expect(isDailyCheckBlockingApproval({
      status: 'FAILED',
      items: [
        { key: 'market_data_timestamp', passed: false },
        { key: 'approval_status_verified', passed: false },
      ],
    })).toBe(true);
    expect(isDailyCheckBlockingApproval({ status: 'FAILED', items: [] })).toBe(true);
    expect(isDailyCheckBlockingApproval({ status: 'FAILED' })).toBe(true);
    expect(isDailyCheckBlockingApproval({ status: 'PASSED', items: [] })).toBe(false);
    expect(isDailyCheckBlockingApproval(null)).toBe(false);
  });

  it('retries a same-day approval-only failure only after PAPER/LIVE approval, never other failures', () => {
    const approvalOnly = {
      status: 'FAILED',
      items: [
        { key: 'market_data_timestamp', passed: true },
        { key: 'approval_status_verified', passed: false },
      ],
    };
    expect(shouldRetryFailedDailyCheck(approvalOnly, 'PAPER_APPROVED')).toBe(true);
    expect(shouldRetryFailedDailyCheck(approvalOnly, 'LIVE_APPROVED')).toBe(true);
    expect(shouldRetryFailedDailyCheck(approvalOnly, 'TESTING')).toBe(false);
    expect(shouldRetryFailedDailyCheck(approvalOnly, 'BLOCKED')).toBe(false);
    expect(shouldRetryFailedDailyCheck(approvalOnly, null)).toBe(false);
    expect(shouldRetryFailedDailyCheck({ status: 'PASSED', items: [] }, 'PAPER_APPROVED')).toBe(false);
    expect(shouldRetryFailedDailyCheck({
      status: 'FAILED',
      items: [
        { key: 'market_data_timestamp', passed: false },
        { key: 'approval_status_verified', passed: false },
      ],
    }, 'PAPER_APPROVED')).toBe(false);
    expect(shouldRetryFailedDailyCheck({ status: 'FAILED', items: [] }, 'PAPER_APPROVED')).toBe(false);
  });

  it('only allows automatic checks inside the IST weekday window (default 09:20-15:30)', () => {
    // 31 Dec 2026 is a Thursday (IST = UTC+05:30).
    const beforeOpen = morningCheckWindowState(utc(2026, 12, 31, 3, 49)); // 09:19 IST
    expect(beforeOpen.allowed).toBe(false);
    expect(beforeOpen.reason).toBe('OUTSIDE_WINDOW');
    expect(beforeOpen.timeIst).toBe('09:19');

    const atOpen = morningCheckWindowState(utc(2026, 12, 31, 3, 50)); // 09:20 IST
    expect(atOpen.allowed).toBe(true);
    expect(atOpen.timeIst).toBe('09:20');

    const atClose = morningCheckWindowState(utc(2026, 12, 31, 10, 0)); // 15:30 IST
    expect(atClose.allowed).toBe(true);

    const afterClose = morningCheckWindowState(utc(2026, 12, 31, 10, 1)); // 15:31 IST
    expect(afterClose.allowed).toBe(false);
    expect(afterClose.reason).toBe('OUTSIDE_WINDOW');

    // Saturday 26 Dec 2026 10:00 IST.
    const weekend = morningCheckWindowState(utc(2026, 12, 26, 4, 30));
    expect(weekend.allowed).toBe(false);
    expect(weekend.reason).toBe('WEEKEND');
    expect(morningCheckWindowState(utc(2026, 12, 26, 4, 30), undefined, undefined, false).reason).toBe('ALLOWED');

    // Configurable window.
    const custom = morningCheckWindowState(utc(2026, 12, 31, 3, 35), '08:30', '14:00'); // 09:05 IST
    expect(custom.allowed).toBe(true);
  });

  it('skips automatic checks outside the window and while the feed tick is stale', async () => {
    const prisma: any = { backgroundJobLease: { findUnique: async () => null, create: async () => ({}), update: async () => ({}), updateMany: async () => ({ count: 0 }) } };
    const service = new StrategyTestingService(prisma);

    const outside = await service.runAutomaticMorningChecks(utc(2026, 12, 31, 3, 30)); // 09:00 IST
    expect(outside).toMatchObject({ skipped: true, reason: 'OUTSIDE_WINDOW', date: '2026-12-31' });

    const now = utc(2026, 12, 31, 4, 30); // 10:00 IST Thursday
    const staleMarketData: any = {
      getStatus: () => ({ connected: true, lastTickUtc: new Date(now - 60_000).toISOString(), lastTickAgeSeconds: 60 }),
    };
    const staleService = new StrategyTestingService(prisma, staleMarketData);
    const stale = await staleService.runAutomaticMorningChecks(now);
    expect(stale).toMatchObject({ skipped: true, reason: 'market_data_not_fresh', connected: true, maxAgeSeconds: 5 });
    expect(stale.date).toBe(strategyCheckDateIst(now));
  });
});
