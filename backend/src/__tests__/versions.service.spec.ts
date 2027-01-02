import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { VersionsService } from '../modules/versions/versions.service';

describe('VersionsService (Phase 1 snapshot/rollback)', () => {
  let service: VersionsService;
  let prisma: any;
  let tx: any;

  const fullStrategy = {
    id: 'strat-1',
    name: 'Full Strategy',
    description: 'desc',
    family: 'SHORT_STRADDLE',
    category: null,
    version: '1.0.0',
    ownerId: 'user-1',
    owner: 'Owner',
    riskProfile: 'MEDIUM',
    objective: 'test',
    notes: null,
    tags: ['nifty'],
    status: 'READY',
    creationMode: 'MANUAL',
    marketSelection: { indices: ['NIFTY'] },
    eligibility: [],
    entryRules: { groups: [], maxRules: 10 },
    strikeConfig: { type: 'ATM' },
    hedgeConfig: null,
    positionSizing: { unit: 'LOTS', value: 1 },
    adjustments: [],
    stopLossConfig: { enabled: true },
    exitConfig: { enabled: true },
    portfolioRules: {},
    journalConfig: {},
    legRelationship: {},
    widthConfig: {},
    createdAt: new Date('2026-12-16T00:00:00Z'),
    updatedAt: new Date('2026-12-16T00:00:00Z'),
    legs: [
      {
        id: 'leg-a',
        strategyId: 'strat-1',
        legNumber: 1,
        action: 'SELL',
        side: 'CE',
        strikeMethod: 'ATM',
        strikeDistance: 0,
        expiry: 'WEEKLY',
        quantity: 1,
        lotRatio: 1,
        hedgeEnabled: false,
        adjustmentAllowed: true,
        independentStop: false,
        independentExit: false,
        enabled: true,
        delta: null,
        premium: null,
      },
    ],
  };

  beforeEach(() => {
    tx = {
      strategy: {
        findUnique: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
      },
      strategyLeg: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockResolvedValue({}),
      },
      strategyVersion: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation(async ({ data }: any) => ({ id: 'ver-new', ...data })),
      },
    };
    prisma = {
      $transaction: vi.fn(async (callback: any) => callback(tx)),
    };
    service = new VersionsService(prisma);
  });

  it('createVersion snapshots the strategy INCLUDING legs and uses the next version number', async () => {
    tx.strategy.findUnique.mockResolvedValue(fullStrategy);
    tx.strategyVersion.findFirst.mockResolvedValue({ version: 2 });

    const result = (await service.createVersion('strat-1', 'Manual save', 'user-1'))!;
    const snapshot = result.snapshot as any;

    expect(result.version).toBe(3);
    expect(result.createdBy).toBe('user-1');
    expect(snapshot.snapshotSchemaVersion).toBe(2);
    expect(snapshot.legs).toHaveLength(1);
    expect(snapshot.legs[0].id).toBe('leg-a');
    expect(tx.strategy.findUnique).toHaveBeenCalledWith({
      where: { id: 'strat-1' },
      include: { legs: { orderBy: { legNumber: 'asc' } } },
    });
  });

  it('createVersion rejects an unknown strategy', async () => {
    tx.strategy.findUnique.mockResolvedValue(null);
    await expect(service.createVersion('missing')).rejects.toThrow(NotFoundException);
  });

  it('rollback restores strategy fields and legs and records a new version', async () => {
    const snapshot = {
      ...fullStrategy,
      name: 'Old Name',
      status: 'DRAFT',
      legs: [
        { ...fullStrategy.legs[0], id: 'leg-old', action: 'BUY', side: 'PE', quantity: 3 },
      ],
      snapshotSchemaVersion: 2,
    };
    tx.strategy.findUnique
      .mockResolvedValueOnce({ ...fullStrategy, name: 'Current Name', legs: [] })
      .mockResolvedValueOnce({
        ...fullStrategy,
        name: 'Old Name',
        status: 'DRAFT',
        legs: [{ ...fullStrategy.legs[0], id: 'leg-old', action: 'BUY', side: 'PE', quantity: 3 }],
      });
    tx.strategyVersion.findFirst
      .mockResolvedValueOnce({ id: 'ver-old', strategyId: 'strat-1', version: 1, changes: 'v1', snapshot })
      .mockResolvedValueOnce({ version: 4 });
    tx.strategyVersion.create.mockImplementation(async ({ data }: any) => ({ id: 'ver-rollback', ...data }));

    const updated = await service.rollback('strat-1', 'ver-old', 'user-2');

    expect(tx.strategy.update).toHaveBeenCalledWith({
      where: { id: 'strat-1' },
      data: expect.objectContaining({ name: 'Old Name', status: 'DRAFT' }),
    });
    expect(tx.strategyLeg.deleteMany).toHaveBeenCalledWith({ where: { strategyId: 'strat-1' } });
    expect(tx.strategyLeg.create).toHaveBeenCalledTimes(1);
    expect(tx.strategyLeg.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: 'leg-old',
        strategyId: 'strat-1',
        legNumber: 1,
        action: 'BUY',
        side: 'PE',
        quantity: 3,
      }),
    });
    expect(tx.strategyVersion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        strategyId: 'strat-1',
        version: 5,
        createdBy: 'user-2',
        changes: expect.stringContaining('Rollback to version 1'),
      }),
    });
    const recordedSnapshot = tx.strategyVersion.create.mock.calls[0][0].data.snapshot;
    expect(recordedSnapshot.legs).toHaveLength(1);
    expect(recordedSnapshot.snapshotSchemaVersion).toBe(2);
    expect(updated!.name).toBe('Old Name');
  });

  it('rollback keeps current legs when restoring a legacy snapshot without legs', async () => {
    const legacySnapshot = {
      ...fullStrategy,
      name: 'Legacy Snapshot',
      legs: undefined,
    };
    delete (legacySnapshot as any).legs;
    tx.strategy.findUnique
      .mockResolvedValueOnce(fullStrategy)
      .mockResolvedValueOnce({ ...fullStrategy, name: 'Legacy Snapshot' });
    tx.strategyVersion.findFirst
      .mockResolvedValueOnce({ id: 'ver-legacy', strategyId: 'strat-1', version: 1, snapshot: legacySnapshot })
      .mockResolvedValueOnce({ version: 1 });

    await service.rollback('strat-1', 'ver-legacy');

    expect(tx.strategy.update).toHaveBeenCalledWith({
      where: { id: 'strat-1' },
      data: expect.objectContaining({ name: 'Legacy Snapshot' }),
    });
    expect(tx.strategyLeg.deleteMany).not.toHaveBeenCalled();
    expect(tx.strategyLeg.create).not.toHaveBeenCalled();
    expect(tx.strategyVersion.create).toHaveBeenCalled();
  });

  it('rollback restores adjustmentPlan when the snapshot carries one', async () => {
    const adjustmentPlan = {
      version: '1.0',
      configVersion: 2,
      underlying: 'NIFTY',
      expiryType: 'WEEKLY',
      tradingSession: { start: '09:15', end: '15:30' },
      kavachMonitoringEnabled: true,
      adjustmentRulesEnabled: false,
      monitoring: { intervalMs: 1000, dataSource: 'TALKDELTA', portfolioName: null },
      stages: [],
    };
    const snapshot = {
      ...fullStrategy,
      adjustmentPlan,
      legs: [fullStrategy.legs[0]],
      snapshotSchemaVersion: 2,
    };
    tx.strategy.findUnique
      .mockResolvedValueOnce({ ...fullStrategy, legs: [] })
      .mockResolvedValueOnce({ ...fullStrategy, adjustmentPlan, legs: [] });
    tx.strategyVersion.findFirst
      .mockResolvedValueOnce({ id: 'ver-plan', strategyId: 'strat-1', version: 1, snapshot })
      .mockResolvedValueOnce({ version: 2 });

    await service.rollback('strat-1', 'ver-plan');

    expect(tx.strategy.update).toHaveBeenCalledWith({
      where: { id: 'strat-1' },
      data: expect.objectContaining({ adjustmentPlan }),
    });
  });

  it('rollback downgrades READY to DRAFT when no approved governance contract exists', async () => {
    const snapshot = { ...fullStrategy, status: 'READY', legs: [fullStrategy.legs[0]], snapshotSchemaVersion: 2 };
    tx.strategy.findUnique
      .mockResolvedValueOnce({ ...fullStrategy, status: 'DRAFT', legs: [] })
      .mockResolvedValueOnce({ ...fullStrategy, status: 'DRAFT', legs: [] });
    tx.strategyVersion.findFirst
      .mockResolvedValueOnce({ id: 'ver-ready', strategyId: 'strat-1', version: 1, snapshot })
      .mockResolvedValueOnce({ version: 2 });

    await service.rollback('strat-1', 'ver-ready', 'user-2');

    expect(tx.strategy.update).toHaveBeenCalledWith({
      where: { id: 'strat-1' },
      data: expect.objectContaining({ status: 'DRAFT' }),
    });
  });

  it('rollback rejects a version that does not belong to the strategy', async () => {
    tx.strategy.findUnique.mockResolvedValueOnce(fullStrategy);
    tx.strategyVersion.findFirst.mockResolvedValueOnce(null);
    await expect(service.rollback('strat-1', 'other-version')).rejects.toThrow(NotFoundException);
    expect(tx.strategy.update).not.toHaveBeenCalled();
  });

  it('rollback rejects a malformed snapshot', async () => {
    tx.strategy.findUnique.mockResolvedValueOnce(fullStrategy);
    tx.strategyVersion.findFirst.mockResolvedValueOnce({
      id: 'ver-bad',
      strategyId: 'strat-1',
      version: 1,
      snapshot: ['not', 'an', 'object'],
    });
    await expect(service.rollback('strat-1', 'ver-bad')).rejects.toThrow(BadRequestException);
  });
});
