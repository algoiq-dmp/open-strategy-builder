import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  search: { new: "1", id: null } as Record<string, string | null>,
  replace: vi.fn(),
  push: vi.fn(),
  addToast: vi.fn(),
  createStrategy: vi.fn(),
  getStrategy: vi.fn(),
  updateStrategy: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, push: mocks.push, prefetch: vi.fn() }),
  useSearchParams: () => ({
    get: (key: string) => mocks.search[key] ?? null,
  }),
}));

vi.mock("next/dynamic", () => ({
  default: () => function MockStep() {
    return <div data-testid="mock-builder-step" />;
  },
}));

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: any) => <div>{children}</div>,
}));

vi.mock("@/components/builder/wizard-sidebar", () => ({ WizardSidebar: () => null }));
vi.mock("@/components/builder/knowledge-panel", () => ({ KnowledgePanel: () => null }));
vi.mock("@/components/builder/builder-context-panel", () => ({ BuilderContextPanel: () => null }));
vi.mock("@/components/builder/step-error-boundary", () => ({
  StepErrorBoundary: ({ children }: any) => <div>{children}</div>,
}));
vi.mock("@/components/help", () => ({ HelpTrigger: () => null }));

vi.mock("@/components/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui")>();
  return { ...actual, useToast: () => ({ addToast: mocks.addToast, removeToast: vi.fn(), toasts: [] }) };
});

vi.mock("@/api/strategies", () => ({
  createStrategy: (...args: any[]) => mocks.createStrategy(...args),
  getStrategy: (...args: any[]) => mocks.getStrategy(...args),
  updateStrategy: (...args: any[]) => mocks.updateStrategy(...args),
}));

import BuilderPage from "@/app/builder/page";
import { useStrategyStore } from "@/stores/strategy-store";

function setDraftName(name: string) {
  useStrategyStore.setState((state: any) => ({
    ...state,
    strategy: { ...state.strategy, info: { ...state.strategy.info, name } },
  }));
}

beforeEach(() => {
  useStrategyStore.getState().reset();
  mocks.search = { new: "1", id: null };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Builder + New Strategy resets on every request while mounted (audit 1.12)", () => {
  it("resets the draft again after the URL settles to /builder and a new ?new=1 request arrives", async () => {
    setDraftName("Draft A");
    const { rerender } = render(<BuilderPage />);

    await waitFor(() => expect(useStrategyStore.getState().strategy.info.name || "").toBe(""));
    expect(mocks.replace).toHaveBeenCalledWith("/builder");

    // The URL now settles to plain /builder (query flag cleared) while the page stays mounted.
    setDraftName("Draft B");
    mocks.search = { new: null, id: null };
    rerender(<BuilderPage />);
    // Give the settle effect time to clear the loaded sentinel.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(useStrategyStore.getState().strategy.info.name).toBe("Draft B");

    // Clicking "+ New Strategy" again while still mounted must reset the new draft.
    mocks.search = { new: "1", id: null };
    rerender(<BuilderPage />);

    await waitFor(() => expect(useStrategyStore.getState().strategy.info.name || "").toBe(""));
    await waitFor(() => expect(mocks.replace.mock.calls.filter((c) => c[0] === "/builder").length).toBe(2));
  });

  it("renders the workspace without loading a strategy for plain /builder", async () => {
    mocks.search = { new: null, id: null };
    render(<BuilderPage />);
    await waitFor(() => expect(document.querySelector('[data-testid="mock-builder-step"]')).toBeInTheDocument());
    expect(mocks.getStrategy).not.toHaveBeenCalled();
  });

  it("shows unsaved-change status and warns before unload after editing (audit fix)", async () => {
    mocks.search = { new: null, id: null };
    render(<BuilderPage />);
    await waitFor(() => expect(document.querySelector('[data-testid="mock-builder-step"]')).toBeInTheDocument());
    // Clean state has no beforeunload warning.
    const cleanEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanEvent);
    expect(cleanEvent.defaultPrevented).toBe(false);

    setDraftName("Draft with unsaved changes");
    await waitFor(() => expect(screen.getByText(/Unsaved changes/i)).toBeInTheDocument());

    const dirtyEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirtyEvent);
    expect(dirtyEvent.defaultPrevented).toBe(true);
  });

  it("P2-02: Finish & Save blocks incomplete strategies with all-step validation and does not redirect/save", async () => {
    mocks.search = { new: null, id: null };
    mocks.createStrategy.mockReset();
    mocks.push.mockReset();
    render(<BuilderPage />);
    await waitFor(() => expect(document.querySelector('[data-testid="mock-builder-step"]')).toBeInTheDocument());
    // Move to the finish step; the draft is missing family, description and legs.
    setDraftName("Incomplete draft");
    useStrategyStore.setState({ currentStep: 10 });
    await waitFor(() => expect(screen.getByRole("button", { name: /Finish & Save/i })).toBeInTheDocument());
    const { fireEvent } = await import("@testing-library/react");
    fireEvent.click(screen.getByRole("button", { name: /Finish & Save/i }));
    await waitFor(() => expect(screen.getByText(/Please fix before continuing/i)).toBeInTheDocument());
    expect(screen.getAllByText(/Step 1 \(Family & Market\)/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Step 2 \(Legs\): Add at least one leg/)).toBeInTheDocument();
    expect(mocks.createStrategy).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(useStrategyStore.getState().currentStep).toBe(10);
  });

  it("P2-02: Save draft allows incomplete work, persists status DRAFT, labels it and does not redirect", async () => {
    mocks.search = { new: null, id: null };
    mocks.createStrategy.mockReset();
    mocks.createStrategy.mockResolvedValue({ id: "draft-1", name: "Incomplete draft" });
    mocks.push.mockReset();
    render(<BuilderPage />);
    await waitFor(() => expect(document.querySelector('[data-testid="mock-builder-step"]')).toBeInTheDocument());
    setDraftName("Incomplete draft");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeInTheDocument());
    const { fireEvent } = await import("@testing-library/react");
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(mocks.createStrategy).toHaveBeenCalledTimes(1));
    const payload = mocks.createStrategy.mock.calls[0][0];
    expect(payload.status).toBe("DRAFT");
    expect(payload.name).toBe("Incomplete draft");
    await waitFor(() => expect(mocks.addToast).toHaveBeenCalledWith(expect.objectContaining({
      type: "success",
      title: "Draft saved (incomplete)",
    })));
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
