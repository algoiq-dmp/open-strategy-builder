import type { QueryClient } from "@tanstack/react-query";
import { StrategyService } from "@/services/backend-service";
import { StrategyTestingService } from "@/api/strategy-testing";
import { StrategySyncService } from "@/api/strategy-sync";

/**
 * Shared React Query keys/options + route prefetch helpers (Sprint 4).
 *
 * Dashboard, Strategy Bank and Kuber Alpha Readiness read the same three
 * datasets. Keeping one key/option definition per dataset means a fetch on one
 * page is reused by the others within staleTime instead of re-requesting on
 * every navigation.
 */
export const queryKeys = {
  strategies: ["strategies"] as const,
  testingOverview: ["strategy-testing-overview"] as const,
  syncStatus: ["strategy-sync-status"] as const,
} as const;

export const strategiesQueryOptions = {
  queryKey: queryKeys.strategies,
  queryFn: () => StrategyService.list(),
  staleTime: 30_000,
};

export const testingOverviewQueryOptions = {
  queryKey: queryKeys.testingOverview,
  queryFn: () => StrategyTestingService.overview(),
  retry: 0,
  staleTime: 30_000,
};

export const syncStatusQueryOptions = {
  queryKey: queryKeys.syncStatus,
  queryFn: () => StrategySyncService.getStatus(200),
  retry: 0,
  staleTime: 15_000,
};

/** Prefetch the datasets required by a route on hover/focus (no waterfall wait). */
export function prefetchRouteQueries(queryClient: QueryClient, pathname: string): void {
  const path = (pathname || "").split("?")[0].replace(/\/+$/, "") || "/";
  const prefetchStrategies = () => {
    void queryClient.prefetchQuery(strategiesQueryOptions);
  };
  const prefetchTestingAndSync = () => {
    void queryClient.prefetchQuery(testingOverviewQueryOptions);
    void queryClient.prefetchQuery(syncStatusQueryOptions);
  };
  if (path === "/dashboard" || path === "/readiness") {
    prefetchStrategies();
    prefetchTestingAndSync();
    return;
  }
  if (path === "/strategies") {
    prefetchStrategies();
    return;
  }
  if (path === "/testing") {
    void queryClient.prefetchQuery({
      ...testingOverviewQueryOptions,
      staleTime: 15_000,
    });
  }
}
