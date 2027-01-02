import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PageHeader, PageInfo } from "@/components/layout/page-header";

afterEach(() => cleanup());

describe("PageHeader info-only description", () => {
  it("hides the page description by default and reveals it on click/hover", () => {
    render(
      <PageHeader
        title="Strategy Bank"
        subtitle="Every strategy you build stays here"
        meta={<span>27 strategies</span>}
      />,
    );
    expect(screen.getByRole("heading", { name: "Strategy Bank" })).toBeInTheDocument();
    // Meta stays visible; description is not permanently rendered below the title.
    expect(screen.getByText("27 strategies")).toBeInTheDocument();
    expect(screen.queryByText("Every strategy you build stays here")).not.toBeInTheDocument();
    expect(screen.queryByTestId("page-header-info-tooltip")).not.toBeInTheDocument();

    const info = screen.getByTestId("page-header-info");
    expect(info).toHaveAttribute("aria-label", "About this page");
    expect(info).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(info);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Every strategy you build stays here");
    expect(info).toHaveAttribute("aria-expanded", "true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.mouseEnter(info.parentElement as HTMLElement);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Every strategy you build stays here");
    fireEvent.mouseLeave(info.parentElement as HTMLElement);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("does not render an info control when there is no description", () => {
    render(<PageHeader title="Settings" />);
    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(screen.queryByTestId("page-header-info")).not.toBeInTheDocument();
  });

  it("PageInfo is reusable for custom headers (docs article)", () => {
    render(<PageInfo description="Article description" />);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("page-header-info"));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Article description");
  });
});
