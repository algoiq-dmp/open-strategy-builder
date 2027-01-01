import { test, expect, type Page } from "@playwright/test";
import fs from "fs";
import path from "path";

/**
 * P1 layout verification at 1920×1080.
 *
 * Covers the P1 high-visibility surfaces:
 *  - Dashboard command deck (6 KPI tiles in one row, 8/4 two-column body,
 *    aligned grid preview rows, 4-up workflow strip);
 *  - fluid KPI strips on Readiness (6), Testing (8) and External Sources (4);
 *  - viewport-height scrolled tables (Readiness, Testing, External Sources,
 *    Rule Templates);
 *  - Rule Templates 3-zone workbench (rail + table + context);
 *  - AI Builder 3-zone full-height workbench;
 *  - Builder context panel, sticky action bar and sticky step nav.
 */

const OUT_DIR = path.resolve(process.cwd(), "test-results", "p1-1920");

function slugFor(route: string): string {
  return route.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-") || "root";
}

async function login(page: Page) {
  const loginId = process.env.E2E_LOGIN_ID;
  const loginPassword = process.env.E2E_LOGIN_PASSWORD;
  if (!loginId || !loginPassword) {
    throw new Error("E2E_LOGIN_ID / E2E_LOGIN_PASSWORD are required for P1 1920×1080 checks");
  }
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Login ID", { exact: true }).fill(loginId);
  await page.getByLabel("Password", { exact: true }).fill(loginPassword);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
}

async function gotoApp(page: Page, route: string) {
  const response = await page.goto(route, { waitUntil: "domcontentloaded", timeout: 45_000 }).catch(() => null);
  const status = response?.status() ?? 0;
  expect(status, `${route} HTTP status`).toBeLessThan(500);
  await page.waitForTimeout(1100);
  expect(page.url(), `unexpected login redirect for ${route}`).not.toContain("/login?redirect=");
}

async function commonMetrics(page: Page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const doc = document.documentElement;
    const overflowX = Math.max(doc.scrollWidth, document.body.scrollWidth) - vw;
    const smallText: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    let node: Node | null = walker.nextNode();
    while (node) {
      const text = (node.textContent || "").trim();
      const el = node.parentElement;
      if (text.length >= 2 && el && !seen.has(el)) {
        seen.add(el);
        const tag = el.tagName.toLowerCase();
        const decorative = Boolean(el.closest('[role="img"], [aria-hidden="true"], svg, .sr-only'));
        if (!decorative && !["script", "style", "noscript", "svg", "path"].includes(tag)) {
          const cs = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          const visible =
            cs.display !== "none" &&
            cs.visibility !== "hidden" &&
            parseFloat(cs.opacity || "1") > 0 &&
            rect.width > 0 &&
            rect.height > 0;
          const size = parseFloat(cs.fontSize);
          if (visible && Number.isFinite(size) && size < 12) {
            smallText.push(`${size.toFixed(2)}px <${tag}> "${text.slice(0, 40)}"`);
          }
        }
      }
      node = walker.nextNode();
    }
    return { overflowX, smallText };
  });
}

async function box(page: Page, selector: string) {
  return page.locator(selector).first().boundingBox();
}

async function assertSameRow(page: Page, selector: string, label: string) {
  const tops = await page.locator(selector).evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().top)),
  );
  expect(tops.length, `${label} count`).toBeGreaterThan(0);
  const min = Math.min(...tops);
  const max = Math.max(...tops);
  expect(max - min, `${label} should share one row at 1920 (tops: ${tops.join(", ")})`).toBeLessThanOrEqual(4);
  return tops;
}

test.use({ viewport: { width: 1920, height: 1080 } });

test.beforeAll(() => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

test("P1 workspace layout at 1920×1080", async ({ page }) => {
  test.setTimeout(240_000);
  await login(page);

  const problems: string[] = [];

  // ── Dashboard command deck ────────────────────────────────────────────
  await gotoApp(page, "/dashboard");
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/dashboard: horizontal overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/dashboard: sub-12px text ${common.smallText.slice(0, 3).join("; ")}`);

    const tileCount = await page.locator('[data-testid="dashboard-kpi-tile"]').count();
    if (tileCount !== 6) problems.push(`/dashboard: expected 6 KPI tiles, got ${tileCount}`);
    await assertSameRow(page, '[data-testid="dashboard-kpi-tile"]', "dashboard KPI tiles").catch((e) =>
      problems.push(`/dashboard: ${e.message}`),
    );

    const strip = await box(page, '[data-testid="dashboard-kpi-strip"]');
    const container = await box(page, "[data-page-container]");
    if (strip && container && strip.width / (container.width - 48) < 0.95) {
      problems.push(`/dashboard: KPI strip only uses ${(strip.width / (container.width - 48) * 100).toFixed(1)}% of width`);
    }

    const bank = await box(page, '[data-testid="dashboard-bank-panel"]');
    const readiness = await box(page, '[data-testid="dashboard-readiness-panel"]');
    if (!bank || !readiness) {
      problems.push("/dashboard: deck panels missing");
    } else {
      if (!(bank.x + bank.width <= readiness.x + 2)) {
        problems.push("/dashboard: bank and readiness panels are not side by side");
      }
      if (!(bank.width > readiness.width)) {
        problems.push(`/dashboard: expected wider bank panel (${bank.width.toFixed(0)} vs ${readiness.width.toFixed(0)})`);
      }
      if (Math.abs(bank.y - readiness.y) > 4) {
        problems.push("/dashboard: deck panels do not start on the same row");
      }
    }

    const workflow = await box(page, '[data-testid="dashboard-workflow-strip"]');
    if (bank && workflow && workflow.y < bank.y + bank.height) {
      problems.push("/dashboard: workflow strip should sit below the main deck");
    }
    const workflowCards = await page.locator('[data-testid="dashboard-workflow-strip"] > section').count();
    if (workflowCards !== 4) problems.push(`/dashboard: expected 4 workflow cards, got ${workflowCards}`);
    await assertSameRow(page, '[data-testid="dashboard-workflow-strip"] > section', "dashboard workflow cards").catch((e) =>
      problems.push(`/dashboard: ${e.message}`),
    );

    const previewRows = page.locator('[data-testid="bank-preview-row"]');
    const rowCount = await previewRows.count();
    if (rowCount > 12) problems.push(`/dashboard: bank preview shows ${rowCount} rows (max 12)`);
    if (rowCount > 0) {
      const gridTracks = await previewRows.first().evaluate((el) => {
        const cs = getComputedStyle(el);
        return cs.display === "grid" ? cs.gridTemplateColumns.split(" ").filter(Boolean).length : 0;
      });
      if (gridTracks < 5) problems.push(`/dashboard: preview rows should align in a 5-column grid (got ${gridTracks})`);
    }

    await page.screenshot({ path: path.join(OUT_DIR, `${slugFor("/dashboard")}.png`) });
  }

  // ── Readiness: 6 fluid KPI tiles + viewport table ─────────────────────
  await gotoApp(page, "/readiness");
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/readiness: horizontal overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/readiness: sub-12px text ${common.smallText.slice(0, 3).join("; ")}`);
    const tiles = await page.locator('[data-testid="readiness-kpi-tile"]').count();
    if (tiles !== 6) problems.push(`/readiness: expected 6 KPI tiles, got ${tiles}`);
    await assertSameRow(page, '[data-testid="readiness-kpi-tile"]', "readiness KPI tiles").catch((e) =>
      problems.push(`/readiness: ${e.message}`),
    );
    const table = await box(page, '[data-testid="readiness-table-scroll"]');
    if (!table || table.height < 400) problems.push(`/readiness: table scroll height too short (${table?.height ?? 0})`);
    const sticky = await page
      .locator('[data-testid="readiness-table-scroll"] thead')
      .evaluate((el) => getComputedStyle(el).position)
      .catch(() => "");
    if (sticky !== "sticky") problems.push(`/readiness: table header is not sticky (${sticky})`);
    await page.screenshot({ path: path.join(OUT_DIR, `${slugFor("/readiness")}.png`) });
  }

  // ── Testing: 8 dense KPI tiles in one row + viewport table ───────────
  await gotoApp(page, "/testing");
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/testing: horizontal overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/testing: sub-12px text ${common.smallText.slice(0, 3).join("; ")}`);
    const tiles = await page.locator('[data-testid="testing-kpi-tile"]').count();
    if (tiles !== 8) problems.push(`/testing: expected 8 KPI tiles, got ${tiles}`);
    await assertSameRow(page, '[data-testid="testing-kpi-tile"]', "testing KPI tiles").catch((e) =>
      problems.push(`/testing: ${e.message}`),
    );
    const table = await box(page, '[data-testid="testing-table-scroll"]');
    if (!table || table.height < 400) problems.push(`/testing: table scroll height too short (${table?.height ?? 0})`);
    await page.screenshot({ path: path.join(OUT_DIR, `${slugFor("/testing")}.png`) });
  }

  // ── External Sources: 4 KPI tiles + DataTable viewport scroll ─────────
  await gotoApp(page, "/external-sources");
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/external-sources: horizontal overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/external-sources: sub-12px text ${common.smallText.slice(0, 3).join("; ")}`);
    const tiles = await page.locator('[data-testid="sources-kpi-tile"]').count();
    if (tiles !== 4) problems.push(`/external-sources: expected 4 KPI tiles, got ${tiles}`);
    await assertSameRow(page, '[data-testid="sources-kpi-tile"]', "sources KPI tiles").catch((e) =>
      problems.push(`/external-sources: ${e.message}`),
    );
    const scroll = page.locator('[data-table-scroll="viewport"]').first();
    if (!(await scroll.count())) problems.push("/external-sources: missing viewport DataTable");
    const density = page.locator('[data-testid="table-density-toggle"]').first();
    if (!(await density.count())) problems.push("/external-sources: missing density toggle");
    await page.screenshot({ path: path.join(OUT_DIR, `${slugFor("/external-sources")}.png`) });
  }

  // ── Rule Templates: 3-zone workbench ──────────────────────────────────
  await gotoApp(page, "/rule-templates");
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/rule-templates: horizontal overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/rule-templates: sub-12px text ${common.smallText.slice(0, 3).join("; ")}`);
    const rail = await box(page, '[data-zone="rail"]');
    const main = await box(page, '[data-zone="main"]');
    const context = await box(page, '[data-zone="context"]');
    if (!rail || !main || !context) {
      problems.push("/rule-templates: 3-zone workbench panes missing");
    } else {
      if (!(rail.x + rail.width <= main.x + 2)) problems.push("/rule-templates: rail is not left of main");
      if (!(main.x + main.width <= context.x + 2)) problems.push("/rule-templates: context is not right of main");
      if (Math.abs(rail.y - main.y) > 4 || Math.abs(main.y - context.y) > 4) {
        problems.push("/rule-templates: workbench panes do not start on the same row");
      }
      if (context.width < 300) problems.push(`/rule-templates: context pane too narrow (${context.width.toFixed(0)}px)`);
      if (main.width < 600) problems.push(`/rule-templates: table pane too narrow (${main.width.toFixed(0)}px)`);
    }
    const scroll = page.locator('[data-zone="main"] [data-table-scroll="viewport"]');
    if (!(await scroll.count())) problems.push("/rule-templates: table is not viewport-sized");
    const rows = page.locator('[data-zone="main"] tbody tr');
    if ((await rows.count()) > 0) {
      await rows.first().click();
      await page.waitForTimeout(150);
      const paneText = await page.locator('[data-testid="template-detail-pane"]').innerText();
      if (!/Selected template/i.test(paneText)) problems.push("/rule-templates: selecting a row did not populate context pane");
    }
    await page.screenshot({ path: path.join(OUT_DIR, `${slugFor("/rule-templates")}.png`) });
  }

  // ── AI Builder: 3 zones + full-height workbench ───────────────────────
  await gotoApp(page, "/ai-builder");
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/ai-builder: horizontal overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/ai-builder: sub-12px text ${common.smallText.slice(0, 3).join("; ")}`);
    const sessions = await box(page, '[data-zone="sessions"]');
    const chat = await box(page, '[data-zone="chat"]');
    const preview = await box(page, '[data-zone="preview"]');
    if (!sessions || !chat || !preview) {
      problems.push("/ai-builder: 3-zone workbench panes missing");
    } else {
      if (!(sessions.x + sessions.width <= chat.x + 2)) problems.push("/ai-builder: sessions rail is not left of chat");
      if (!(chat.x + chat.width <= preview.x + 2)) problems.push("/ai-builder: preview pane is not right of chat");
      if (Math.abs(sessions.y - chat.y) > 4 || Math.abs(chat.y - preview.y) > 4) {
        problems.push("/ai-builder: workbench panes do not start on the same row");
      }
      if (sessions.width < 240) problems.push(`/ai-builder: sessions rail too narrow (${sessions.width.toFixed(0)}px)`);
      if (preview.width < 420) problems.push(`/ai-builder: preview pane too narrow (${preview.width.toFixed(0)}px)`);
      if (preview.y + preview.height > 1080 + 2) {
        problems.push(`/ai-builder: preview pane extends below viewport (${(preview.y + preview.height).toFixed(0)}px)`);
      }
      if (chat.height < 420) {
        problems.push(`/ai-builder: chat zone too short (${chat.height.toFixed(0)}px)`);
      }
    }
    await page.screenshot({ path: path.join(OUT_DIR, `${slugFor("/ai-builder")}.png`) });
  }

  // ── Builder: context panel + sticky chrome ────────────────────────────
  await gotoApp(page, "/builder");
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/builder: horizontal overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/builder: sub-12px text ${common.smallText.slice(0, 3).join("; ")}`);
    const context = box(page, '[data-testid="builder-context-panel"]');
    const contextBox = await context;
    if (!contextBox || contextBox.width < 320) {
      problems.push(`/builder: context panel not visible/wider than 320px (${contextBox?.width ?? 0})`);
    } else if (contextBox.y + contextBox.height > 1080 + 2) {
      problems.push(`/builder: context panel exceeds viewport height (${(contextBox.y + contextBox.height).toFixed(0)}px)`);
    }
    const actionBar = page.locator('[data-testid="builder-action-bar"]');
    if (!(await actionBar.count())) {
      problems.push("/builder: sticky action bar missing");
    } else {
      const pos = await actionBar.evaluate((el) => getComputedStyle(el).position);
      if (pos !== "sticky") problems.push(`/builder: action bar is not sticky (${pos})`);
    }
    const nav = page.locator('[data-testid="builder-step-nav"]');
    if (!(await nav.count())) {
      problems.push("/builder: step nav missing");
    } else {
      const pos = await nav.evaluate((el) => getComputedStyle(el).position);
      if (pos !== "sticky") problems.push(`/builder: step nav is not sticky (${pos})`);
    }
    if (contextBox) {
      const sidebar = await box(page, ".w-72");
      if (sidebar && contextBox.x <= sidebar.x + sidebar.width) {
        problems.push("/builder: context panel should sit right of the wizard sidebar");
      }
    }
    await page.screenshot({ path: path.join(OUT_DIR, `${slugFor("/builder")}.png`) });
  }

  expect(problems, `P1 1920×1080 layout problems:\n${problems.join("\n")}`).toEqual([]);
});
