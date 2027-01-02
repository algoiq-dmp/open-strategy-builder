"use client";

import React, { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { useUIStore } from "@/stores/ui-store";

/**
 * Routes that supply their own chrome (auth, marketing microsite, landing).
 * Everything else is rendered inside the persistent application shell.
 */
const CHROMELESS_PREFIXES = ["/login", "/about", "/guidelines", "/strategy-factory"];

const SIDEBAR_PREF_KEY = "osf-sidebar";

function isChromeless(pathname: string): boolean {
  if (pathname === "/") return true;
  return CHROMELESS_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

export function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const {
    sidebarOpen,
    setSidebarOpen,
    density,
    focusMode,
    setFocusMode,
    toggleFocusMode,
    cycleDensity,
  } = useUIStore();
  const [prefReady, setPrefReady] = React.useState(false);
  const previousPathRef = useRef(pathname);

  // Route-change accessibility: move keyboard/screen-reader focus to the main
  // landmark and restore scroll position after client-side navigation. The
  // initial page load and in-page hash links are left untouched.
  useEffect(() => {
    const previousPath = previousPathRef.current;
    previousPathRef.current = pathname;
    if (previousPath === pathname) return;
    if (isChromeless(pathname)) return;
    if (typeof window !== "undefined" && window.location.hash) return;
    const main = document.getElementById("main");
    if (main) {
      main.focus({ preventScroll: true });
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }
  }, [pathname]);

  // Restore the persisted rail state; default to collapsed on small screens.
  useEffect(() => {
    const isDesktop = window.innerWidth >= 768;
    if (!isDesktop) {
      // The saved preference is a desktop rail state; never force the mobile
      // drawer open from it.
      setSidebarOpen(false);
      setPrefReady(true);
      return;
    }
    try {
      const saved = localStorage.getItem(SIDEBAR_PREF_KEY);
      if (saved === "open" || saved === "collapsed") {
        setSidebarOpen(saved === "open");
        setPrefReady(true);
        return;
      }
    } catch {
      /* storage unavailable */
    }
    setSidebarOpen(true);
    setPrefReady(true);
  }, [setSidebarOpen]);

  // Persist desktop rail intent only.
  useEffect(() => {
    if (!prefReady || typeof window === "undefined" || window.innerWidth < 768) return;
    try {
      localStorage.setItem(SIDEBAR_PREF_KEY, sidebarOpen ? "open" : "collapsed");
    } catch {
      /* storage unavailable */
    }
  }, [sidebarOpen, prefReady]);

  // Apply display preferences to <html> so CSS tokens and global rules react.
  useEffect(() => {
    document.documentElement.setAttribute("data-density", density);
  }, [density]);

  useEffect(() => {
    document.documentElement.setAttribute("data-focus-mode", focusMode ? "true" : "false");
  }, [focusMode]);

  // Keyboard shortcuts: Ctrl/Cmd+Shift+F toggles focus mode; Escape exits it;
  // Ctrl/Cmd+Shift+D cycles density (compact / comfortable / presentation).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFocusMode();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        cycleDensity();
        return;
      }
      if (e.key === "Escape" && focusMode) {
        setFocusMode(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusMode, setFocusMode, toggleFocusMode, cycleDensity]);

  const chromeless = isChromeless(pathname);

  if (chromeless) {
    return <div className="marketing-root min-h-dvh bg-background text-foreground">{children}</div>;
  }

  return (
    <div
      className="min-h-dvh bg-background text-foreground"
      data-sidebar={sidebarOpen ? "open" : "collapsed"}
      data-focus-mode={focusMode ? "true" : "false"}
    >
      <Sidebar />
      <Topbar />
      {focusMode && (
        <button
          type="button"
          data-testid="focus-mode-exit"
          onClick={() => setFocusMode(false)}
          className="fixed right-4 top-4 z-[var(--z-toast)] inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground shadow-lg transition-colors hover:bg-muted"
          aria-label="Exit focus mode"
          title="Exit focus mode (Esc)"
        >
          Exit focus mode
        </button>
      )}
      <main
        id="main"
        tabIndex={-1}
        className="min-h-dvh pt-[var(--header-h)] transition-[padding] duration-200 md:pl-[var(--sidebar-w)] focus:outline-none"
      >
        {children}
      </main>
    </div>
  );
}
