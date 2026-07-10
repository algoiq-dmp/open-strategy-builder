"use client";

import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { login as apiLogin, getProfile, register as apiRegister } from "@/api/auth";

export type UserRole = "admin" | "trader" | "analyst" | "viewer";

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
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, name: string, password: string, role?: string, desk?: string) => Promise<void>;
  logout: () => void;
  hasRole: (...roles: UserRole[]) => boolean;
  hasAccess: (requiredRole: UserRole) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("osf_token");
    if (token) {
      getProfile()
        .then((profile) => setUser({ id: profile.id, name: profile.name, email: profile.email, role: profile.role as UserRole, desk: profile.desk }))
        .catch(() => localStorage.removeItem("osf_token"))
        .finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiLogin(email, password);
    localStorage.setItem("osf_token", res.token);
    setUser({ id: res.user.id, name: res.user.name, email: res.user.email, role: res.user.role as UserRole, desk: res.user.desk });
  }, []);

  const register = useCallback(async (email: string, name: string, password: string, role?: string, desk?: string) => {
    const res = await apiRegister(email, name, password, role, desk);
    localStorage.setItem("osf_token", res.token);
    setUser({ id: res.user.id, name: res.user.name, email: res.user.email, role: res.user.role as UserRole, desk: res.user.desk });
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("osf_token");
    setUser(null);
  }, []);

  const hasRole = useCallback(
    (...roles: UserRole[]) => (user ? roles.includes(user.role) : false),
    [user],
  );

  const hasAccess = useCallback(
    (requiredRole: UserRole) => {
      if (!user) return false;
      const hierarchy: UserRole[] = ["viewer", "analyst", "trader", "admin"];
      return hierarchy.indexOf(user.role) >= hierarchy.indexOf(requiredRole);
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
