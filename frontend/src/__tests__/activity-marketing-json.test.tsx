import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const getAuditLog = vi.fn();

vi.mock("@/services/backend-service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/backend-service")>();
  return {
    ...actual,
    StrategyService: {
      ...actual.StrategyService,
      getAuditLog: (...args: any[]) => getAuditLog(...args),
    },
  };
});

import { ActivityDrawer } from "@/components/strategies/activity-drawer";
import { MarketingToc } from "@/components/strategy-factory/marketing-toc";
import { JsonObjectEditor } from "@/components/builder/json-object-editor";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ActivityDrawer strategyId scoping (audit 1.16)", () => {
  it("requests audit entries by exact strategyId (limit 200) instead of filtering a global list", async () => {
    getAuditLog.mockResolvedValue([
      {
        id: "row-1",
        action: "Strategy updated",
        type: "update",
        strategyName: "Exact Strategy",
        user: "admin",
        timestamp: new Date().toISOString(),
      },
      {
        id: "row-2",
        action: "Other strategy updated",
        type: "update",
        strategyName: "Some Other Strategy",
        user: "trader",
        timestamp: new Date().toISOString(),
      },
    ]);

    render(
      <ActivityDrawer
        open
        onClose={vi.fn()}
        strategyId="strategy-42"
        strategyName="Exact Strategy"
      />,
    );

    await waitFor(() =>
      expect(getAuditLog).toHaveBeenCalledWith({ strategyId: "strategy-42", limit: 200 }),
    );
    // Server-filtered response is rendered verbatim (no lossy client substring filter when id is present).
    await waitFor(() => expect(screen.getByText("Strategy updated")).toBeInTheDocument());
    expect(screen.getByText("Other strategy updated")).toBeInTheDocument();
  });

  it("does not fetch while closed and uses no server filter when strategyId is absent", async () => {
    getAuditLog.mockResolvedValue([]);
    const { rerender } = render(
      <ActivityDrawer open={false} onClose={vi.fn()} strategyId="strategy-42" />,
    );
    expect(getAuditLog).not.toHaveBeenCalled();

    rerender(<ActivityDrawer open onClose={vi.fn()} strategyName="Legacy Name" />);
    await waitFor(() => expect(getAuditLog).toHaveBeenCalledWith(undefined));
  });
});

describe("MarketingToc refresh on client-side content mutation (audit 1.16)", () => {
  it("updates headings when the phase content inside <main> changes", async () => {
    const { container } = render(
      <div>
        <main>
          <h2>First Section</h2>
          <p>body</p>
          <h2>Second Section</h2>
        </main>
        <MarketingToc />
      </div>,
    );

    const nav = await screen.findByTestId("marketing-toc");
    await waitFor(() => expect(nav).toHaveTextContent("First Section"));
    expect(nav).toHaveTextContent("Second Section");
    expect(nav).not.toHaveTextContent("Third Section");

    const main = container.querySelector("main")!;
    const h3 = document.createElement("h3");
    h3.textContent = "Third Section";
    main.appendChild(h3);

    await waitFor(() => expect(screen.getByTestId("marketing-toc")).toHaveTextContent("Third Section"));
    const thirdLink = screen.getByRole("link", { name: "Third Section" });
    expect(thirdLink.getAttribute("href")).toMatch(/^#marketing-section-/);
    expect(document.getElementById(thirdLink.getAttribute("href")!.slice(1))).toBe(h3);
  });

  it("renders nothing when fewer than two headings exist", async () => {
    render(
      <div>
        <main>
          <h2>Only One</h2>
        </main>
        <MarketingToc />
      </div>,
    );
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByTestId("marketing-toc")).not.toBeInTheDocument();
  });
});

describe("JsonObjectEditor external resync (audit 1.15)", () => {
  it("resyncs text/error when the parent replaces the value, without clobbering echoed commits", () => {
    const onCommit = vi.fn();
    const { rerender } = render(
      <JsonObjectEditor
        label="Parameters"
        ariaLabel="parameters-json"
        initialValue={{ alpha: 1 }}
        onCommit={onCommit}
      />,
    );
    const textarea = screen.getByLabelText("parameters-json") as HTMLTextAreaElement;
    expect(textarea.value).toContain('"alpha": 1');

    // Parent replaces the value externally -> editor resyncs.
    rerender(
      <JsonObjectEditor
        label="Parameters"
        ariaLabel="parameters-json"
        initialValue={{ beta: 2 }}
        onCommit={onCommit}
      />,
    );
    expect(textarea.value).toContain('"beta": 2');
    expect(textarea.value).not.toContain("alpha");

    // Invalid JSON shows error and does not commit.
    fireEvent.change(textarea, { target: { value: "{broken" } });
    expect(screen.getByText(/Invalid JSON/i)).toBeInTheDocument();
    expect(onCommit).not.toHaveBeenCalled();

    // Valid input commits the parsed object.
    fireEvent.change(textarea, { target: { value: '{"gamma": 3}' } });
    expect(onCommit).toHaveBeenCalledWith({ gamma: 3 });
    expect(screen.queryByText(/Invalid JSON/i)).not.toBeInTheDocument();

    // Echoing the committed value back from a re-render must not clobber text/error state.
    rerender(
      <JsonObjectEditor
        label="Parameters"
        ariaLabel="parameters-json"
        initialValue={{ gamma: 3 }}
        onCommit={onCommit}
      />,
    );
    expect(textarea.value).toContain('"gamma": 3');

    // A validation error surfaces and does not commit; a later external reset clears it.
    rerender(
      <JsonObjectEditor
        label="Parameters"
        ariaLabel="parameters-json"
        initialValue={{ delta: 4 }}
        onCommit={onCommit}
        validate={(value) => (value.delta === 4 ? "delta not allowed" : null)}
      />,
    );
    expect(textarea.value).toContain('"delta": 4');
    const callsBeforeInvalid = onCommit.mock.calls.length;
    fireEvent.change(textarea, { target: { value: '{"delta": 4}' } });
    expect(screen.getByText("delta not allowed")).toBeInTheDocument();
    expect(onCommit.mock.calls.length).toBe(callsBeforeInvalid);

    rerender(
      <JsonObjectEditor
        label="Parameters"
        ariaLabel="parameters-json"
        initialValue={{ epsilon: 5 }}
        onCommit={onCommit}
      />,
    );
    expect(textarea.value).toContain('"epsilon": 5');
    expect(screen.queryByText("delta not allowed")).not.toBeInTheDocument();
  });
});
