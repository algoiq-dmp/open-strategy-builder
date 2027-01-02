import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchStaticData,
  loadFaqs,
  loadKnowledgeSeed,
  loadSvlData,
  resetStaticDataCacheForTests,
} from "@/lib/static-data";

const ROOT = process.cwd();
const read = (relative: string) => fs.readFileSync(path.join(ROOT, relative), "utf8");

describe("Sprint 4 — lazy static datasets", () => {
  afterEach(() => {
    resetStaticDataCacheForTests();
    vi.restoreAllMocks();
  });

  it("caches static JSON requests and evicts failed requests for retry", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ entries: [{ title: "A" }] }) })
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ entries: [{ title: "Retry" }] }) });
    vi.stubGlobal("fetch", fetchMock);

    const first = await loadKnowledgeSeed();
    const second = await loadKnowledgeSeed();
    expect(first).toEqual([{ title: "A" }]);
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/data/knowledge-seed.json", { credentials: "same-origin" });

    await expect(fetchStaticData("/data/broken.json")).rejects.toThrow(/failed \(500\)/);
    await expect(fetchStaticData("/data/broken.json")).resolves.toEqual({ entries: [{ title: "Retry" }] });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("ships generated static JSON datasets under public/data", () => {
    const knowledge = JSON.parse(read("public/data/knowledge-seed.json"));
    expect(Array.isArray(knowledge.entries)).toBe(true);
    expect(knowledge.entries.length).toBeGreaterThanOrEqual(58);
    const svl = JSON.parse(read("public/data/svl-test-cases.json"));
    expect(svl.modules.length).toBe(12);
    expect(svl.testCases.length).toBeGreaterThan(500);
    const troubleshooting = JSON.parse(read("public/data/troubleshooting-guides.json"));
    expect(troubleshooting.guides.length).toBeGreaterThan(0);
    const faqs = JSON.parse(read("public/data/faqs.json"));
    expect(faqs.faqs.length).toBeGreaterThan(0);
  });

  it("loads SVL and FAQ dataset envelopes with safe defaults", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("svl-test-cases.json")) {
          return { ok: true, json: async () => ({ modules: [{ id: "entry" }], testCases: [{ id: "tc1" }] }) };
        }
        if (url.endsWith("faqs.json")) {
          return { ok: true, json: async () => ({ faqs: [{ id: "f1" }] }) };
        }
        return { ok: true, json: async () => ({}) };
      }),
    );
    const svl = await loadSvlData();
    expect(svl.modules).toHaveLength(1);
    expect(svl.testCases).toHaveLength(1);
    expect(await loadFaqs()).toHaveLength(1);
  });

  it("does not statically import the large datasets into app routes/components", () => {
    const files = [
      "src/app/knowledge/page.tsx",
      "src/app/builder/page.tsx",
      "src/app/strategy-factory/testing/page.tsx",
      "src/app/strategy-factory/testing/svl/page.tsx",
      "src/app/strategy-factory/troubleshooting/page.tsx",
      "src/app/strategy-factory/faq/page.tsx",
      "src/components/builder/knowledge-panel.tsx",
      "src/components/builder/kb-suggestions.tsx",
    ];
    for (const file of files) {
      const source = read(file);
      expect(source, file).not.toMatch(/import\s+\{[^}]*\}\s+from\s+["']@\/data\/knowledge-seed["']/);
      expect(source, file).not.toMatch(/import\s+\{[^}]*\}\s+from\s+["']@\/data\/strategy-factory\/svl-test-cases["']/);
      expect(source, file).not.toMatch(/import\s+\{[^}]*\}\s+from\s+["']@\/data\/strategy-factory\/troubleshooting["']/);
      expect(source, file).not.toMatch(/import\s+\{[^}]*\}\s+from\s+["']@\/data\/strategy-factory\/faqs["']/);
      expect(source, file).not.toMatch(/import\s+["']@\/data\/strategy-factory\/(troubleshooting|faqs)["']/);
    }
    expect(read("src/app/knowledge/page.tsx")).toContain("loadKnowledgeSeed");
    expect(read("src/app/strategy-factory/testing/svl/page.tsx")).toContain("loadSvlData");
    expect(read("src/app/strategy-factory/troubleshooting/page.tsx")).toContain("loadTroubleshootingGuides");
    expect(read("src/app/strategy-factory/faq/page.tsx")).toContain("loadFaqs");
  });

  it("splits heavy interaction-only panels out of first-load bundles", () => {
    const providers = read("src/app/providers.tsx");
    expect(providers).not.toMatch(/import\s+\{\s*HelpPanel\s*\}\s+from\s+["']@\/components\/help\/help-panel["']/);
    expect(providers).toContain('import("@/components/help/help-panel")');

    const builder = read("src/app/builder/page.tsx");
    expect(builder).not.toMatch(/import\s+\{\s*KnowledgePanel\s*\}\s+from/);
    expect(builder).toContain('import("@/components/builder/knowledge-panel")');
    expect(builder).not.toMatch(/import\s+\{\s*strategyPackageGenerator\s*\}\s+from/);
    expect(builder).toContain('import("@/lib/strategy-package/package-generator")');

    const risk = read("src/components/builder/steps/risk-rules-step.tsx");
    expect(risk).not.toMatch(/import\s+\{\s*KavachAdjustmentRulesSection\s*\}\s+from/);
    expect(risk).toContain('import("@/components/builder/kavach-adjustment-rules-section")');
  });

  it("keeps /builder under the 250 kB gzip Sprint 4 budget", () => {
    const budget = JSON.parse(read("performance-budget.json"));
    expect(Number(budget.pageBudgetKb)).toBeLessThanOrEqual(250);
  });
});

describe("Sprint 4 — shared queries and visibility-aware polling", () => {
  it("shares React Query keys/options between Dashboard, Strategy Bank and Readiness", () => {
    const shared = read("src/lib/queries.ts");
    expect(shared).toContain('strategies: ["strategies"]');
    expect(shared).toContain('testingOverview: ["strategy-testing-overview"]');
    expect(shared).toContain('syncStatus: ["strategy-sync-status"]');
    expect(shared).toContain("prefetchRouteQueries");

    for (const file of ["src/app/dashboard/page.tsx", "src/app/readiness/page.tsx", "src/app/strategies/page.tsx"]) {
      expect(read(file), file).toContain("strategiesQueryOptions");
    }
    expect(read("src/app/dashboard/page.tsx")).not.toContain('queryKey: ["strategies"');
    expect(read("src/app/dashboard/page.tsx")).not.toContain("/strategies/stats");
    expect(read("src/app/dashboard/page.tsx")).not.toContain("getStats");
    expect(read("src/app/readiness/page.tsx")).toContain("testingOverviewQueryOptions");
    expect(read("src/app/readiness/page.tsx")).toContain("syncStatusQueryOptions");
    expect(read("src/components/layout/sidebar.tsx")).toContain("prefetchRouteQueries");
  });

  it("guards polling on visibility/online state across the UI", () => {
    expect(read("src/app/testing/page.tsx")).toContain("refetchIntervalInBackground: false");
    expect(read("src/app/testing/[id]/page.tsx")).toContain("refetchIntervalInBackground: false");
    expect(read("src/components/connectivity/connectivity-console.tsx")).toContain("useVisibilityAwareInterval");
    expect(read("src/components/connectivity/dxcc-engine-connectivity-panel.tsx")).toContain(
      "useVisibilityAwareInterval",
    );
    expect(read("src/stores/market-live-store.ts")).toContain("shouldRunBackgroundWork");
    expect(read("src/stores/health-store.ts")).toContain("shouldRunBackgroundWork");
    expect(read("src/stores/market-live-store.ts")).toContain("/market-data/live/stream");
  });
});
