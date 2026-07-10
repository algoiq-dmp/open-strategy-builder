import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useAuth, AuthProvider } from "@/lib/auth-context";

// Mock the API module
vi.mock("@/api/auth", () => ({
  login: vi.fn().mockResolvedValue({
    token: "mock-token",
    user: { id: "1", name: "Test", email: "test@test.com", role: "admin", desk: "Alpha" },
  }),
  register: vi.fn(),
  getProfile: vi.fn().mockRejectedValue(new Error("No token")),
}));

describe("Auth Context", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("should start unauthenticated", () => {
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
    act(() => {
      result.current.logout();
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
});
