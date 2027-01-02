"use client";

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { login as apiLogin, getProfile, register as apiRegister, logout as apiLogout } from "@/api/auth";
import { buildLoginUrl, isPublicPath } from "@/lib/auth-redirect";

export type UserRole = "admin" | "risk_approver" | "trader" | "analyst" | "viewer";

interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  desk: string;
}

interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (loginId: string, password: string) => Promise<void>;
  register: (email: string, name: string, password: string, role?: string, desk?: string) => Promise<void>;
  logout: () => Promise<boolean>;
  hasRole: (...roles: UserRole[]) => boolean;
  hasAccess: (requiredRole: UserRole) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function redirectToLoginIfProtected(): void {
  if (typeof window === "undefined") return;
  const pathname = window.location.pathname || "/";
  if (isPublicPath(pathname)) return;
  const current = `${pathname}${window.location.search || ""}`;
  try {
    window.location.assign(buildLoginUrl(current));
  } catch {
    // navigation unavailable (e.g. test environment)
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const authEpochRef = useRef(0);

  useEffect(() => {
    // Tokens live in HttpOnly cookies; remove any legacy localStorage copy.
    try {
      localStorage.removeItem("osf_token");
      localStorage.removeItem("osf_refresh_token");
    } catch {}
    const epoch = authEpochRef.current;
    let cancelled = false;
    getProfile()
      .then((profile) => {
        if (!cancelled && authEpochRef.current === epoch) {
          setUser({
            id: profile.id,
            name: profile.name,
            email: profile.email,
            role: profile.role as UserRole,
            desk: profile.desk,
          });
        }
      })
      .catch((err) => {
        if (cancelled || authEpochRef.current !== epoch) return;
        setUser(null);
        const status = (err as { status?: number } | null)?.status;
        if (status === 401) redirectToLoginIfProtected();
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Central 401 interceptor: any API 401 clears client auth and sends the
  // user back to login preserving the current route.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onUnauthorized = () => {
      setUser(null);
      redirectToLoginIfProtected();
    };
    window.addEventListener("osf:unauthorized", onUnauthorized);
    return () => window.removeEventListener("osf:unauthorized", onUnauthorized);
  }, []);

  const login = useCallback(async (loginId: string, password: string) => {
    const res = await apiLogin(loginId, password);
    authEpochRef.current += 1;
    // The backend sets HttpOnly cookies; only the user profile is kept in memory.
    setUser({ id: res.user.id, name: res.user.name, email: res.user.email, role: res.user.role as UserRole, desk: res.user.desk });
  }, []);

  const register = useCallback(async (email: string, name: string, password: string, role?: string, desk?: string) => {
    const res = await apiRegister(email, name, password, role, desk);
    authEpochRef.current += 1;
    setUser({ id: res.user.id, name: res.user.name, email: res.user.email, role: res.user.role as UserRole, desk: res.user.desk });
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
      setUser(null);
      return true;
    } catch (err) {
      // Keep the authenticated state when the server could not revoke the
      // session (cookies remain valid); notify listeners instead of silently
      // pretending logout succeeded.
      if (typeof window !== "undefined") {
        try {
          window.dispatchEvent(
            new CustomEvent("osf:logout-failed", {
              detail: { message: err instanceof Error ? err.message : "Logout failed" },
            }),
          );
        } catch {
          // ignore
        }
      }
      return false;
    }
  }, []);

  const hasRole = useCallback(
    (...roles: UserRole[]) => (user ? roles.includes(user.role) : false),
    [user],
  );

  const hasAccess = useCallback(
    (requiredRole: UserRole) => {
      if (!user) return false;
      // Mirrors backend RolesGuard HIERARCHY. risk_approver is the independent
      // maker-checker role above trader and below admin.
      const hierarchy: UserRole[] = ["viewer", "analyst", "trader", "risk_approver", "admin"];
      const userLevel = hierarchy.indexOf(user.role);
      const requiredLevel = hierarchy.indexOf(requiredRole);
      if (userLevel < 0 || requiredLevel < 0) return false;
      return userLevel >= requiredLevel;
    },
    [user],
  );

  return (
    <AuthContext.Provider
      value={{ user, isAuthenticated: !!user, isLoading, login, register, logout, hasRole, hasAccess }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

/**
 * Optional auth context for read-mostly pages that can render standalone
 * (e.g. tests or isolated previews) and only use the session to gate CTAs.
 */
export function useOptionalAuth() {
  return useContext(AuthContext);
}

export function RequireRole({
  role,
  children,
  fallback = null,
}: {
  role: UserRole;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const { hasAccess } = useAuth();
  return hasAccess(role) ? <>{children}</> : <>{fallback}</>;
}
