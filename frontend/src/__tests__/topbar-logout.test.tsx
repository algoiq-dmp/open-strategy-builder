import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  logout: vi.fn(),
  push: vi.fn(),
  addToast: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: mocks.push, replace: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => (
    <a href={typeof href === "string" ? href : String(href)} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { id: "u1", name: "Admin User", email: "admin@test.local", role: "admin", desk: "Super Admin" },
    logout: mocks.logout,
    hasAccess: (required: string) => required === "trader" || required === "analyst" || required === "viewer" || required === "admin",
    hasRole: (...roles: string[]) => roles.includes("admin"),
  }),
}));

vi.mock("@/components/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui")>();
  return { ...actual, useToast: () => ({ addToast: mocks.addToast, removeToast: vi.fn(), toasts: [] }) };
});

vi.mock("@/components/theme-toggle", () => ({
  ThemeToggle: () => <button data-testid="theme-toggle">theme</button>,
}));

vi.mock("@/components/brand", () => ({
  BrandLogo: () => <span data-testid="brand-logo" />,
}));

import { Topbar } from "@/components/layout/topbar";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function clickSignOut() {
  fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Sign out/i }));
}

describe("Topbar logout failure feedback (audit 1.16)", () => {
  it("shows an error toast and stays signed in when server logout fails", async () => {
    mocks.logout.mockResolvedValue(false);
    render(<Topbar />);
    await clickSignOut();

    await waitFor(() =>
      expect(mocks.addToast).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "error",
          title: "Sign out failed",
          message: expect.stringMatching(/still signed in/i),
        }),
      ),
    );
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("redirects to /login after a successful logout", async () => {
    mocks.logout.mockResolvedValue(true);
    render(<Topbar />);
    await clickSignOut();

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/login"));
    expect(mocks.addToast).not.toHaveBeenCalled();
  });
});
