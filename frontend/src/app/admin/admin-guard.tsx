"use client";

import React from "react";
import { RequireRole } from "@/lib/auth-context";

/**
 * Shared guard for every /admin route (overview, users, roles). Server-side
 * API authorization remains the authority; this prevents direct URL access
 * from rendering administration controls to non-admin users.
 */
export function AdminGuard({ children }: { children: React.ReactNode }) {
  return (
    <RequireRole
      role="admin"
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <div className="text-center">
            <svg
              width="48"
              height="48"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              className="mx-auto mb-4 text-muted-foreground/80"
            >
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
            <h2 className="text-lg font-semibold text-foreground">Access Denied</h2>
            <p className="mt-1 text-sm text-muted-foreground">Admin privileges required</p>
          </div>
        </div>
      }
    >
      {children}
    </RequireRole>
  );
}
