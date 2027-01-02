import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  compareEntryRuleCount,
  compareHedge,
  compareMarketLabel,
} from "@/components/compare/compare-helpers";

describe("ConfirmDialog (audit 68)", () => {
  it("does not fire onConfirm from the global Enter handler and does not refocus on callback changes", () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    const { rerender } = render(
      <ConfirmDialog
        open
        onConfirm={onConfirm}
        onClose={onClose}
        title="Delete?"
        message="Sure?"
        confirmLabel="Delete"
        variant="destructive"
      />,
    );
    const confirm = screen.getByRole("button", { name: "Delete" });
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(document.activeElement).toBe(confirm);

    // A global Enter keydown must not call onConfirm on its own.
    fireEvent.keyDown(document, { key: "Enter" });
    expect(onConfirm).not.toHaveBeenCalled();

    // Moving focus and re-rendering with fresh inline callbacks must not steal focus.
    cancel.focus();
    rerender(
      <ConfirmDialog
        open
        onConfirm={() => onConfirm()}
        onClose={() => onClose()}
        title="Delete?"
        message="Sure?"
        confirmLabel="Delete"
        variant="destructive"
      />,
    );
    expect(document.activeElement).toBe(cancel);

    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <ConfirmDialog open onConfirm={() => {}} onClose={onClose} title="T" message="M" />,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("compare canonical helpers (audit 78)", () => {
  it("maps marketSelection.indices arrays", () => {
    expect(compareMarketLabel({ marketSelection: { indices: ["NIFTY", "BANKNIFTY"] } })).toBe(
      "NIFTY, BANKNIFTY",
    );
    expect(compareMarketLabel({ market: "SENSEX" })).toBe("SENSEX");
    expect(compareMarketLabel({})).toBe("—");
  });

  it("counts leaf entry rules from nested groups", () => {
    const strategy = {
      entryRules: {
        groups: [
          {
            id: "root",
            operator: "AND",
            rules: [
              { id: "r1", field: "price", operator: ">" },
              {
                id: "sub",
                operator: "OR",
                rules: [
                  { id: "r2", field: "iv", operator: "<" },
                  { id: "r3", field: "rsi", operator: ">" },
                ],
              },
            ],
          },
        ],
      },
    };
    expect(compareEntryRuleCount(strategy)).toBe(3);
    expect(compareEntryRuleCount({ rulesCount: 7 })).toBe(7);
    expect(compareEntryRuleCount({})).toBeNull();
  });

  it("reads hedge type/distance from hedgeConfig without hedge.enabled", () => {
    expect(compareHedge({ hedgeConfig: { type: "WING", distance: 100 } })).toEqual({
      type: "WING",
      distance: "100",
    });
    expect(compareHedge({ hedgeConfig: { type: "NONE" } })).toEqual({
      type: "NONE",
      distance: "—",
    });
  });
});
