// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

/**
 * P0 layout guardrails (1920×1080 workspace pass).
 *
 * These checks lock in the fluid-container contract, the responsive desktop
 * token layer and the 12px type floor so future pages cannot regress into
 * laptop-era max-width caps or micro typography:
 *
 *  1. PageContainer is full-width by default and offers a `prose` variant.
 *  2. globals.css defines responsive padding/gap tokens at 1536px and 1920px
 *     and scales the root font size for large desktops.
 *  3. Tailwind exposes the 3xl (1920px) breakpoint.
 *  4. No arbitrary font size below 12px in application source.
 *  5. Operational app pages (inside the shell) do not cap themselves with
 *     max-w-4xl/5xl/6xl.
 */

const root = process.cwd();
const srcDir = path.resolve(root, "src");

function walk(dir: string, extensions: RegExp): string[] {
  const out: string[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === "__tests__" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, extensions));
    else if (extensions.test(entry.name)) out.push(full);
  }
  return out;
}

function read(file: string): string {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

describe("P0 UI layout guardrails (1920×1080)", () => {
  it("PageContainer is fluid by default with an explicit prose variant", () => {
    const source = read(
      path.resolve(root, "src/components/layout/page-container.tsx"),
    );
    expect(source).not.toMatch(/max-w-\[1680px\]/);
    expect(source).toContain('width = "full"');
    expect(source).toContain("min-h-[calc(100dvh-var(--header-h))]");
    expect(source).toContain("px-[var(--content-px)] py-[var(--content-py)]");
    expect(source).toContain('width === "prose" ? "mx-auto max-w-3xl" : "max-w-none"');
  });

  it("globals.css defines the 1536px/1920px token layer and 12px type floor", () => {
    const css = read(path.resolve(root, "src/app/globals.css"));
    expect(css).toContain("--content-px: 16px");
    expect(css).toContain("--content-py: 16px");
    expect(css).toContain("--content-gap: 16px");
    expect(css).toMatch(/@media \(min-width: 1536px\)/);
    expect(css).toMatch(/@media \(min-width: 1920px\)/);
    expect(css).toMatch(/@media \(min-width: 1536px\)\s*\{\s*html\s*\{\s*font-size:\s*17px;/);
    expect(css).toMatch(/@media \(min-width: 1920px\)\s*\{\s*html\s*\{\s*font-size:\s*18px;/);
    expect(css).toContain("--content-px: 24px");
    expect(css).toContain("--content-px: 32px");
    expect(css).toContain(".app-viewport");
  });

  it("Tailwind exposes the 1920px 3xl breakpoint", () => {
    const config = read(path.resolve(root, "tailwind.config.ts"));
    expect(config).toMatch(/"3xl":\s*"1920px"/);
  });

  it("has no arbitrary font sizes below the 12px floor in source", () => {
    const files = walk(srcDir, /\.(tsx?|css)$/);
    const offenders: string[] = [];
    for (const file of files) {
      const text = read(file);
      const matches = text.match(/text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]/g);
      if (matches) {
        const rel = path.relative(root, file).replace(/\\/g, "/");
        for (const m of matches) offenders.push(`${rel}: ${m}`);
      }
    }
    expect(offenders, `Sub-12px font utilities found:\n${offenders.join("\n")}`).toEqual([]);
  });

  it("operational pages inside the shell do not cap width below the available canvas", () => {
    const appDir = path.resolve(srcDir, "app");
    const pages = walk(appDir, /^page\.tsx$/);
    const allowedProseOrPublic = /[/\\](strategy-factory|about|guidelines|login|docs)[/\\]/;
    const offenders: string[] = [];
    for (const page of pages) {
      if (allowedProseOrPublic.test(page)) continue;
      const source = read(page);
      if (!/AppShell|PageContainer/.test(source)) continue;
      const matches = source.match(/max-w-(?:4xl|5xl|6xl)\b/g);
      if (matches) {
        const rel = path.relative(root, page).replace(/\\/g, "/");
        for (const m of matches) offenders.push(`${rel}: ${m}`);
      }
    }
    expect(offenders, `Capped operational pages found:\n${offenders.join("\n")}`).toEqual([]);
  });

  it("PageHeader title uses the readable page-title scale", () => {
    const header = read(path.resolve(root, "src/components/layout/page-header.tsx"));
    // 2027-01-01 UI/UX pass: page title 22–24px / 600 with a 14px subtitle.
    expect(header).toMatch(/<h1[^>]*text-\[22px\][^>]*2xl:text-2xl/);
    expect(header).toContain('data-testid="page-header-info"');
    expect(header).not.toContain("mt-1 max-w-4xl text-sm leading-6 text-muted-foreground");
  });
});
