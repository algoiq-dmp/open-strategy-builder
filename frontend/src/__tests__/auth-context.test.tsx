import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useAuth, AuthProvider } from "@/lib/auth-context";
import { login as apiLogin } from "@/api/auth";

// Mock the API module
vi.mock("@/api/auth", () => ({
  login: vi.fn().mockResolvedValue({
    token: "mock-token",
    refreshToken: "mock-refresh-token",
    expiresAt: "2026-07-13T00:00:00Z",
    user: { id: "1", name: "Test", email: "test@test.com", role: "admin", desk: "Alpha" },
  }),
  register: vi.fn(),
  getProfile: vi.fn().mockRejectedValue(new Error("No token")),
  logout: vi.fn().mockResolvedValue(undefined),
}));

describe("Auth Context", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("should start with no user when no token", () => {
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
  });

  it("should login and set user", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await act(async () => {
      await result.current.login("test@test.com", "password");
    });
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user?.email).toBe("test@test.com");
    expect(result.current.user?.role).toBe("admin");
  });

  it("should logout and clear user", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await act(async () => {
      await result.current.login("test@test.com", "password");
    });
    await act(async () => {
      await result.current.logout();
    });
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
  });

  it("should check role hierarchy", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await act(async () => {
      await result.current.login("test@test.com", "password");
    });
    expect(result.current.hasRole("admin")).toBe(true);
    expect(result.current.hasRole("trader")).toBe(false);
    expect(result.current.hasAccess("viewer")).toBe(true);
    expect(result.current.hasAccess("admin")).toBe(true);
  });

  it("recognizes the risk_approver maker-checker role", async () => {
    vi.mocked(apiLogin).mockResolvedValueOnce({
      token: "mock-token",
      refreshToken: "mock-refresh-token",
      expiresAt: "2026-07-13T00:00:00Z",
      user: { id: "2", name: "Risk Approver", email: "sf.risk_approver", role: "risk_approver", desk: "Risk" },
    } as any);
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await act(async () => {
      await result.current.login("sf.risk_approver", "password");
    });
    expect(result.current.user?.role).toBe("risk_approver");
    expect(result.current.hasRole("risk_approver")).toBe(true);
    expect(result.current.hasRole("admin")).toBe(false);
    // Mirrors backend RolesGuard: risk_approver sits above trader and below admin.
    expect(result.current.hasAccess("trader")).toBe(true);
    expect(result.current.hasAccess("risk_approver")).toBe(true);
    expect(result.current.hasAccess("admin")).toBe(false);
  });

  it("denies access for an unknown role", async () => {
    vi.mocked(apiLogin).mockResolvedValueOnce({
      token: "mock-token",
      refreshToken: "mock-refresh-token",
      expiresAt: "2026-07-13T00:00:00Z",
      user: { id: "3", name: "Unknown", email: "unknown@test.com", role: "mystery_role", desk: "Default" },
    } as any);
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await act(async () => {
      await result.current.login("unknown", "password");
    });
    expect(result.current.hasAccess("viewer")).toBe(false);
    expect(result.current.hasAccess("admin")).toBe(false);
  });
});
