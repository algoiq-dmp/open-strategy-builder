"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { prefetchRouteQueries } from "@/lib/queries";
import { useUIStore } from "@/stores/ui-store";
import type { MenuItem } from "@/types";
import {
  getMenuItemsForRole,
  getRoleWorkspaceLabel,
  getSectionLabel,
  sectionsInOrder,
} from "@/lib/menu-data";
import { BrandLogo } from "@/components/brand";
import { useAuth } from "@/lib/auth-context";
import { useBackendHealth } from "@/hooks/use-backend-health";
import {
  LayoutDashboard,
  PenTool,
  LayoutTemplate,
  BookOpen,
  Settings2,
  Clock,
  Settings,
  Shield,
  Wand2,
  Code2,
  BookText,
  TrendingUp,
  Upload,
  Activity,
  PieChart,
  Crosshair,
  ShieldAlert,
  ShieldCheck,
  ScrollText,
  BarChart3,
  Bell,
  Eye,
  FileBarChart,
  Monitor,
  LibraryBig,
  GitCompare,
  Search,
  X,
  ChevronDown,
  PanelLeftClose,
  PlayCircle,
  LineChart,
  PlugZap,
  FileCog,
  Boxes,
  Radio,
  Sparkles,
  Send,
} from "lucide-react";

const iconMap: Record<string, React.ReactNode> = {
  dashboard: <LayoutDashboard className="h-4 w-4" />,
  strategies: <PenTool className="h-4 w-4" />,
  templates: <LayoutTemplate className="h-4 w-4" />,
  library: <BookOpen className="h-4 w-4" />,
  adjustments: <Settings2 className="h-4 w-4" />,
  versions: <Clock className="h-4 w-4" />,
  settings: <Settings className="h-4 w-4" />,
  admin: <Shield className="h-4 w-4" />,
  builder: <Wand2 className="h-4 w-4" />,
  testing: <ShieldCheck className="h-4 w-4" />,
  compiler: <Code2 className="h-4 w-4" />,
  executions: <PlayCircle className="h-4 w-4" />,
  docs: <BookText className="h-4 w-4" />,
  backtest: <TrendingUp className="h-4 w-4" />,
  import: <Upload className="h-4 w-4" />,
  live: <Activity className="h-4 w-4" />,
  portfolio: <PieChart className="h-4 w-4" />,
  positions: <Crosshair className="h-4 w-4" />,
  risk: <ShieldAlert className="h-4 w-4" />,
  journal: <ScrollText className="h-4 w-4" />,
  market: <LineChart className="h-4 w-4" />,
  alerts: <Bell className="h-4 w-4" />,
  watchlist: <Eye className="h-4 w-4" />,
  reports: <FileBarChart className="h-4 w-4" />,
  monitoring: <Monitor className="h-4 w-4" />,
  knowledge: <LibraryBig className="h-4 w-4" />,
  compare: <GitCompare className="h-4 w-4" />,
  "external-sources": <PlugZap className="h-4 w-4" />,
  "rule-templates": <FileCog className="h-4 w-4" />,
  "strategy-instances": <Boxes className="h-4 w-4" />,
  signals: <Radio className="h-4 w-4" />,
  "ai-builder": <Sparkles className="h-4 w-4" />,
  readiness: <Send className="h-4 w-4" />,
};

// Honest environment label: defaults to LOCAL (non-production) instead of
// implying a PAPER trading environment. Strategy Factory never routes orders.
const ENVIRONMENT_LABEL = (
  process.env.NEXT_PUBLIC_APP_ENV || "local"
).toUpperCase();

const GROUP_PREF_KEY = "osf-sidebar-groups";
/** Sections collapsed on first use — they are the least-used at trading time. */
const DEFAULT_COLLAPSED: Record<string, boolean> = {
  Connectivity: true,
  Manage: true,
};

function loadGroupPrefs(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(GROUP_PREF_KEY);
    if (!raw) return DEFAULT_COLLAPSED;
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return { ...DEFAULT_COLLAPSED, ...parsed };
  } catch {
    return DEFAULT_COLLAPSED;
  }
}

function matches(pathname: string, path: string) {
  return pathname === path || pathname.startsWith(`${path}/`);
}

/** Portal tooltip — the nav's overflow clips absolutely-positioned children. */
function RailTooltip({ label, rect }: { label: string; rect: DOMRect }) {
  return createPortal(
    <span
      role="tooltip"
      style={{ top: rect.top + rect.height / 2, left: rect.right + 8 }}
      className="pointer-events-none fixed z-[var(--z-popover)] -translate-y-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-lg"
    >
      {label}
    </span>,
    document.body,
  );
}

function NavLink({
  item,
  active,
  collapsed,
  badge,
  onNavigate,
}: {
  item: MenuItem;
  active: boolean;
  collapsed: boolean;
  badge?: number;
  onNavigate: () => void;
}) {
  const linkRef = useRef<HTMLAnchorElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tipRect, setTipRect] = useState<DOMRect | null>(null);
  const queryClient = useQueryClient();
  // Sprint 4: warm the shared React Query cache on hover/focus so route
  // navigation does not start a request waterfall.
  const prefetch = () => prefetchRouteQueries(queryClient, item.path);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const showTip = () => {
    if (!collapsed || timerRef.current) return;
    timerRef.current = setTimeout(() => {
      const rect = linkRef.current?.getBoundingClientRect();
      if (rect) setTipRect(rect);
      timerRef.current = null;
    }, 120);
  };

  const hideTip = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setTipRect(null);
  };

  return (
    <Link
      ref={linkRef}
      href={item.path}
      onClick={onNavigate}
      onMouseEnter={() => {
        prefetch();
        if (collapsed) showTip();
      }}
      onMouseLeave={collapsed ? hideTip : undefined}
      onFocus={() => {
        prefetch();
        if (collapsed) showTip();
      }}
      onBlur={collapsed ? hideTip : undefined}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? item.label : undefined}
      className={cn(
        "group relative flex min-h-9 items-center gap-2.5 rounded-md py-2 text-sm font-medium transition-colors focus-visible:outline-none",
        collapsed ? "justify-center px-0" : "px-2.5",
        active
          ? "bg-sidebar-accent/10 text-sidebar-accent"
          : "text-sidebar-foreground hover:bg-muted/50 hover:text-foreground",
      )}
    >
      {active && (
        <span
          aria-hidden="true"
          className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-sidebar-accent"
        />
      )}
      <span className="shrink-0">{iconMap[item.icon] || iconMap.dashboard}</span>
      {!collapsed && <span className="truncate">{item.label}</span>}
      {!collapsed && badge ? (
        <span
          className="ml-auto shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 font-mono text-sm font-medium tabular-nums text-primary"
          aria-label={`${badge} items`}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      ) : null}
      {collapsed && tipRect ? <RailTooltip label={item.label} rect={tipRect} /> : null}
    </Link>
  );
}

export function Sidebar() {
  const { sidebarOpen, setSidebarOpen } = useUIStore();
  const pathname = usePathname() || "";
  const router = useRouter();
  const { user } = useAuth();
  const { state: backendState } = useBackendHealth();

  const asideRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const [filter, setFilter] = useState("");
  const [mounted, setMounted] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [scrollEdges, setScrollEdges] = useState({ up: false, down: false });
  const roleWorkspaceLabel = getRoleWorkspaceLabel(user?.role);

  useEffect(() => {
    setMounted(true);
    setCollapsedGroups(loadGroupPrefs());
  }, []);

  const closeOnMobile = useCallback(() => {
    if (window.innerWidth < 768) setSidebarOpen(false);
  }, [setSidebarOpen]);

  // Role gate: every role gets a different set of tabs/groups. The same
  // role-aware filter drives the sidebar, command palette and tests.
  const visibleItems = useMemo(
    () => getMenuItemsForRole(user?.role),
    [user?.role],
  );

  const query = filter.trim().toLowerCase();
  const matchesFilter = useCallback(
    (label: string) => !query || label.toLowerCase().includes(query),
    [query],
  );

  const firstMatch = useMemo(
    () => visibleItems.find((i) => matchesFilter(i.label)) ?? null,
    [visibleItems, matchesFilter],
  );

  const updateScrollEdges = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    setScrollEdges({
      up: nav.scrollTop > 4,
      down: nav.scrollTop + nav.clientHeight < nav.scrollHeight - 4,
    });
  }, []);

  useEffect(() => {
    updateScrollEdges();
    const nav = navRef.current;
    const observer = new ResizeObserver(updateScrollEdges);
    if (nav) observer.observe(nav);
    window.addEventListener("resize", updateScrollEdges);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateScrollEdges);
    };
  }, [updateScrollEdges, sidebarOpen, query, collapsedGroups]);

  // Reveal the active destination without scrolling the document.
  useEffect(() => {
    if (query) return;
    const nav = navRef.current;
    const link = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !link) return;
    const navRect = nav.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();
    if (linkRect.top < navRect.top) {
      nav.scrollTop -= navRect.top - linkRect.top + 8;
    } else if (linkRect.bottom > navRect.bottom) {
      nav.scrollTop += linkRect.bottom - navRect.bottom + 8;
    }
    updateScrollEdges();
  }, [pathname, sidebarOpen, query, updateScrollEdges]);

  // "/" focuses the filter; Escape clears it (or closes the mobile drawer).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (window.innerWidth >= 768 && sidebarOpen) {
          e.preventDefault();
          searchRef.current?.focus();
        }
      }

      if (e.key === "Escape") {
        if (document.activeElement === searchRef.current || filter) {
          e.preventDefault();
          setFilter("");
          searchRef.current?.blur();
          return;
        }
        if (window.innerWidth < 768) setSidebarOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [filter, sidebarOpen, setSidebarOpen]);

  // Mobile: keep Tab inside the drawer.
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || window.innerWidth >= 768) return;
      const nodes = asideRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled])',
      );
      if (!nodes || nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [sidebarOpen]);

  useEffect(() => {
    if (sidebarOpen && typeof window !== "undefined" && window.innerWidth < 768) {
      asideRef.current?.focus();
    }
  }, [sidebarOpen]);

  // Roving focus: ↑/↓/Home/End inside the nav.
  const handleNavKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const links = Array.from(
      navRef.current?.querySelectorAll<HTMLElement>("a[href]") ?? [],
    );
    if (links.length === 0) return;
    const index = links.indexOf(document.activeElement as HTMLElement);
    if (index === -1) return;
    e.preventDefault();
    const next =
      e.key === "ArrowDown"
        ? Math.min(index + 1, links.length - 1)
        : e.key === "ArrowUp"
          ? Math.max(index - 1, 0)
          : e.key === "Home"
            ? 0
            : links.length - 1;
    links[next]?.focus();
  };

  const toggleGroup = (section: string) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [section]: !prev[section] };
      try {
        localStorage.setItem(GROUP_PREF_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  };

  const initials = (user?.name || "OSF")
    .split(" ")
    .map((n: string) => n[0])
    .join("")
    .substring(0, 2)
    .toUpperCase();

  const badgeFor = (_id: string) => undefined;

  return (
    <>
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-[var(--z-sidebar)] bg-black/60 md:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        ref={asideRef}
        tabIndex={-1}
        className={cn(
          "app-sidebar fixed inset-y-0 left-0 z-[var(--z-sidebar)] flex w-[248px] flex-col border-r border-sidebar-border bg-sidebar transition-[width,transform] duration-200 md:w-[var(--sidebar-w)] md:translate-x-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
        )}
        role="navigation"
        aria-label="Main navigation"
      >
        <div className="flex h-[var(--header-h)] shrink-0 items-center gap-2.5 border-b border-sidebar-border px-3">
          <Link
            href="/dashboard"
            onClick={closeOnMobile}
            className="flex min-w-0 shrink-0 items-center transition-opacity hover:opacity-90 focus-visible:outline-none"
            title="ALGO Strategy Factory by ALGO IQ"
          >
            {sidebarOpen ? (
              <BrandLogo size={30} showTagline={false} decorative />
            ) : (
              <BrandLogo variant="mark" size={30} decorative />
            )}
            <span className="sr-only">ALGO Strategy Factory home</span>
          </Link>
          {sidebarOpen && (
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="ml-auto hidden rounded p-1 text-sidebar-foreground/80 transition-colors hover:bg-muted/50 hover:text-foreground md:flex"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {sidebarOpen && user?.role ? (
          <div
            className="shrink-0 border-b border-sidebar-border px-3 py-1.5"
            data-testid="sidebar-workspace-role"
          >
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-sidebar-border bg-background/40 px-2 py-0.5 text-meta font-medium text-sidebar-foreground">
              <Shield className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{roleWorkspaceLabel}</span>
            </span>
          </div>
        ) : null}

        {sidebarOpen && (
          <div className="shrink-0 border-b border-sidebar-border px-2 py-1.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sidebar-foreground/80"
                aria-hidden="true"
              />
              <input
                ref={searchRef}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && firstMatch) {
                    router.push(firstMatch.path);
                    setFilter("");
                  }
                }}
                placeholder="Filter navigation…"
                aria-label="Filter navigation"
                className="h-8 w-full rounded-md border border-sidebar-border bg-background/60 pl-7 pr-12 text-sm text-foreground placeholder:text-sidebar-foreground/80 focus-visible:border-primary/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
              {filter ? (
                <button
                  type="button"
                  onClick={() => {
                    setFilter("");
                    searchRef.current?.focus();
                  }}
                  aria-label="Clear filter"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-sidebar-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 rounded border border-sidebar-border px-1 font-mono text-xs text-sidebar-foreground/80">
                  /
                </kbd>
              )}
            </div>
          </div>
        )}

        <div className="relative min-h-0 flex-1">
          <nav
            ref={navRef}
            onScroll={updateScrollEdges}
            onKeyDown={handleNavKeyDown}
            className="scrollbar-thin h-full overflow-y-auto px-2 pb-2"
            aria-label="Sidebar navigation"
          >
            {sectionsInOrder.map((section, index) => {
              const items = visibleItems.filter(
                (i) => i.section === section && matchesFilter(i.label),
              );
              if (items.length === 0) return null;
              // Collapsing is a rail-only affordance: the icon rail shows every group.
              const groupCollapsed = sidebarOpen && Boolean(collapsedGroups[section]) && !query;

              return (
                <div
                  key={section}
                  className={cn(
                    index > 0 && !sidebarOpen
                      ? "mt-2 border-t border-sidebar-border pt-2"
                      : index > 0
                        ? "mt-0.5"
                        : "",
                  )}
                >
                  {sidebarOpen ? (
                    <button
                      type="button"
                      onClick={() => toggleGroup(section)}
                      aria-expanded={!groupCollapsed}
                      className="flex w-full items-center justify-between rounded px-2.5 pb-1 pt-2 text-meta font-semibold uppercase tracking-[0.08em] text-sidebar-foreground transition-colors hover:text-foreground focus-visible:outline-none"
                    >
                      <span>{getSectionLabel(section)}</span>
                      <ChevronDown
                        className={cn(
                          "h-3 w-3 transition-transform",
                          groupCollapsed && "-rotate-90",
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  ) : (
                    <span className="sr-only">{section}</span>
                  )}

                  {!groupCollapsed && (
                    <div className="space-y-0.5">
                      {items.map((item) => (
                        <NavLink
                          key={item.id}
                          item={item}
                          active={matches(pathname, item.path)}
                          collapsed={!sidebarOpen}
                          badge={badgeFor(item.id)}
                          onNavigate={closeOnMobile}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {query && !firstMatch && (
              <div className="px-2.5 py-6 text-center">
                <p className="text-xs text-sidebar-foreground">No matches for “{filter}”</p>
                <button
                  type="button"
                  onClick={() => setFilter("")}
                  className="mt-2 text-sm text-sidebar-accent hover:underline"
                >
                  Clear filter
                </button>
              </div>
            )}
          </nav>

          {scrollEdges.up && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-sidebar to-transparent"
            />
          )}
          {scrollEdges.down && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-sidebar to-transparent"
            />
          )}
        </div>

        <div className="shrink-0 border-t border-sidebar-border px-2 py-2">
          <div className={cn("flex items-center gap-2", !sidebarOpen && "justify-center")}>
            <div
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15"
              title={!sidebarOpen ? `${roleWorkspaceLabel} · ${ENVIRONMENT_LABEL} · API ${backendState}` : undefined}
            >
              <span className="text-sm font-medium text-primary">{initials}</span>
            </div>
            {sidebarOpen && (
              <div className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-sm font-medium text-foreground">
                  {user?.name || "Not signed in"}
                </span>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span
                    className={cn(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      backendState === "online"
                        ? "bg-market-neutral"
                        : backendState === "checking"
                          ? "bg-muted-foreground/80"
                          : "bg-market-bearish",
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate font-mono">
                    {ENVIRONMENT_LABEL} ·{" "}
                    {backendState === "online"
                      ? "API UP"
                      : backendState === "checking"
                        ? "…"
                        : "API DOWN"}
                  </span>
                </span>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
