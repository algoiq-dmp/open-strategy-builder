import { describe, it, expect, beforeEach } from "vitest";
import fs from "fs";
import path from "path";
import {
  categoryIcons,
  categoryLabels,
  getArticleById,
  helpArticles,
  helpCategories,
  type HelpCategory,
} from "@/data/help-content";
import { PAGE_HELP_TOPICS, getHelpTopicForPath } from "@/lib/help-topics";
import { pageHelpDetails } from "@/data/help-page-details";
import { menuItems } from "@/lib/menu-data";
import { useHelpStore } from "@/stores/help-store";

/**
 * Help coverage guard.
 *
 * Every application page (including detail routes) must resolve to a detailed
 * help article and carry a visible inline help trigger. Every article must be
 * reachable from the help panel's category browser. Adding a page without
 * help — or referencing a topic id that does not exist — fails CI.
 */

const APP_ROUTES = [
  "/dashboard",
  "/login",
  "/about",
  "/guidelines",
  "/docs",
  "/knowledge",
  "/strategies",
  "/readiness",
  "/builder",
  "/testing",
  "/ai-builder",
  "/external-sources",
  "/rule-templates",
  "/templates",
  "/library",
  "/compiler/sessions",
  "/backtest",
  "/import",
  "/compare",
  "/connectivity",
  "/versions",
  "/adjustments",
  "/settings",
  "/admin",
  "/admin/users",
  "/admin/roles",
];

const DYNAMIC_ROUTES: Array<[string, string]> = [
  ["/testing/abc-123", "strategy-testing-detail"],
  ["/external-sources/abc-123", "external-sources-detail"],
  ["/strategies/abc-123/docs", "strategy-details"],
  ["/compiler/sessions/abc-123", "compiler-session"],
  ["/docs/some-slug", "docs-article"],
];

interface DiscoveredPage {
  route: string;
  source: string;
}

/**
 * Scan the real `src/app` tree so a newly added page cannot bypass help
 * coverage. Redirect-only routes and the public `/strategy-factory/*`
 * marketing site are excluded (the microsite owns its own docs).
 */
function discoverApplicationPages(): DiscoveredPage[] {
  const appDir = path.resolve(process.cwd(), "src", "app");
  const pages: DiscoveredPage[] = [];

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (entry.name !== "page.tsx") continue;
      const rel = path.relative(appDir, full).replace(/\\/g, "/");
      const withoutPage = rel.slice(0, -"/page.tsx".length);
      const route = withoutPage ? `/${withoutPage}` : "/";
      if (route === "/" || route.startsWith("/strategy-factory")) continue;
      const source = fs.readFileSync(full, "utf8");
      const redirectOnly =
        /\bredirect\s*\(/.test(source) &&
        !/HelpTrigger|PageHeader|AppShell/.test(source);
      if (redirectOnly) continue;
      pages.push({ route, source });
    }
  };

  walk(appDir);
  return pages.sort((a, b) => a.route.localeCompare(b.route));
}

const DISCOVERED_PAGES = discoverApplicationPages();
const DISCOVERED_ROUTES = DISCOVERED_PAGES.map((page) => page.route);

describe("help coverage", () => {
  it("maps every application route to an article that exists", () => {
    for (const route of APP_ROUTES) {
      const topic = PAGE_HELP_TOPICS[route];
      expect(topic, `no help topic for ${route}`).toBeTruthy();
      expect(getArticleById(topic!), `article "${topic}" for ${route} is missing`).toBeDefined();
    }
  });

  it("has no route entries outside the audited application routes", () => {
    expect(Object.keys(PAGE_HELP_TOPICS).sort()).toEqual([...APP_ROUTES].sort());
  });

  it("discovers every real app page (including dynamic pages) and maps it to help", () => {
    expect(DISCOVERED_ROUTES.length).toBeGreaterThanOrEqual(APP_ROUTES.length);
    for (const route of DISCOVERED_ROUTES) {
      const topic = getHelpTopicForPath(route);
      expect(topic, `no help topic resolves for page ${route}`).toBeTruthy();
      expect(getArticleById(topic!), `article "${topic}" for page ${route} is missing`).toBeDefined();
    }
    // APP_ROUTES must not drift into a hand-written list that omits real pages.
    const discovered = new Set(DISCOVERED_ROUTES);
    for (const route of APP_ROUTES) {
      expect(discovered.has(route), `APP_ROUTES lists "${route}" which is not a discoverable page`).toBe(true);
    }
  });

  it("provides a visible inline help trigger on every application page", () => {
    for (const page of DISCOVERED_PAGES) {
      expect(
        /helpTopic=|HelpTrigger/.test(page.source),
        `${page.route} has no inline PageHeader helpTopic or HelpTrigger`,
      ).toBe(true);
    }
  });

  it("resolves dynamic routes to their parent surface", () => {
    for (const [path, topic] of DYNAMIC_ROUTES) {
      expect(getHelpTopicForPath(path)).toBe(topic);
    }
    expect(getHelpTopicForPath("/unknown/route")).toBeNull();
    expect(getHelpTopicForPath("/strategy-factory/api")).toBeNull();
    expect(getHelpTopicForPath("/dashboard/")).toBe("dashboard");
    expect(getHelpTopicForPath("/signals?status=HELD")).toBeNull();
    expect(getHelpTopicForPath("/positions")).toBeNull();
  });

  it("makes every article category browsable in the help panel", () => {
    const categoriesUsed: HelpCategory[] = Array.from(
      new Set<HelpCategory>(helpArticles.map((article) => article.category)),
    );
    for (const category of categoriesUsed) {
      expect(helpCategories, `category "${category}" is not listed in helpCategories`).toContain(category);
      expect(categoryLabels[category]).toBeTruthy();
      expect(categoryIcons[category]).toBeTruthy();
    }
    // helpCategories must not list a category with zero articles
    for (const category of helpCategories) {
      expect(helpArticles.some((article) => article.category === category), `category "${category}" has no articles`).toBe(true);
    }
  });

  it("has unique article ids and every related topic resolves", () => {
    const ids = helpArticles.map((article) => article.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const article of helpArticles) {
      for (const related of article.relatedTopics) {
        expect(getArticleById(related), `"${article.id}" links to missing related topic "${related}"`).toBeDefined();
      }
      expect(article.sections.length, `"${article.id}" has no sections`).toBeGreaterThan(0);
    }
  });

  it("gives every page-mapped article detailed, actionable content", () => {
    for (const route of APP_ROUTES) {
      const topic = PAGE_HELP_TOPICS[route];
      const article = getArticleById(topic!);
      expect(article, `article "${topic}" for ${route} is missing`).toBeDefined();
      expect(
        article!.sections.length,
        `${route} help article "${topic}" needs at least 4 sections`,
      ).toBeGreaterThanOrEqual(4);
      const totalChars = article!.sections.reduce(
        (sum, section) => sum + section.heading.length + section.body.length,
        0,
      );
      expect(
        totalChars,
        `${route} help article "${topic}" is too short (${totalChars} chars)`,
      ).toBeGreaterThanOrEqual(600);
    }
  });

  it("provides detailed per-page working playbooks and a downloadable Detailed Help PDF", () => {
    const pageTopics = new Set<string>([
      ...Object.values(PAGE_HELP_TOPICS),
      ...DYNAMIC_ROUTES.map(([, topic]) => topic),
    ]);
    for (const topic of Array.from(pageTopics)) {
      const extra = pageHelpDetails[topic];
      expect(extra, `page topic "${topic}" has no detailed page playbook`).toBeDefined();
      expect(extra!.length, `page topic "${topic}" needs at least 2 detailed playbook sections`).toBeGreaterThanOrEqual(2);
      const article = getArticleById(topic);
      expect(article, `article "${topic}" is missing`).toBeDefined();
      expect(article!.sections.length, `page article "${topic}" needs at least 6 sections after merging details`).toBeGreaterThanOrEqual(6);
      const totalChars = article!.sections.reduce((sum, s) => sum + s.heading.length + s.body.length, 0);
      expect(totalChars, `page article "${topic}" needs at least 1800 chars of detailed help`).toBeGreaterThanOrEqual(1800);
      const headings = article!.sections.map((s) => s.heading);
      expect(new Set(headings).size, `page article "${topic}" has duplicate section headings`).toBe(headings.length);
    }
    const pdfPath = path.resolve(process.cwd(), "public", "help", "Strategy-Factory-Detailed-Help-Guide.pdf");
    expect(fs.existsSync(pdfPath), "public Detailed Help PDF is missing; run npm run build:help-pdf").toBe(true);
    expect(fs.statSync(pdfPath).size).toBeGreaterThan(50_000);
    const panel = fs.readFileSync(path.resolve(process.cwd(), "src", "components", "help", "help-panel.tsx"), "utf8");
    expect(panel).toContain("/help/Strategy-Factory-Detailed-Help-Guide.pdf");
    const docsPage = fs.readFileSync(path.resolve(process.cwd(), "src", "app", "docs", "page.tsx"), "utf8");
    expect(docsPage).toContain("/help/Strategy-Factory-Detailed-Help-Guide.pdf");
  });

  it("maps every sidebar destination to an existing help article", () => {
    for (const item of menuItems) {
      const topic = PAGE_HELP_TOPICS[item.path];
      expect(topic, `sidebar item ${item.id} (${item.path}) has no help topic`).toBeTruthy();
      expect(getArticleById(topic!), `article "${topic}" for sidebar item ${item.id} is missing`).toBeDefined();
    }
  });

  it("keeps the primary sidebar focused on build, test, readiness and the Strategy Bank", () => {
    const factoryItems = menuItems.filter((item) => item.section === "Factory");
    expect(factoryItems.map((item) => item.path)).toEqual([
      "/dashboard",
      "/strategies",
      "/builder",
      "/testing",
      "/readiness",
    ]);
  });

  it("includes detailed integration and platform-operations help", () => {
    const article = getArticleById("kuber-alpha-integration");
    expect(article).toBeDefined();
    expect(article!.sections.length).toBeGreaterThanOrEqual(5);
    expect(article!.keywords).toContain("kuber alpha");
    expect(article!.sections.some((s) => /Gate 4|NOT authorised/i.test(s.body))).toBe(true);
  });

  it("documents the Kuber Alpha handoff page and readiness score in detail", () => {
    const article = getArticleById("kuber-alpha-readiness");
    expect(article).toBeDefined();
    expect(article!.sections.length).toBeGreaterThanOrEqual(5);
    expect(article!.keywords).toContain("readiness score");
    expect(article!.sections.some((s) => /never activates|Import never activates/i.test(s.body))).toBe(true);
    expect(article!.sections.some((s) => /Queue sync|Retry sync/i.test(s.body))).toBe(true);
    expect(article!.sections.some((s) => /Readiness score/i.test(s.heading) && /Hard caps/i.test(s.body))).toBe(true);
    expect(article!.keywords).toContain("kavach parameters");
    expect(article!.keywords).toContain("adjustment trades");
    expect(
      article!.sections.some(
        (s) => /Strategy Builder readiness/i.test(s.heading) && /Kavach/i.test(s.body) && /25/.test(s.body),
      ),
    ).toBe(true);
    expect(
      article!.sections.some(
        (s) => /Kavach parameters/i.test(s.body) && /read-only/i.test(s.body) && /never/i.test(s.body),
      ),
    ).toBe(true);
    const dashboard = getArticleById("dashboard");
    expect(dashboard!.sections.some((s) => /Overall readiness/i.test(s.body))).toBe(true);
    const builder = getArticleById("builder-overview");
    expect(builder).toBeDefined();
    expect(builder!.sections.some((s) => /Builder readiness/i.test(s.heading) && /Kavach/i.test(s.body))).toBe(true);
    const details = getArticleById("strategy-details");
    expect(details).toBeDefined();
    expect(details!.sections.some((s) => /Builder readiness/i.test(s.heading) && /Kavach/i.test(s.body))).toBe(true);
  });

  it("covers the builder steps and the AI / external modes in detail", () => {
    const stepTopics = [
      "builder-overview",
      "family-selection",
      "leg-builder",
      "entry-rules",
      "strike-config",
      "hedging",
      "adjustments-concept",
      "risk-rules",
      "exit-strategies",
      "journal",
      "outputs",
    ];
    for (const id of stepTopics) {
      const article = getArticleById(id);
      expect(article, `missing builder article "${id}"`).toBeDefined();
      expect(article!.sections.length).toBeGreaterThanOrEqual(2);
    }
    for (const id of ["ai-builder", "external-sources", "external-sources-detail", "rule-templates", "connectivity"]) {
      const article = getArticleById(id);
      expect(article, `missing article "${id}"`).toBeDefined();
      expect(article!.sections.length, `"${id}" should be detailed`).toBeGreaterThanOrEqual(4);
    }
  });
});

describe("help store navigation", () => {
  beforeEach(() => {
    useHelpStore.setState({ open: false, view: "home", currentTopicId: null, searchQuery: "" });
  });

  it("opens the page article directly when given a topic", () => {
    useHelpStore.getState().openPanel("dashboard");
    expect(useHelpStore.getState()).toMatchObject({ open: true, view: "article", currentTopicId: "dashboard" });
  });

  it("opens the help home when no topic is given", () => {
    useHelpStore.getState().openPanel();
    expect(useHelpStore.getState()).toMatchObject({ open: true, view: "home", currentTopicId: null });
  });
});
