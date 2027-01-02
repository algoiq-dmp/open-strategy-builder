import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { sanitizeDownloadFilename, parseContentDispositionFilename } from "@/lib/download-filename";
import { useCertificationStore } from "@/stores/certification/certification-store";
import { useReportStore } from "@/stores/certification/report-store";
import { usePersistedStoreHydration } from "@/stores/certification/hydration";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Sprint 6 hardening — download filenames & hydration", () => {
  it("sanitizes Content-Disposition filenames against traversal and header injection", () => {
    expect(sanitizeDownloadFilename("../../evil.pdf")).toBe("evil.pdf");
    expect(sanitizeDownloadFilename("a\r\nX-Injected: 1.pdf")).toBe("aX-Injected_1.pdf");
    expect(sanitizeDownloadFilename("..%2f..%2f")).toBe("%2f_%2f");
    expect(parseContentDispositionFilename('attachment; filename="Strategy_Report.pdf"', "fallback.pdf"))
      .toBe("Strategy_Report.pdf");
    expect(parseContentDispositionFilename('attachment; filename="../../evil.pdf"', "fallback.pdf"))
      .toBe("evil.pdf");
    expect(parseContentDispositionFilename("attachment; filename*=UTF-8''Report%20Name%20%E2%9C%93.pdf", "fallback.pdf"))
      .toContain("Report");
    expect(parseContentDispositionFilename("", "fallback.pdf")).toBe("fallback.pdf");
  });

  it("uses skipHydration on persisted certification/report stores and hydrates after mount", async () => {
    expect(useCertificationStore.persist.getOptions().skipHydration).toBe(true);
    expect(useReportStore.persist.getOptions().skipHydration).toBe(true);

    let finished: (() => void) | null = null;
    const gate: { release?: () => void } = {};
    const fakeStore = {
      persist: {
        hasHydrated: () => false,
        onFinishHydration: (fn: () => void) => {
          finished = fn;
          return () => { finished = null; };
        },
        rehydrate: vi.fn(() => new Promise<void>((resolve) => {
          gate.release = () => {
            finished?.();
            resolve();
          };
        })),
      },
    };
    function Probe() {
      const hydrated = usePersistedStoreHydration(fakeStore);
      return <span data-testid="state">{hydrated ? "ready" : "loading"}</span>;
    }
    render(<Probe />);
    expect(screen.getByTestId("state")).toHaveTextContent("loading");
    gate.release?.();
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("ready"));
    expect(fakeStore.persist.rehydrate).toHaveBeenCalledTimes(1);
  });

  it("gates AI Builder controls for viewers and uses safe report download names", () => {
    const aiPage = read("src/app/ai-builder/page.tsx");
    expect(aiPage).toContain('hasAccess("analyst")');
    expect(aiPage).toContain("ai-builder-restricted");
    expect(aiPage).toContain("enabled: canInteract");
    expect(aiPage).toContain("enabled: Boolean(activeId) && canInteract");

    const reportViewer = read("src/app/strategy-factory/certification/reports/[name]/page.tsx");
    expect(reportViewer).toContain("sanitizeDownloadFilename");
    expect(reportViewer).toContain("usePersistedStoreHydration");

    const reportsPage = read("src/app/strategy-factory/certification/reports/page.tsx");
    expect(reportsPage).toContain("usePersistedStoreHydration");

    const api = read("src/api/strategy-testing.ts");
    expect(api).toContain("parseContentDispositionFilename");
  });
});
