// @vitest-environment node
import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PageContainer } from "@/components/layout/page-container";

describe("PageContainer (P0 fluid workspace contract)", () => {
  it("renders full-width by default with responsive tokens and viewport min-height", () => {
    const html = renderToStaticMarkup(
      <PageContainer>
        <p>Workspace content</p>
      </PageContainer>,
    );
    expect(html).toContain('data-page-container="full"');
    expect(html).toContain("min-h-[calc(100dvh-var(--header-h))]");
    expect(html).toContain("px-[var(--content-px)]");
    expect(html).toContain("py-[var(--content-py)]");
    expect(html).toContain("max-w-none");
    expect(html).not.toContain("1680");
  });

  it("caps width only when explicitly set to prose", () => {
    const html = renderToStaticMarkup(
      <PageContainer width="prose">
        <p>Long-form article</p>
      </PageContainer>,
    );
    expect(html).toContain('data-page-container="prose"');
    expect(html).toContain("max-w-3xl");
    expect(html).toContain("mx-auto");
    expect(html).not.toContain("max-w-none");
  });
});
