import React from "react";
import { render, type RenderOptions, type RenderResult } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/components/ui";

export type Role = "admin" | "trader" | "analyst" | "risk_approver" | "viewer";

export const ROLE_HIERARCHY: Role[] = ["viewer", "analyst", "trader", "risk_approver", "admin"];

/** Mirrors backend RolesGuard hierarchy for UI role-gating tests. */
export function roleHasAccess(role: Role, required: Role): boolean {
  const userLevel = ROLE_HIERARCHY.indexOf(role);
  const requiredLevel = ROLE_HIERARCHY.indexOf(required);
  return userLevel >= 0 && requiredLevel >= 0 && userLevel >= requiredLevel;
}

export function makeTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

export function renderWithProviders(
  ui: React.ReactElement,
  options: RenderOptions & { queryClient?: QueryClient } = {},
): RenderResult & { queryClient: QueryClient } {
  const { queryClient = makeTestQueryClient(), ...renderOptions } = options;
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
  return { ...render(ui, { wrapper: Wrapper, ...renderOptions }), queryClient };
}
