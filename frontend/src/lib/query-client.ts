import { QueryClient } from "@tanstack/react-query";

/**
 * Shared query defaults.
 *
 * The app previously fetched everything in `useEffect` with no cache, dedupe or
 * stale policy. Central defaults live here so every page behaves the same:
 * 30 s freshness, 5 min retention, one retry, no refetch-on-focus (avoids
 * hammering the API while a user tabs back into the terminal).
 */
export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: 1,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}
