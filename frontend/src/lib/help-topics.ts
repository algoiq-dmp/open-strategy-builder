/**
 * Route → help-article map (Stage 2 — Strategy Creation Platform).
 *
 * Every application page has a detailed help article, and the help surfaced
 * near the page title (PageHeader `helpTopic` / `HelpTrigger`) and from the
 * floating `?` (HelpButton) both resolve through this file.
 * `__tests__/help-coverage.test.ts` scans `src/app/**\/page.tsx` and fails if
 * a page route is added without a detailed article, or a topic id is unknown.
 */
export const PAGE_HELP_TOPICS: Record<string, string> = {
  // Getting started / public pages
  "/dashboard": "dashboard",
  "/login": "login",
  "/about": "about",
  "/guidelines": "guidelines",
  "/docs": "docs-hub",
  "/knowledge": "knowledge-base",

  // Factory workflow
  "/strategies": "strategies",
  "/readiness": "kuber-alpha-readiness",
  "/builder": "builder-overview",
  "/testing": "strategy-testing",

  // Build
  "/ai-builder": "ai-builder",
  "/external-sources": "external-sources",
  "/rule-templates": "rule-templates",
  "/templates": "templates",
  "/library": "library",
  "/compare": "compare",

  // Validate
  "/compiler/sessions": "compiler",
  "/backtest": "backtesting",
  "/import": "builder-import",

  // Connectivity & Documentation
  "/connectivity": "connectivity",

  // Manage
  "/versions": "versions",
  "/adjustments": "adjustment-studio",
  "/settings": "settings-guide",
  "/admin": "admin-overview",
  "/admin/users": "user-management",
  "/admin/roles": "role-management",
};

/**
 * Dynamic routes inherit the topic of their detail surface. Longest prefix
 * wins (e.g. `/compiler/sessions/abc` → `compiler-session`).
 */
const PREFIX_HELP_TOPICS: Array<[prefix: string, topic: string]> = [
  ["/testing/", "strategy-testing-detail"],
  ["/external-sources/", "external-sources-detail"],
  ["/strategies/", "strategy-details"],
  ["/compiler/sessions/", "compiler-session"],
  ["/docs/", "docs-article"],
];

/** Public marketing pages own their documentation and do not use the app help. */
const EXCLUDED_PREFIXES = ["/strategy-factory"];

export function getHelpTopicForPath(pathname: string | null | undefined): string | null {
  if (!pathname) return null;

  const path = (pathname.split("?")[0].split("#")[0].replace(/\/+$/, "") || "/").toLowerCase();

  if (EXCLUDED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
    return null;
  }

  const exact = PAGE_HELP_TOPICS[path];
  if (exact) return exact;

  const matches = PREFIX_HELP_TOPICS.filter(([prefix]) => path.startsWith(prefix)).sort(
    (a, b) => b[0].length - a[0].length,
  );
  return matches.length > 0 ? matches[0][1] : null;
}
