// @vitest-environment node
import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { BrandLogo, BrandMark } from "@/components/brand";

function render(node: React.ReactElement) {
  return renderToStaticMarkup(node);
}

describe("ALGO Strategy Factory brand logo", () => {
  it("renders the modular blocks mark with three cubes (9 faces)", () => {
    const html = render(<BrandMark title="ALGO Strategy Factory" />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="ALGO Strategy Factory"');
    expect(html.match(/<polygon /g)).toHaveLength(9);
    expect(html.match(/<linearGradient /g)).toHaveLength(6);
  });

  it("renders the horizontal lockup with full wordmark and tagline", () => {
    const html = render(<BrandLogo size={40} />);
    expect(html).toContain('data-brand-logo="horizontal"');
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="ALGO Strategy Factory by ALGO IQ"');
    expect(html).toContain("ALGO");
    expect(html).toContain("STRATEGY");
    expect(html).toContain("FACTORY");
    expect(html).toContain("by ALGO IQ");
    expect(html).toContain("font-size:40px");
  });

  it("can hide the tagline and the decorative variant is hidden from AT", () => {
    const html = render(<BrandLogo size={30} showTagline={false} decorative />);
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain("by ALGO IQ");
    expect(html).toContain('aria-hidden="true"');
  });

  it("supports mark-only and fixed surface tone overrides", () => {
    const html = render(
      <BrandLogo variant="mark" size={32} scheme="on-dark" decorative />,
    );
    expect(html).toContain("asf-on-dark");
    expect(html.match(/<polygon /g)).toHaveLength(9);
    expect(html).toContain("height:32px");
  });

  it("ships the vector favicon, lockups and manifest brand metadata", () => {
    const publicDir = path.resolve(__dirname, "../../public");
    const icon = fs.readFileSync(path.join(publicDir, "icon.svg"), "utf8");
    expect(icon).toContain("ALGO Strategy Factory");
    expect(icon).toContain("#0b2248");

    const manifest = JSON.parse(
      fs.readFileSync(path.join(publicDir, "manifest.webmanifest"), "utf8"),
    );
    expect(manifest.name).toBe("ALGO Strategy Factory by ALGO IQ");
    expect(manifest.theme_color).toBe("#0F2B5C");
    const sources = manifest.icons.map((i: { src: string }) => i.src);
    expect(sources).toContain("/icon.svg");
    expect(sources).toContain("/icon-192.png");
    expect(sources).toContain("/icon-512.png");

    for (const asset of [
      "icon.svg",
      "icon-192.png",
      "icon-512.png",
      "apple-icon.png",
      "favicon-32x32.png",
      "og-image.png",
      "brand/asf-mark.svg",
      "brand/asf-mark-light.svg",
      "brand/asf-logo-on-light.svg",
      "brand/asf-logo-on-dark.svg",
      "brand/asf-logo-on-light.png",
      "brand/asf-social-preview.png",
    ]) {
      expect(fs.existsSync(path.join(publicDir, asset))).toBe(true);
    }
  });

  it("bundles the Montserrat brand font locally and uses it in the lockup", () => {
    const fontsDir = path.resolve(__dirname, "../app/fonts");
    const normal = fs.readFileSync(path.join(fontsDir, "Montserrat-Variable-latin.woff2"));
    const italic = fs.readFileSync(path.join(fontsDir, "Montserrat-Italic-Variable-latin.woff2"));
    expect(normal.subarray(0, 4).toString("latin1")).toBe("wOF2");
    expect(italic.subarray(0, 4).toString("latin1")).toBe("wOF2");
    expect(render(<BrandLogo size={36} />)).toContain("var(--font-montserrat)");
    const layout = fs.readFileSync(path.resolve(__dirname, "../app/layout.tsx"), "utf8");
    expect(layout).toContain("next/font/local");
    expect(layout).toContain("--font-montserrat");
    expect(layout).toContain("/og-image.png");
  });

  it("adds vector brand covers + logo asset to strategy packages and certification exports", async () => {
    const {
      BRAND_LOGO_SVG,
      BRAND_MARKDOWN_COVER,
      withBrandCover,
    } = await import("@/lib/brand-assets");
    expect(BRAND_LOGO_SVG).toContain("<svg");
    expect(BRAND_LOGO_SVG).toContain("FACTORY");
    expect(BRAND_MARKDOWN_COVER).toContain("assets/asf-logo.svg");
    expect(withBrandCover("# Title")).toBe(BRAND_MARKDOWN_COVER + "# Title");
    expect(withBrandCover(BRAND_MARKDOWN_COVER + "# Title")).toBe(
      BRAND_MARKDOWN_COVER + "# Title",
    );
  });
});
