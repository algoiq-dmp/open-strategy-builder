import { describe, it, expect, vi, beforeEach } from "vitest";

const { apiGet, apiPost, apiPut, apiPatch, resolveApiBase } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  apiPatch: vi.fn(),
  resolveApiBase: vi.fn(() => "http://localhost:8031/api"),
}));

vi.mock("@/api/client", () => ({ apiGet, apiPost, apiPut, apiPatch, resolveApiBase }));

import { StrategyTestingService } from "@/api/strategy-testing";
import { formatWhen, healthTone, releaseBadgeVariant, releaseLabel } from "@/lib/strategy-testing-ui";

describe("Strategy Testing API client", () => {
  beforeEach(() => {
    apiGet.mockReset().mockResolvedValue({});
    apiPost.mockReset().mockResolvedValue({});
    apiPut.mockReset().mockResolvedValue({});
    apiPatch.mockReset().mockResolvedValue({});
  });

  it("uses the strategy-testing endpoints for overview, dashboard and safety config", async () => {
    await StrategyTestingService.overview();
    expect(apiGet).toHaveBeenCalledWith("/strategy-testing/overview", expect.objectContaining({ timeout: 15000 }));
    await StrategyTestingService.dashboard("abc");
    expect(apiGet).toHaveBeenCalledWith("/strategy-testing/strategies/abc", expect.any(Object));
    await StrategyTestingService.updateSafetyConfig("abc", { maxOrdersPerDay: 3 });
    expect(apiPut).toHaveBeenCalledWith("/strategy-testing/strategies/abc/safety-config", { maxOrdersPerDay: 3 }, expect.any(Object));
    await StrategyTestingService.morningCheck("abc");
    expect(apiPost).toHaveBeenCalledWith("/strategy-testing/strategies/abc/morning-check", {}, expect.any(Object));
  });

  it("exposes one-click Test All, Test All strategies, approvals, bugs and emergency stop", async () => {
    await StrategyTestingService.testAll("abc");
    expect(apiPost).toHaveBeenCalledWith("/strategy-testing/strategies/abc/test-all", {}, expect.any(Object));
    await StrategyTestingService.testAllStrategies({ concurrency: 3 });
    expect(apiPost).toHaveBeenCalledWith("/strategy-testing/test-all", { concurrency: 3 }, expect.any(Object));
    await StrategyTestingService.approvalAction("abc", "DEVELOPER_SIGN_OFF", "ok");
    expect(apiPost).toHaveBeenCalledWith("/strategy-testing/strategies/abc/approval", { action: "DEVELOPER_SIGN_OFF", notes: "ok" }, expect.any(Object));
    await StrategyTestingService.resolveBug("bug-1", "fixed");
    expect(apiPatch).toHaveBeenCalledWith("/strategy-testing/bugs/bug-1/resolve", { resolutionNotes: "fixed" }, expect.any(Object));
    await StrategyTestingService.emergencyStopAll({ reason: "test" });
    expect(apiPost).toHaveBeenCalledWith("/strategy-testing/master-control/emergency-stop", { reason: "test" }, expect.any(Object));
  });

  it("downloads reports from the immutable report endpoint with credentials", async () => {
    const blob = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ "Content-Disposition": 'attachment; filename="Strategy_Test_Report.pdf"' }),
      blob: async () => blob,
    });
    vi.stubGlobal("fetch", fetchMock);
    const out = await StrategyTestingService.downloadReport("rep-1");
    expect(fetchMock).toHaveBeenCalledWith("http://localhost:8031/api/strategy-testing/reports/rep-1/download", { credentials: "include" });
    expect(out.fileName).toBe("Strategy_Test_Report.pdf");
    expect(out.blob).toBe(blob);
    vi.unstubAllGlobals();
  });

  it("sanitizes malicious Content-Disposition filenames from report downloads (Sprint 6)", async () => {
    const blob = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      // Simulate a raw/malicious header value returned by an upstream/proxy.
      headers: { get: () => 'attachment; filename="../../evil\r\nX-Injected: 1.pdf"' },
      blob: async () => blob,
    }));
    const out = await StrategyTestingService.downloadReport("rep-2");
    expect(out.fileName).toBe("evilX-Injected_1.pdf");
    expect(out.fileName).not.toContain("..");
    expect(out.fileName).not.toContain("/");
    vi.unstubAllGlobals();
  });
});

describe("Strategy Testing UI helpers", () => {
  it("maps release statuses and health scores to labels and tones", () => {
    expect(releaseLabel("PAPER_APPROVED")).toBe("PAPER APPROVED");
    expect(releaseLabel("LIVE_APPROVED")).toBe("LIVE APPROVED");
    expect(releaseBadgeVariant("LIVE_APPROVED")).toBe("success");
    expect(releaseBadgeVariant("BLOCKED")).toBe("destructive");
    expect(releaseBadgeVariant("TESTING")).toBe("warning");
    expect(releaseBadgeVariant("PAPER_APPROVED")).toBe("info");
    expect(healthTone(98).label).toBe("Excellent");
    expect(healthTone(90).label).toBe("Good");
    expect(healthTone(75).label).toBe("Needs improvement");
    expect(healthTone(98, true).label).toBe("Not approved");
    expect(healthTone(60).label).toBe("Not approved");
    expect(formatWhen(undefined)).toBe("—");
  });
});
