import { test, expect, type Page } from "@playwright/test";
import fs from "fs";
import path from "path";

/**
 * P2 layout verification at 1920×1080:
 *  - Settings management shell (sticky rail + 2-col card canvas)
 *  - Admin users/roles split table + detail panes
 *  - Marketing 1440px container + fluid section padding
 *  - Docs article 3-column reading layout, docs hub 4-up grid
 *  - Knowledge context column
 *  - Strategy Bank aligned grid rows
 *  - Topbar quick actions + 2-column 780px command palette
 *  - Scaled register-source dialog and activity drawer
 */

const OUT_DIR = path.resolve(process.cwd(), "test-results", "p2-1920");
const slugFor = (r: string) => r.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-") || "root";

async function login(page: Page) {
  const loginId = process.env.E2E_LOGIN_ID;
  const loginPassword = process.env.E2E_LOGIN_PASSWORD;
  if (!loginId || !loginPassword) {
    throw new Error("E2E_LOGIN_ID / E2E_LOGIN_PASSWORD required");
  }
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Login ID", { exact: true }).fill(loginId);
  await page.getByLabel("Password", { exact: true }).fill(loginPassword);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
}

async function gotoApp(page: Page, route: string, wait = 900) {
  const res = await page.goto(route, { waitUntil: "domcontentloaded", timeout: 45_000 }).catch(() => null);
  const status = res?.status() ?? 0;
  expect(status, `${route} HTTP status`).toBeLessThan(500);
  await page.waitForTimeout(wait);
  expect(page.url(), `unexpected redirect for ${route}`).not.toContain("/login?redirect=");
}

async function box(page: Page, selector: string) {
  return page.locator(selector).first().boundingBox();
}

async function commonMetrics(page: Page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const overflowX = Math.max(doc.scrollWidth, document.body.scrollWidth) - window.innerWidth;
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

test.use({ viewport: { width: 1920, height: 1080 } });

test.beforeAll(() => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
});

test("P2 workspace layout at 1920×1080", async ({ page }) => {
  test.setTimeout(300_000);
  const problems: string[] = [];

  // Public marketing page (no login required)
  await gotoApp(page, "/strategy-factory", 1300);
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/strategy-factory: overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/strategy-factory: sub-12px ${common.smallText.slice(0, 3).join("; ")}`);
    const container = await box(page, '[class*="1440px"]');
    if (!container) {
      problems.push("/strategy-factory: no 1440px container found");
    } else if (container.width < 1300 || container.width > 1445) {
      problems.push(`/strategy-factory: container width ${container.width.toFixed(0)}px (expected ~1440)`);
    }
    const toc = page.locator('[data-testid="marketing-toc"]');
    if ((await toc.count()) === 0) {
      problems.push("/strategy-factory: sticky in-page TOC missing at 1920");
    } else {
      if (!(await toc.isVisible())) problems.push("/strategy-factory: sticky TOC hidden at 1920");
      const tocState = await toc.evaluate((el) => ({
        position: getComputedStyle(el).position,
        links: el.querySelectorAll("a[href^='#']").length,
      }));
      if (tocState.position !== "fixed") problems.push(`/strategy-factory: TOC not sticky (${tocState.position})`);
      if (tocState.links < 2) problems.push(`/strategy-factory: TOC has too few sections (${tocState.links})`);
    }
    await page.screenshot({ path: path.join(OUT_DIR, "marketing.png") });
  }

  await login(page);

  // ── Settings ──────────────────────────────────────────────────────────
  await gotoApp(page, "/settings");
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/settings: overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/settings: sub-12px ${common.smallText.slice(0, 3).join("; ")}`);
    const nav = await box(page, '[data-testid="settings-nav"]');
    const cards = await box(page, '[data-testid="settings-cards"]');
    if (!nav || !cards) {
      problems.push("/settings: management shell panes missing");
    } else {
      if (!(nav.x + nav.width <= cards.x + 2)) problems.push("/settings: rail is not left of cards");
      if (nav.width < 200 || nav.width > 300) problems.push(`/settings: rail width ${nav.width.toFixed(0)}px`);
      if (cards.width < 900) problems.push(`/settings: card canvas too narrow (${cards.width.toFixed(0)}px)`);
    }
    const sticky = await page.locator('[data-testid="settings-nav"]').evaluate((el) => getComputedStyle(el).position);
    if (sticky !== "sticky") problems.push(`/settings: section rail is not sticky (${sticky})`);
    const firstRowTops = await page
      .locator('[data-testid="settings-cards"] > *')
      .evaluateAll((els) => els.slice(0, 2).map((el) => Math.round(el.getBoundingClientRect().top)));
    if (firstRowTops.length === 2 && Math.abs(firstRowTops[0] - firstRowTops[1]) > 4) {
      problems.push(`/settings: first two cards should share a row (${firstRowTops.join(", ")})`);
    }
    if ((await page.locator('a[href="#settings-api"]').count()) === 0) {
      problems.push("/settings: rail link to API & Connectivity missing");
    } else {
      const initialActive = await page.locator('[data-testid="settings-nav-link"][data-active="true"]').count();
      if (initialActive !== 1) problems.push(`/settings: expected one active rail link, got ${initialActive}`);
      await page.locator('a[href="#settings-api"]').click();
      await page.waitForTimeout(500);
      const activeHref = await page
        .locator('[data-testid="settings-nav-link"][data-active="true"]')
        .first()
        .getAttribute("href")
        .catch(() => null);
      if (activeHref !== "#settings-api") problems.push(`/settings: scroll-spy active link ${activeHref} (expected #settings-api)`);
    }
    await page.screenshot({ path: path.join(OUT_DIR, "settings.png") });
  }

  // ── Admin users ───────────────────────────────────────────────────────
  await gotoApp(page, "/admin/users", 1400);
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/admin/users: overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/admin/users: sub-12px ${common.smallText.slice(0, 3).join("; ")}`);
    const table = await box(page, '[data-testid="admin-users-split"] [data-zone="table"]');
    const detail = await box(page, '[data-testid="admin-user-detail"]');
    if (!table || !detail) {
      problems.push("/admin/users: split panes missing");
    } else {
      if (!(table.x + table.width <= detail.x + 2)) problems.push("/admin/users: detail pane is not right of table");
      if (table.width < 850) problems.push(`/admin/users: table pane too narrow (${table.width.toFixed(0)}px)`);
      if (detail.width < 320 || detail.width > 420) problems.push(`/admin/users: detail width ${detail.width.toFixed(0)}px`);
    }
    const rows = page.locator('[data-testid="admin-users-split"] tbody tr');
    if ((await rows.count()) > 0) {
      await rows.first().click();
      await page.waitForTimeout(150);
      const text = await page.locator('[data-testid="admin-user-detail"]').innerText();
      if (!/Selected user/i.test(text)) problems.push("/admin/users: detail pane not populated on row click");
    }
    if ((await page.locator('[data-testid="admin-users-split"] [data-table-scroll="viewport"]').count()) === 0) {
      problems.push("/admin/users: table is not viewport-sized");
    }
    await page.screenshot({ path: path.join(OUT_DIR, "admin-users.png") });
  }

  // ── Admin roles ───────────────────────────────────────────────────────
  await gotoApp(page, "/admin/roles", 1200);
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/admin/roles: overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/admin/roles: sub-12px ${common.smallText.slice(0, 3).join("; ")}`);
    const list = await box(page, '[data-testid="admin-roles-split"] [data-zone="list"]');
    const detail = await box(page, '[data-testid="admin-role-detail"]');
    if (!list || !detail) {
      problems.push("/admin/roles: split panes missing");
    } else {
      if (!(list.x + list.width <= detail.x + 2)) problems.push("/admin/roles: detail pane is not right of list");
      if (detail.width < 320 || detail.width > 420) problems.push(`/admin/roles: detail width ${detail.width.toFixed(0)}px`);
    }
    const cards = page.locator('[data-testid="admin-role-card"]');
    if ((await cards.count()) > 1) {
      const columns = await cards.first().evaluate((el) => {
        const parent = el.parentElement;
        if (!parent) return 0;
        const cs = getComputedStyle(parent);
        return cs.display === "grid" ? cs.gridTemplateColumns.split(" ").filter(Boolean).length : 0;
      });
      if (columns < 2) problems.push(`/admin/roles: role cards should use ≥2 columns (got ${columns})`);
      await cards.first().click();
      await page.waitForTimeout(120);
      const text = await page.locator('[data-testid="admin-role-detail"]').innerText();
      if (!/Selected role/i.test(text)) problems.push("/admin/roles: detail pane not populated on card click");
    }
    await page.getByRole("button", { name: /\+ Add Role/ }).click();
    await page.waitForTimeout(200);
    if ((await page.locator('[data-testid="admin-role-detail"] input').count()) < 2) {
      problems.push("/admin/roles: create form did not open in the detail pane");
    }
    await page.screenshot({ path: path.join(OUT_DIR, "admin-roles.png") });
  }

  // ── Docs article: 3-column reading layout ─────────────────────────────
  await gotoApp(page, "/docs/builder-overview", 900);
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/docs article: overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/docs article: sub-12px ${common.smallText.slice(0, 3).join("; ")}`);
    const nav = await box(page, '[data-testid="docs-article-layout"] [data-zone="nav"]');
    const article = await box(page, '[data-testid="docs-article"]');
    const aside = await box(page, '[data-testid="docs-article-layout"] [data-zone="aside"]');
    if (!nav || !article || !aside) {
      problems.push("/docs article: 3-column reading layout zones missing");
    } else {
      if (!(nav.x + nav.width <= article.x + 2)) problems.push("/docs article: nav is not left of article");
      if (!(article.x + article.width <= aside.x + 2)) problems.push("/docs article: aside is not right of article");
      if (article.width < 600 || article.width > 860) problems.push(`/docs article: article width ${article.width.toFixed(0)}px (expected ~820)`);
      if (nav.width < 210 || nav.width > 290) problems.push(`/docs article: nav width ${nav.width.toFixed(0)}px`);
      if (aside.width < 210 || aside.width > 290) problems.push(`/docs article: aside width ${aside.width.toFixed(0)}px`);
    }
    const tocLinks = await page.locator('[data-testid="docs-toc"] nav a').count();
    const sections = await page.locator('[data-testid="docs-article"] section').count();
    if (sections < 2) problems.push(`/docs article: expected ≥2 sections, got ${sections}`);
    if (tocLinks !== sections) problems.push(`/docs article: TOC links (${tocLinks}) != sections (${sections})`);
    if ((await page.locator("#doc-section-1").count()) === 0) problems.push("/docs article: section anchor missing");
    await page.screenshot({ path: path.join(OUT_DIR, "docs-article.png") });
  }

  // ── Docs hub: 4-up grid ───────────────────────────────────────────────
  await gotoApp(page, "/docs", 800);
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/docs hub: overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/docs hub: sub-12px ${common.smallText.slice(0, 3).join("; ")}`);
    const grid = page.locator('[data-testid="docs-category-grid"] > div').first();
    if ((await grid.count()) > 0) {
      const tracks = await grid.evaluate((el) => {
        const cs = getComputedStyle(el);
        return cs.display === "grid" ? cs.gridTemplateColumns.split(" ").filter(Boolean).length : 0;
      });
      if (tracks < 4) problems.push(`/docs hub: category grid should use 4 columns at 1920 (got ${tracks})`);
    } else {
      problems.push("/docs hub: category grid not found");
    }
    await page.screenshot({ path: path.join(OUT_DIR, "docs-hub.png") });
  }

  // ── Knowledge: context column ─────────────────────────────────────────
  await gotoApp(page, "/knowledge", 1400);
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/knowledge: overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/knowledge: sub-12px ${common.smallText.slice(0, 3).join("; ")}`);
    const panel = await box(page, '[data-testid="knowledge-context-panel"]');
    if (!panel) {
      problems.push("/knowledge: context panel not visible at 1920");
    } else {
      if (panel.width < 240 || panel.width > 280) problems.push(`/knowledge: context width ${panel.width.toFixed(0)}px`);
      if (panel.x < 1400) problems.push(`/knowledge: context panel is not on the right edge (x=${panel.x.toFixed(0)})`);
      if (panel.x + panel.width > 1920) problems.push("/knowledge: context panel overflows viewport");
    }
    await page.screenshot({ path: path.join(OUT_DIR, "knowledge.png") });
  }

  // ── Strategy Bank aligned rows ────────────────────────────────────────
  await gotoApp(page, "/strategies", 1300);
  {
    const common = await commonMetrics(page);
    if (common.overflowX > 1) problems.push(`/strategies: overflow ${common.overflowX}px`);
    if (common.smallText.length) problems.push(`/strategies: sub-12px ${common.smallText.slice(0, 3).join("; ")}`);
    const row = page.locator('[data-testid="strategy-row"]').first();
    if ((await row.count()) === 0) {
      problems.push("/strategies: no strategy rows found (seed data expected)");
    } else {
      const info = await row.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { display: cs.display, tracks: cs.gridTemplateColumns.split(" ").filter(Boolean).length };
      });
      if (info.display !== "grid" || info.tracks < 5) {
        problems.push(`/strategies: row should be a 5-track grid (display=${info.display}, tracks=${info.tracks})`);
      }
    }

    // Topbar quick actions + command palette scale
    const quick = await box(page, '[data-testid="topbar-quick-actions"]');
    if (!quick || quick.width < 240) {
      problems.push(`/strategies: topbar quick actions missing/narrow (${quick?.width ?? 0})`);
    }
    await page.getByRole("button", { name: "Search or jump to a page" }).click();
    await page.waitForTimeout(250);
    const palette = await box(page, '[data-testid="command-palette"]');
    if (!palette) {
      problems.push("/strategies: command palette did not open");
    } else {
      if (palette.width < 730) problems.push(`command palette width ${palette.width.toFixed(0)}px (expected ≥740)`);
      const tracks = await page.locator('[data-testid="command-palette"] .grid').first().evaluate((el) => {
        const cs = getComputedStyle(el);
        return cs.display === "grid" ? cs.gridTemplateColumns.split(" ").filter(Boolean).length : 0;
      });
      if (tracks < 2) problems.push(`command palette results should use 2 columns at 1920 (got ${tracks})`);
      await page.screenshot({ path: path.join(OUT_DIR, "command-palette.png") });
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    // Activity drawer scale
    const activityBtn = page.locator('[data-testid="strategy-row"] button[title="View activity"]').first();
    if ((await activityBtn.count()) > 0) {
      await activityBtn.click();
      await page.waitForTimeout(400);
      const drawer = await box(page, '[role="dialog"][aria-label^="Activity for"]');
      if (!drawer) {
        problems.push("/strategies: activity drawer did not open");
      } else if (drawer.width < 500) {
        problems.push(`/strategies: activity drawer width ${drawer.width.toFixed(0)}px (expected ≥520)`);
      }
    }
    await page.screenshot({ path: path.join(OUT_DIR, "strategies.png") });
  }

  // ── Wide dialog scale: Register source ────────────────────────────────
  await gotoApp(page, "/external-sources", 1300);
  {
    const btn = page.getByRole("button", { name: /Register source/ }).first();
    if ((await btn.count()) > 0) {
      await btn.click();
      await page.waitForTimeout(350);
      const dialog = await box(page, '[role="dialog"][aria-labelledby="source-dialog-title"]');
      if (!dialog) {
        problems.push("/external-sources: register source dialog did not open");
      } else if (dialog.width < 780) {
        problems.push(`/external-sources: register dialog width ${dialog.width.toFixed(0)}px (expected ≥800)`);
      }
      await page.screenshot({ path: path.join(OUT_DIR, "source-dialog.png") });
    }
  }

  expect(problems, `P2 1920×1080 layout problems:\n${problems.join("\n")}`).toEqual([]);
});
