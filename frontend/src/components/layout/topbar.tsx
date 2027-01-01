"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/stores/ui-store";
import { useAuth } from "@/lib/auth-context";
import { ThemeToggle } from "@/components/theme-toggle";
import { menuItems } from "@/lib/menu-data";
import { useHelpStore } from "@/stores/help-store";
import { getHelpTopicForPath } from "@/lib/help-topics";
import { Menu, Plus, Search, LogOut, Settings as SettingsIcon, ExternalLink, Keyboard, HelpCircle, Maximize2, Minimize2 } from "lucide-react";
import { BrandLogo } from "@/components/brand";
import { useToast } from "@/components/ui";

// Honest environment label: defaults to LOCAL (non-production) instead of
// implying a PAPER trading environment. Strategy Factory never routes orders.
const ENVIRONMENT_LABEL = (
  process.env.NEXT_PUBLIC_APP_ENV || "local"
).toUpperCase();
const IS_LIVE = ENVIRONMENT_LABEL === "LIVE" || ENVIRONMENT_LABEL === "PRODUCTION";

function resolveRoute(pathname: string): { section?: string; page?: string } {
  if (pathname === "/compiler") {
    return { section: "Validate", page: "Strategy Compiler" };
  }
  // Longest prefix wins so nested routes (e.g. /admin/users, /docs/slug)
  // resolve to the most specific destination instead of their parent.
  let best: (typeof menuItems)[number] | null = null;
  for (const item of menuItems) {
    const matches =
      pathname === item.path || pathname.startsWith(`${item.path}/`);
    if (!matches) continue;
    if (!best || item.path.length > best.path.length) best = item;
  }
  if (best) {
    return { section: best.section ?? "Account", page: best.label };
  }
  if (pathname === "/readiness") {
    return { section: "Factory", page: "Kuber Alpha Readiness" };
  }
  return { section: "Factory" };
}

export function openCommandPalette() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("osf-open-palette"));
}

export function Topbar() {
  const { sidebarOpen, toggleSidebar, focusMode, toggleFocusMode } = useUIStore();
  const pathname = usePathname() || "/dashboard";
  const router = useRouter();
  const { user, logout, hasAccess } = useAuth();
  const { addToast } = useToast();
  const route = useMemo(() => resolveRoute(pathname), [pathname]);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const initials = (user?.name || "OSF")
    .split(" ")
    .map((n: string) => n[0])
    .join("")
    .substring(0, 2)
    .toUpperCase();

  const handleLogout = async () => {
    setMenuOpen(false);
    const ok = await logout();
    if (ok) {
      router.push("/login");
    } else {
      addToast({
        type: "error",
        title: "Sign out failed",
        message: "The server could not revoke your session; you are still signed in. Check your connection and try again.",
      });
    }
  };

  return (
    <header className="app-topbar fixed inset-x-0 top-0 z-[var(--z-header)] h-[var(--header-h)] border-b border-border/60 bg-background transition-[left] duration-200 md:left-[var(--sidebar-w)]">
      <div className="flex h-full items-center gap-2 px-3 sm:px-4">
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={sidebarOpen ? "Collapse navigation" : "Expand navigation"}
          aria-expanded={sidebarOpen}
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none"
        >
          <Menu className="h-4 w-4" />
        </button>

        <Link
          href="/dashboard"
          title="ALGO Strategy Factory by ALGO IQ"
          className="flex shrink-0 items-center md:hidden"
        >
          <BrandLogo size={26} showTagline={false} decorative />
          <span className="sr-only">ALGO Strategy Factory home</span>
        </Link>

        <div className="flex min-w-0 items-baseline gap-2">
          {route.page ? (
            <>
              <span className="hidden truncate text-xs text-muted-foreground sm:inline">
                {route.section}
              </span>
              <span
                className="hidden text-xs text-muted-foreground sm:inline"
                aria-hidden="true"
              >
                /
              </span>
              <span className="truncate text-sm font-medium text-foreground">
                {route.page}
              </span>
            </>
          ) : (
            <span className="truncate text-sm font-medium text-foreground">
              {route.section}
            </span>
          )}
        </div>

        <div className="flex-1" />

        <div
          className="hidden items-center gap-1 xl:flex"
          data-testid="topbar-quick-actions"
          aria-label="Quick actions"
        >
          <Link
            href="/strategies"
            className="rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Strategy Bank
          </Link>
          <Link
            href="/testing"
            className="rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Test &amp; Validate
          </Link>
          <Link
            href="/readiness"
            className="rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Readiness
          </Link>
          {hasAccess("trader") ? (
            <Link
              href="/builder?new=1"
              className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> New Strategy
            </Link>
          ) : null}
        </div>

        <button
          type="button"
          onClick={openCommandPalette}
          className="hidden items-center justify-between gap-2 rounded-md border border-border/60 bg-muted/30 px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:border-border hover:text-foreground sm:flex xl:min-w-[220px] 2xl:min-w-[280px]"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          <span className="hidden md:inline">Search or jump to a page</span>
        </button>

        <span
          className={cn(
            "hidden rounded border px-1.5 py-0.5 font-mono text-xs font-semibold tracking-wide md:inline",
            IS_LIVE
              ? "border-market-bearish/40 bg-market-bearish/10 text-market-bearish"
              : "border-border/60 bg-muted/30 text-muted-foreground",
          )}
          title={
            IS_LIVE
              ? "Deployment environment label — Strategy Factory still never routes orders"
              : "Non-production environment label — Strategy Factory never routes orders or runs paper trading"
          }
        >
          {ENVIRONMENT_LABEL}
        </span>

        <div className="flex items-center gap-1 border-l border-border/40 pl-1">
          <button
            type="button"
            onClick={toggleFocusMode}
            data-testid="focus-mode-toggle"
            aria-label={focusMode ? "Exit focus mode" : "Enter focus mode"}
            aria-pressed={focusMode}
            title={focusMode ? "Exit focus mode (Esc)" : "Focus mode (Ctrl+Shift+F)"}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {focusMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <ThemeToggle />
        </div>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Account menu"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/15 text-sm font-medium text-primary transition-colors hover:bg-primary/25 focus-visible:outline-none"
          >
            {initials}
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Account"
              className="absolute right-0 top-[calc(100%+8px)] w-56 overflow-hidden rounded-lg border border-border bg-popover p-1 shadow-xl"
            >
              <div className="border-b border-border/60 px-3 py-2">
                <p className="truncate text-sm font-medium text-foreground">
                  {user?.name || "Not signed in"}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {user?.email || "offline session"}
                </p>
                {user?.role && (
                  <p className="mt-1 inline-block rounded bg-muted/50 px-1.5 py-0.5 text-xs uppercase tracking-wide text-muted-foreground">
                    {user.role} · {ENVIRONMENT_LABEL}
                  </p>
                )}
              </div>

              <Link
                href="/strategy-factory"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted"
              >
                <ExternalLink className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                Platform overview
              </Link>

              <Link
                href="/settings"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted"
              >
                <SettingsIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                Settings
              </Link>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  useHelpStore.getState().openPanel(getHelpTopicForPath(pathname) ?? undefined);
                }}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-muted"
              >
                <HelpCircle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                Help for this page
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  window.dispatchEvent(new CustomEvent("osf-open-shortcuts"));
                }}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-muted"
              >
                <Keyboard className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                Keyboard shortcuts
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={handleLogout}
                className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-muted"
              >
                <LogOut className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
