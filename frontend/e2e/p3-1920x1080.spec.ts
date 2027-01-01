import { test, expect, type Page } from "@playwright/test";
import fs from "fs";
import path from "path";

/**
 * P3 verification at 1920×1080:
 *  - density preference (compact / comfortable / presentation) + 12px floor
 *  - focus mode (hide chrome, full width, exit button / Esc / shortcut)
 *  - accessibility audit: contrast, accessible names, focus-visible outline,
 *    skip link, reduced-motion support.
 */

const OUT_DIR = path.resolve(process.cwd(), "test-results", "p3-1920");

const AUDIT_ROUTES = [
  "/dashboard",
  "/strategies",
  "/readiness",
  "/settings",
  "/builder",
  "/ai-builder",
  "/docs/builder-overview",
  "/knowledge",
  "/rule-templates",
  "/external-sources",
  "/testing",
  "/admin/users",
  "/admin/roles",
];

async function login(page: Page) {
  const loginId = process.env.E2E_LOGIN_ID;
  const loginPassword = process.env.E2E_LOGIN_PASSWORD;
  if (!loginId || !loginPassword) throw new Error("E2E_LOGIN_ID / E2E_LOGIN_PASSWORD required");
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Login ID", { exact: true }).fill(loginId);
  await page.getByLabel("Password", { exact: true }).fill(loginPassword);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
}

async function gotoApp(page: Page, route: string, wait = 900) {
  const res = await page.goto(route, { waitUntil: "domcontentloaded", timeout: 45_000 }).catch(() => null);
  expect(res?.status() ?? 0, `${route} HTTP status`).toBeLessThan(500);
  await page.waitForTimeout(wait);
}

test.use({ viewport: { width: 1920, height: 1080 } });

test.beforeAll(() => fs.mkdirSync(OUT_DIR, { recursive: true }));

test("P3 density, focus mode and accessibility at 1920×1080", async ({ page }) => {
  test.setTimeout(300_000);
  await login(page);
  const problems: string[] = [];

  // ── Density preference ────────────────────────────────────────────────
  await gotoApp(page, "/settings");
  {
    const select = page.locator('[data-testid="density-select"]');
    if ((await select.count()) === 0) {
      problems.push("/settings: density selector missing");
    } else {
      await select.selectOption("compact");
      await page.waitForTimeout(250);
      const compact = await page.evaluate(() => {
        const container = document.querySelector<HTMLElement>("[data-page-container]");
        const small: number[] = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let n: Node | null = walker.nextNode();
        while (n) {
          const t = (n.textContent || "").trim();
          const el = n.parentElement;
          if (t.length >= 2 && el && !el.closest('[role="img"], [aria-hidden="true"], svg, .sr-only')) {
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            if (cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0) {
              const size = parseFloat(cs.fontSize);
              if (Number.isFinite(size) && size < 12) small.push(size);
            }
          }
          n = walker.nextNode();
        }
        return {
          density: document.documentElement.getAttribute("data-density"),
          paddingLeft: container ? parseFloat(getComputedStyle(container).paddingLeft) : -1,
          rootFont: parseFloat(getComputedStyle(document.documentElement).fontSize),
          small: small.length,
          overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
        };
      });
      if (compact.density !== "compact") problems.push(`density: expected compact, got ${compact.density}`);
      if (compact.paddingLeft >= 24) problems.push(`density compact: page padding not reduced (${compact.paddingLeft}px)`);
      if (compact.small > 0) problems.push(`density compact: ${compact.small} text nodes below 12px`);
      if (compact.overflow > 1) problems.push(`density compact: overflow ${compact.overflow}px`);
      await page.screenshot({ path: path.join(OUT_DIR, "density-compact.png") });

      await select.selectOption("presentation");
      await page.waitForTimeout(250);
      const presentation = await page.evaluate(() => {
        const container = document.querySelector<HTMLElement>("[data-page-container]");
        const small: number[] = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let n: Node | null = walker.nextNode();
        while (n) {
          const t = (n.textContent || "").trim();
          const el = n.parentElement;
          if (t.length >= 2 && el && !el.closest('[role="img"], [aria-hidden="true"], svg, .sr-only')) {
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            if (cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0) {
              const size = parseFloat(cs.fontSize);
              if (Number.isFinite(size) && size < 12) small.push(size);
            }
          }
          n = walker.nextNode();
        }
        return {
          density: document.documentElement.getAttribute("data-density"),
          paddingLeft: container ? parseFloat(getComputedStyle(container).paddingLeft) : -1,
          rootFont: parseFloat(getComputedStyle(document.documentElement).fontSize),
          small: small.length,
          overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
        };
      });
      if (presentation.density !== "presentation") problems.push(`density: expected presentation, got ${presentation.density}`);
      if (presentation.rootFont < 18.5) problems.push(`density presentation: root font ${presentation.rootFont}px (expected 19px)`);
      if (presentation.paddingLeft < 26) problems.push(`density presentation: page padding ${presentation.paddingLeft}px`);
      if (presentation.small > 0) problems.push(`density presentation: ${presentation.small} text nodes below 12px`);
      if (presentation.overflow > 1) problems.push(`density presentation: overflow ${presentation.overflow}px`);
      await page.screenshot({ path: path.join(OUT_DIR, "density-presentation.png") });

      await select.selectOption("comfortable");
      await page.waitForTimeout(200);
    }
  }

  // ── Focus mode ────────────────────────────────────────────────────────
  await gotoApp(page, "/dashboard");
  {
    const toggle = page.locator('[data-testid="focus-mode-toggle"]');
    if ((await toggle.count()) === 0) {
      problems.push("/dashboard: focus mode toggle missing in topbar");
    } else {
      await toggle.click();
      await page.waitForTimeout(350);
      const state = await page.evaluate(() => {
        const sidebar = document.querySelector<HTMLElement>(".app-sidebar");
        const topbar = document.querySelector<HTMLElement>(".app-topbar");
        const main = document.querySelector<HTMLElement>("main#main");
        return {
          focus: document.documentElement.getAttribute("data-focus-mode"),
          sidebarDisplay: sidebar ? getComputedStyle(sidebar).display : null,
          topbarDisplay: topbar ? getComputedStyle(topbar).display : null,
          mainPaddingLeft: main ? parseFloat(getComputedStyle(main).paddingLeft) : -1,
          mainPaddingTop: main ? parseFloat(getComputedStyle(main).paddingTop) : -1,
          exitVisible: Boolean(document.querySelector('[data-testid="focus-mode-exit"]')),
        };
      });
      if (state.focus !== "true") problems.push("focus mode: html attribute not set");
      if (state.sidebarDisplay !== "none") problems.push(`focus mode: sidebar visible (${state.sidebarDisplay})`);
      if (state.topbarDisplay !== "none") problems.push(`focus mode: topbar visible (${state.topbarDisplay})`);
      if (state.mainPaddingLeft !== 0) problems.push(`focus mode: main padding-left ${state.mainPaddingLeft}px`);
      if (state.mainPaddingTop !== 0) problems.push(`focus mode: main padding-top ${state.mainPaddingTop}px`);
      if (!state.exitVisible) problems.push("focus mode: exit button missing");
      await page.screenshot({ path: path.join(OUT_DIR, "focus-mode.png") });

      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      const exited = await page.evaluate(() => ({
        focus: document.documentElement.getAttribute("data-focus-mode"),
        topbar: document.querySelector<HTMLElement>(".app-topbar")?.getBoundingClientRect().width ?? 0,
      }));
      if (exited.focus !== "false") problems.push("focus mode: Escape did not exit");
      if (exited.topbar < 1) problems.push("focus mode: topbar not restored after exit");
    }
  }

  // ── Accessibility: skip link, focus-visible, reduced motion ───────────
  {
    await gotoApp(page, "/dashboard");
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      window.scrollTo(0, 0);
    });
    await page.keyboard.press("Tab");
    const skip = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement | null;
      const link = document.querySelector<HTMLAnchorElement>('a[href^="#main"]');
      const cs = active ? getComputedStyle(active) : null;
      return {
        hasSkip: Boolean(link),
        targetExists: link ? Boolean(document.querySelector(link.getAttribute("href") || "")) : false,
        focusedText: (active?.textContent || "").trim().slice(0, 40),
        focusedTag: active?.tagName || "",
        visible: active ? active.getBoundingClientRect().width > 1 : false,
        outlineWidth: cs ? parseFloat(cs.outlineWidth) : 0,
      };
    });
    if (!skip.hasSkip) problems.push("a11y: skip link missing");
    if (!skip.targetExists) problems.push("a11y: skip link target missing");
    if (!/Skip to main content/i.test(skip.focusedText)) problems.push(`a11y: first Tab did not focus skip link (got ${skip.focusedTag} "${skip.focusedText}")`);
    if (!skip.visible) problems.push("a11y: focused skip link is not visible");
    if (skip.outlineWidth < 2) problems.push(`a11y: focused skip link outline ${skip.outlineWidth}px`);

    await page.keyboard.press("Tab");
    await page.waitForTimeout(120);
    const focusState = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      return {
        tag: el.tagName,
        name: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30),
        outlineWidth: parseFloat(cs.outlineWidth),
        outlineStyle: cs.outlineStyle,
        boxShadow: cs.boxShadow,
      };
    });
    if (focusState && focusState.outlineWidth < 2 && focusState.boxShadow === "none") {
      problems.push(`a11y: focused ${focusState.tag} "${focusState.name}" has no visible outline`);
    }

    const reducedMotion = await page.evaluate(() => {
      for (const sheet of Array.from(document.styleSheets)) {
        let rules: CSSRuleList;
        try { rules = sheet.cssRules; } catch { continue; }
        for (const rule of Array.from(rules)) {
          if (rule instanceof CSSMediaRule && rule.conditionText.includes("prefers-reduced-motion")) return true;
        }
      }
      return false;
    });
    if (!reducedMotion) problems.push("a11y: prefers-reduced-motion CSS rule missing");
  }

  // ── Contrast + accessible-name audit on operational routes ────────────
  for (const route of AUDIT_ROUTES) {
    await gotoApp(page, route, route === "/builder" || route === "/ai-builder" ? 1500 : 900);
    const audit = await page.evaluate(() => {
      type RGBA = [number, number, number, number];
      const parse = (value: string): RGBA | null => {
        const m = value.match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const parts = m[1].split(",").map((x) => parseFloat(x.trim()));
        return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
      };
      const over = (top: RGBA, bottom: RGBA): RGBA => {
        const a = top[3];
        return [
          top[0] * a + bottom[0] * (1 - a),
          top[1] * a + bottom[1] * (1 - a),
          top[2] * a + bottom[2] * (1 - a),
          1,
        ];
      };
      const lum = (c: RGBA) => {
        const v = c.slice(0, 3).map((x) => {
          const s = x / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
      };
      const ratio = (a: RGBA, b: RGBA) => {
        const l1 = lum(a);
        const l2 = lum(b);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };
      const effectiveBackground = (el: Element): RGBA | null => {
        const chain: Element[] = [];
        let node: Element | null = el;
        while (node) {
          chain.unshift(node);
          node = node.parentElement;
        }
        let bg: RGBA = [255, 255, 255, 1];
        let started = false;
        for (const item of chain) {
          const cs = getComputedStyle(item);
          if (cs.backgroundImage && cs.backgroundImage !== "none") return null;
          const parsed = parse(cs.backgroundColor);
          if (parsed && parsed[3] > 0) {
            if (!started) {
              bg = parsed[3] >= 0.99 ? [parsed[0], parsed[1], parsed[2], 1] : over(parsed, bg);
              started = parsed[3] >= 0.99;
            } else {
              bg = over(parsed, bg);
            }
          }
        }
        return bg;
      };

      const contrastFailures: string[] = [];
      const nameFailures: string[] = [];
      const seen = new Set<Element>();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n: Node | null = walker.nextNode();
      while (n) {
        const text = (n.textContent || "").trim();
        const el = n.parentElement;
        if (text.length >= 2 && el && !seen.has(el)) {
          seen.add(el);
          const tag = el.tagName.toLowerCase();
          const decorative = Boolean(el.closest('[role="img"], [aria-hidden="true"], svg, .sr-only'));
          if (!decorative && !["script", "style", "noscript"].includes(tag)) {
            const cs = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            const visible =
              cs.display !== "none" &&
              cs.visibility !== "hidden" &&
              parseFloat(cs.opacity || "1") > 0.05 &&
              rect.width > 0 &&
              rect.height > 0;
            if (visible) {
              const fg = parse(cs.color);
              const bg = effectiveBackground(el);
              if (fg && bg) {
                const blendedFg = fg[3] < 1 ? over(fg, bg) : fg;
                const r = ratio(blendedFg, bg);
                const size = parseFloat(cs.fontSize);
                const weight = parseInt(cs.fontWeight || "400", 10);
                const large = size >= 24 || (size >= 18.66 && weight >= 700);
                const min = large ? 3 : 4.5;
                if (r < min - 0.05) {
                  contrastFailures.push(
                    `${r.toFixed(2)} (${size.toFixed(1)}px) <${tag}> "${text.slice(0, 36)}"`,
                  );
                }
              }
            }
          }
        }
        n = walker.nextNode();
      }

      const controls = document.querySelectorAll<HTMLElement>('button, a[href], [role="button"], input:not([type="hidden"]), select, textarea');
      for (const el of Array.from(controls)) {
        const cs = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        if (cs.display === "none" || cs.visibility === "hidden" || rect.width === 0 || rect.height === 0) continue;
        if (el.closest('[aria-hidden="true"]')) continue;
        const text = (el.textContent || "").trim();
        const aria = el.getAttribute("aria-label") || "";
        const labelled = el.getAttribute("aria-labelledby");
        const title = el.getAttribute("title") || "";
        const labels = "labels" in el ? ((el as HTMLInputElement).labels?.length ?? 0) : 0;
        const placeholder = el.getAttribute("placeholder") || "";
        const imgAlt = el.querySelector("img[alt]")?.getAttribute("alt") || "";
        const hasName = Boolean(text || aria || (labelled && document.getElementById(labelled)) || title || labels || placeholder || imgAlt);
        if (!hasName) {
          nameFailures.push(`<${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 50)}">`);
        }
      }

      return {
        contrastFailures,
        nameFailures,
        overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
      };
    });

    if (audit.overflow > 1) problems.push(`${route}: horizontal overflow ${audit.overflow}px`);
    if (audit.contrastFailures.length > 0) {
      problems.push(`${route}: contrast failures (${audit.contrastFailures.length}) — ${audit.contrastFailures.slice(0, 6).join("; ")}`);
    }
    if (audit.nameFailures.length > 0) {
      problems.push(`${route}: controls without accessible name — ${audit.nameFailures.slice(0, 4).join("; ")}`);
    }
  }

  expect(problems, `P3 1920×1080 issues:\n${problems.join("\n")}`).toEqual([]);
});

test("P3 light-theme contrast at 1920×1080", async ({ page }) => {
  test.setTimeout(300_000);
  await login(page);
  await gotoApp(page, "/dashboard");
  const toggle = page.getByRole("button", { name: "Toggle theme" });
  if ((await toggle.count()) === 0) throw new Error("theme toggle missing in topbar");
  await toggle.click();
  await page.waitForTimeout(400);
  const themeClass = await page.evaluate(() => document.documentElement.className);
  expect(themeClass, "light theme class applied").toContain("light");

  const problems: string[] = [];
  for (const route of AUDIT_ROUTES) {
    await gotoApp(page, route, route === "/builder" || route === "/ai-builder" ? 1500 : 900);
    const audit = await page.evaluate(() => {
      type RGBA = [number, number, number, number];
      const parse = (value: string): RGBA | null => {
        const m = value.match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const parts = m[1].split(",").map((x) => parseFloat(x.trim()));
        return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
      };
      const over = (top: RGBA, bottom: RGBA): RGBA => {
        const a = top[3];
        return [
          top[0] * a + bottom[0] * (1 - a),
          top[1] * a + bottom[1] * (1 - a),
          top[2] * a + bottom[2] * (1 - a),
          1,
        ];
      };
      const lum = (c: RGBA) => {
        const v = c.slice(0, 3).map((x) => {
          const s = x / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
      };
      const ratio = (a: RGBA, b: RGBA) => {
        const l1 = lum(a);
        const l2 = lum(b);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };
      const effectiveBackground = (el: Element): RGBA | null => {
        const chain: Element[] = [];
        let node: Element | null = el;
        while (node) {
          chain.unshift(node);
          node = node.parentElement;
        }
        let bg: RGBA = [255, 255, 255, 1];
        let started = false;
        for (const item of chain) {
          const cs = getComputedStyle(item);
          if (cs.backgroundImage && cs.backgroundImage !== "none") return null;
          const parsed = parse(cs.backgroundColor);
          if (parsed && parsed[3] > 0) {
            if (!started) {
              bg = parsed[3] >= 0.99 ? [parsed[0], parsed[1], parsed[2], 1] : over(parsed, bg);
              started = parsed[3] >= 0.99;
            } else {
              bg = over(parsed, bg);
            }
          }
        }
        return bg;
      };
      const contrastFailures: string[] = [];
      const seen = new Set<Element>();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n: Node | null = walker.nextNode();
      while (n) {
        const text = (n.textContent || "").trim();
        const el = n.parentElement;
        if (text.length >= 2 && el && !seen.has(el)) {
          seen.add(el);
          const tag = el.tagName.toLowerCase();
          const decorative = Boolean(el.closest('[role="img"], [aria-hidden="true"], svg, .sr-only'));
          if (!decorative && !["script", "style", "noscript"].includes(tag)) {
            const cs = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            const visible =
              cs.display !== "none" &&
              cs.visibility !== "hidden" &&
              parseFloat(cs.opacity || "1") > 0.05 &&
              rect.width > 0 &&
              rect.height > 0;
            if (visible) {
              const fg = parse(cs.color);
              const bg = effectiveBackground(el);
              if (fg && bg) {
                const blendedFg = fg[3] < 1 ? over(fg, bg) : fg;
                const r = ratio(blendedFg, bg);
                const size = parseFloat(cs.fontSize);
                const weight = parseInt(cs.fontWeight || "400", 10);
                const large = size >= 24 || (size >= 18.66 && weight >= 700);
                const min = large ? 3 : 4.5;
                if (r < min - 0.05) {
                  contrastFailures.push(`${r.toFixed(2)} (${size.toFixed(1)}px) <${tag}> "${text.slice(0, 36)}"`);
                }
              }
            }
          }
        }
        n = walker.nextNode();
      }
      return {
        contrastFailures,
        overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
      };
    });
    if (audit.overflow > 1) problems.push(`${route}: horizontal overflow ${audit.overflow}px (light)`);
    if (audit.contrastFailures.length > 0) {
      problems.push(
        `${route}: light contrast failures (${audit.contrastFailures.length}) — ${audit.contrastFailures.slice(0, 6).join("; ")}`,
      );
    }
  }
  await gotoApp(page, "/dashboard");
  await page.screenshot({ path: path.join(OUT_DIR, "light-theme-dashboard.png") });
  expect(problems, `P3 light-theme 1920×1080 issues:\n${problems.join("\n")}`).toEqual([]);
});
