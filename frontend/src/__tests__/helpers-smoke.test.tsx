import { describe, expect, it } from "vitest";
import React from "react";
import { screen } from "@testing-library/react";
import { renderWithProviders, roleHasAccess } from "./helpers/render";

describe("Frontend test helpers", () => {
  it("mirrors backend role hierarchy including risk_approver", () => {
    expect(roleHasAccess("admin", "admin")).toBe(true);
    expect(roleHasAccess("risk_approver", "trader")).toBe(true);
    expect(roleHasAccess("risk_approver", "risk_approver")).toBe(true);
    expect(roleHasAccess("risk_approver", "admin")).toBe(false);
    expect(roleHasAccess("viewer", "analyst")).toBe(false);
    expect(roleHasAccess("trader", "analyst")).toBe(true);
  });

  it("provides QueryClient and Toast context to rendered components", () => {
    renderWithProviders(<div data-testid="helper-child">rendered</div>);
    expect(screen.getByTestId("helper-child")).toHaveTextContent("rendered");
  });
});
