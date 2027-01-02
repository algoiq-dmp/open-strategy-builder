// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CertificationMarkdownGenerator } from "@/lib/certification/md-generator";
import { generateSingleReport, type StrategyPackageData } from "@/lib/certification/export";
import type { StrategyDocumentation } from "@/data/strategy-factory/certification/types";

const doc: StrategyDocumentation = {
  strategyName: "Test Iron Condor",
  version: "1.0.0",
  owner: "Test Owner",
  businessObjective: "Collect premium with defined risk",
  marketType: "Intraday",
  instruments: ["NIFTY"],
  entryLogic: "Enter when IV is elevated",
  exitLogic: "Exit at 50% target",
  riskLogic: "Defined risk with wings",
  hedgingLogic: "Long wings on both sides",
  capitalAllocation: 100000,
  expectedROI: 18,
  maxDrawdown: 12,
  knownLimitations: "Synthetic backtest only",
};

describe("CertificationMarkdownGenerator", () => {
  it("generates a complete package with real documents, no placeholders and valid parameters", () => {
    const gen = new CertificationMarkdownGenerator(doc);
    const files = gen.generateStrategyPackage({
      checklists: {
        functional: [
          { id: "F-1", category: "Core", label: "Entry works", description: "Entry", status: "pass", notes: "ok" },
        ],
      },
      triggerMatrix: [
        {
          triggerName: "Price > 25000",
          conditionMet: "pass",
          triggerFired: "pass",
          orderSent: "pass",
          executionSuccess: "pass",
          retryHandled: "pass",
          duplicatePrevented: "pass",
        },
      ],
      uatScenarios: [
        {
          id: "U-1",
          category: "Entry",
          description: "Enter at signal",
          expectedResult: "Order placed",
          status: "pass",
          severity: "high",
        },
      ],
      marketScenarios: [],
      paperTrading: null,
      livePilot: { completed: false, days: 0, notes: "" },
      certificate: null,
    });
    const keys = Object.keys(files);
    expect(keys).toHaveLength(19);
    expect(keys.some((k) => k.endsWith("18-rollback-plan.md"))).toBe(true);
    expect(keys.some((k) => k.endsWith("parameters.json"))).toBe(true);
    for (const [path, content] of Object.entries(files)) {
      expect(content.trim().length, `${path} should have content`).toBeGreaterThan(20);
      expect(content, `${path} must not be a placeholder`).not.toBe("placeholder");
      expect(content, `${path} must not contain placeholder text`).not.toMatch(/\bplaceholder\b/i);
    }
    expect(files[keys.find((k) => k.endsWith("03-functional-checklist.md"))!]).toContain("F-1");
    expect(files[keys.find((k) => k.endsWith("04-trigger-validation-matrix.md"))!]).toContain("Price > 25000");
    expect(files[keys.find((k) => k.endsWith("11-uat-report.md"))!]).toContain("U-1");
    expect(files[keys.find((k) => k.endsWith("12-paper-trading-report.md"))!]).toContain("Not yet completed");
    const params = JSON.parse(files[keys.find((k) => k.endsWith("parameters.json"))!]);
    expect(params.strategyName).toBe("Test Iron Condor");
    expect(params.testResults.uatTotal).toBe(1);
    expect(params.testResults.uatPassed).toBe(1);
    expect(params.gates.paperTrading).toBe(false);
  });

  it("generateSingleReport adds the vector brand cover and real content", () => {
    const data: StrategyPackageData = {
      documentation: doc,
      checklists: {
        functional: [
          { id: "F-1", category: "Core", label: "Entry works", description: "Entry", status: "pass" },
        ],
      },
      triggerMatrix: [],
      uatScenarios: [],
      marketScenarios: [],
      paperTrading: null,
      livePilot: { completed: false, days: 0, notes: "" },
      certificate: null,
      goLiveGate: {
        functionalTests: { required: 1, passed: 1 },
        criticalTests: { required: 1, passed: 1 },
        riskTests: { required: 1, passed: 1 },
        orderMgmt: { required: 1, passed: 1 },
        triggerValidation: { required: 1, passed: 1 },
        alertValidation: { required: 1, passed: 1 },
        uat: { required: 1, passed: 1 },
        paperTrading: false,
        livePilot: false,
        riskTeamApproval: false,
        qaApproval: false,
        productOwnerApproval: false,
        complianceApproval: false,
        ctoApproval: false,
      },
    };
    const srd = generateSingleReport("srd", data);
    expect(srd).toContain("assets/asf-logo.svg");
    expect(srd).toContain("Strategy Requirement Document (SRD)");
    const functional = generateSingleReport("functional", data);
    expect(functional).toContain("F-1");
    expect(functional).toContain("assets/asf-logo.svg");
    expect(functional).not.toMatch(/\bplaceholder\b/i);
    expect(generateSingleReport("unknown", data)).toBe("Report not found");
  });

  it("handles empty checklist / UAT inputs without NaN percentages", () => {
    const gen = new CertificationMarkdownGenerator(doc);
    expect(gen.generateChecklist("Empty Checklist", [])).toContain("(0%)");
    expect(gen.generateChecklist("Empty Checklist", [])).not.toContain("NaN");
    expect(gen.generateUATReport("Empty UAT", [])).toContain("0%");
    expect(gen.generateUATReport("Empty UAT", [])).not.toContain("NaN");
    const perf = gen.generatePerformanceBenchmark([], null);
    expect(perf).toContain("0%");
    expect(perf).not.toContain("NaN");
  });
});
