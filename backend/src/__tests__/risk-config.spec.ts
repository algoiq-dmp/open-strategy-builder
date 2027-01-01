import { describe, it, expect } from 'vitest';
import {
  applyExecutionPolicyToLegs,
  deriveInstancePrefix,
  readExecutionPolicy,
  readRiskLimits,
  snapshotRuleConfig,
  validateRiskConfig,
} from '../modules/external-source/risk-config';

describe('rule template risk configuration (Part 3.3 / Part 12)', () => {
  it('accepts a template with a stop loss and a daily loss cap', () => {
    const result = validateRiskConfig({
      overallStopLoss: 5000,
      overallTarget: 8000,
      maxDailyLoss: 25000,
      maxLots: 4,
      maxOpenPositions: 3,
      allowedInstruments: ['NIFTY', 'BANKNIFTY'],
    });
    expect(result).toEqual({ ok: true, errors: [] });
  });

  it('refuses a template with no risk control at all', () => {
    const result = validateRiskConfig({ reEntryAllowed: true });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/at least one risk control/);
  });

  it('rejects negative and non-numeric limits', () => {
    const result = validateRiskConfig({
      overallStopLoss: -1,
      maxLots: 'ten',
      maxOpenPositions: 1.5,
      maxCapital: 0,
    });

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        'overallStopLoss must be a positive number',
        'maxLots must be a positive number',
        'maxOpenPositions must be a positive integer',
        'maxCapital must be a positive number',
      ]),
    );
  });

  it('rejects a non-object configuration', () => {
    expect(validateRiskConfig(null).ok).toBe(false);
    expect(validateRiskConfig([]).ok).toBe(false);
    expect(validateRiskConfig('stop loss 100').ok).toBe(false);
  });

  it('caps the instance id prefix at six characters', () => {
    expect(validateRiskConfig({ overallStopLoss: 1, instanceIdPrefix: 'TOOLONG' }).ok).toBe(false);
    expect(validateRiskConfig({ overallStopLoss: 1, instanceIdPrefix: 'IVS' }).ok).toBe(true);
  });

  it('reads limits without inventing values', () => {
    const limits = readRiskLimits({ maxLots: 2, maxDailyLoss: 1000, allowedInstruments: [] });

    expect(limits.maxLots).toBe(2);
    expect(limits.maxDailyLoss).toBe(1000);
    expect(limits.maxCapital).toBeNull();
    expect(limits.allowedInstruments).toBeNull();
    expect(readRiskLimits(undefined).maxLots).toBeNull();
  });

  it('derives the business id prefix from the explicit setting, then the code', () => {
    expect(deriveInstancePrefix({ templateCode: 'ALP-IV-TEMPLATE-001', riskConfig: { instanceIdPrefix: 'IVS' } })).toBe(
      'IVS',
    );
    expect(deriveInstancePrefix({ templateCode: 'ALP-IV-TEMPLATE-001' })).toBe('ALP');
    expect(deriveInstancePrefix({ templateCode: '---', riskConfig: {} })).toBeUndefined();
  });

  it('snapshots the exact rule version applied at entry', () => {
    const snapshot = snapshotRuleConfig({
      id: 'template-1',
      templateCode: 'ALP-IV-TEMPLATE-001',
      name: 'Aalap IV Spread Conservative',
      configVersion: 3,
      riskConfig: { overallStopLoss: 5000 },
    });

    expect(snapshot).toMatchObject({
      ruleTemplateId: 'template-1',
      templateCode: 'ALP-IV-TEMPLATE-001',
      configVersion: 3,
      riskConfig: { overallStopLoss: 5000 },
    });
    expect(typeof snapshot.snapshottedAt).toBe('string');
  });
});

describe("template execution policy (Sprint 30)", () => {
  it("validates executionPolicy shape and values", () => {
    const ok = validateRiskConfig({
      overallStopLoss: 5000,
      executionPolicy: { defaultOrderType: "MARKET" },
    });
    expect(ok).toEqual({ ok: true, errors: [] });
    expect(
      validateRiskConfig({ overallStopLoss: 1, executionPolicy: { defaultOrderType: "limit" } }).ok,
    ).toBe(true);

    const invalidValue = validateRiskConfig({
      overallStopLoss: 1,
      executionPolicy: { defaultOrderType: "STOP" },
    });
    expect(invalidValue.ok).toBe(false);
    expect(invalidValue.errors).toContain(
      "executionPolicy.defaultOrderType must be MARKET or LIMIT",
    );

    const notObject = validateRiskConfig({ overallStopLoss: 1, executionPolicy: "MARKET" });
    expect(notObject.errors).toContain("executionPolicy must be a JSON object");

    const unknownKey = validateRiskConfig({
      overallStopLoss: 1,
      executionPolicy: { defaultOrderType: "MARKET", extra: true },
    });
    expect(unknownKey.errors).toContain("executionPolicy contains unsupported keys: extra");
  });

  it("reads the policy without inventing a default order type", () => {
    const empty = { defaultOrderType: null, stopLoss: null, target: null, transport: null };
    expect(readExecutionPolicy(undefined)).toEqual(empty);
    expect(readExecutionPolicy({})).toEqual(empty);
    expect(readExecutionPolicy({ executionPolicy: null })).toEqual(empty);
    expect(readExecutionPolicy({ executionPolicy: { defaultOrderType: "garbage" } })).toEqual(empty);
    expect(readExecutionPolicy({ executionPolicy: { defaultOrderType: " market " } })).toEqual({
      ...empty,
      defaultOrderType: "MARKET",
    });
    expect(readExecutionPolicy({ executionPolicy: { defaultOrderType: "LIMIT" } })).toEqual({
      ...empty,
      defaultOrderType: "LIMIT",
    });
    expect(
      readExecutionPolicy({
        executionPolicy: { stopLoss: 15, target: 30, transport: "ka" },
      }),
    ).toEqual({
      defaultOrderType: null,
      stopLoss: 15,
      target: 30,
      transport: "KUBER_ALPHA",
    });
  });

  it("validates stopLoss, target and transport policy fields", () => {
    const ok = validateRiskConfig({
      overallStopLoss: 5000,
      executionPolicy: {
        defaultOrderType: "MARKET",
        stopLoss: 15,
        target: 30,
        transport: "VEGA_TALKSTRATEGY",
      },
    });
    expect(ok).toEqual({ ok: true, errors: [] });

    const bad = validateRiskConfig({
      overallStopLoss: 1,
      executionPolicy: { stopLoss: -1, target: "x", transport: "NOPE" },
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors).toEqual(
      expect.arrayContaining([
        "executionPolicy.stopLoss must be a positive number",
        "executionPolicy.target must be a positive number",
        "executionPolicy.transport must be VEGA_TALKSTRATEGY or KUBER_ALPHA",
      ]),
    );
  });

  it("applies the default only where the provider omitted orderType, stopLoss and target", () => {
    const legs = [
      { legNumber: 1, orderType: null as string | null, stopLoss: null as number | null, target: null as number | null },
      { legNumber: 2, orderType: "", stopLoss: null as number | null, target: null as number | null },
      { legNumber: 3, orderType: "LIMIT", stopLoss: 5, target: 9 },
    ];
    const policy = { defaultOrderType: "MARKET" as const, stopLoss: 15, target: 30, transport: null };
    const applied = applyExecutionPolicyToLegs(legs, policy);
    expect(applied).toEqual([
      { legNumber: 1, orderType: "MARKET", stopLoss: 15, target: 30 },
      { legNumber: 2, orderType: "MARKET", stopLoss: 15, target: 30 },
      { legNumber: 3, orderType: "LIMIT", stopLoss: 5, target: 9 },
    ]);
    // No policy values → untouched reference returned.
    expect(
      applyExecutionPolicyToLegs(legs, {
        defaultOrderType: null,
        stopLoss: null,
        target: null,
        transport: null,
      }),
    ).toBe(legs);
  });
});
