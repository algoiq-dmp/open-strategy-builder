"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import {
  Card, CardHeader, CardTitle, CardDescription, CardContent,
  Label, Switch, Button,
  AnimatedPage, useToast,
} from "@/components/ui";
import { useAuth, RequireRole } from "@/lib/auth-context";
import { PageHeader } from "@/components/layout";
import { useTheme } from "next-themes";
import { useUIStore } from "@/stores/ui-store";
import { KuberAlphaIntegrationCard } from "@/components/settings/kuber-alpha-integration-card";
import { ConnectivityConsole } from "@/components/connectivity/connectivity-console";

const SETTINGS_KEY = "osf-settings";

type Settings = {
  darkMode: boolean;
  compactMode: boolean;
  autoValidate: boolean;
  requireExit: boolean;
};

const defaultSettings: Settings = {
  darkMode: true, compactMode: false, autoValidate: true, requireExit: true,
};

function loadSettings(): Settings {
  if (typeof window === "undefined") return defaultSettings;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    // Older builds stored an LLM API key in localStorage; scrub it and only
    // keep the local UI preferences. Provider settings are server-side.
    const { llmProvider, llmBaseUrl, llmModel, llmApiKey, ...prefs } = parsed ?? {};
    if (raw && (llmProvider || llmBaseUrl || llmModel || llmApiKey)) {
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...defaultSettings, ...prefs }));
      } catch { /* storage full */ }
    }
    return { ...defaultSettings, ...prefs };
  } catch { return defaultSettings; }
}

function saveSettings(s: Settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* storage full */ }
}

export default function SettingsPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { setTheme, resolvedTheme } = useTheme();
  const setStoreTheme = useUIStore((s) => s.setTheme);
  const density = useUIStore((s) => s.density);
  const setDensity = useUIStore((s) => s.setDensity);
  const focusMode = useUIStore((s) => s.focusMode);
  const toggleFocusMode = useUIStore((s) => s.toggleFocusMode);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [mounted, setMounted] = useState(false);
  const [activeSection, setActiveSection] = useState("settings-appearance");
  const isAdmin = user?.role === "admin";

  const navItems = [
    { id: "settings-appearance", label: "Appearance" },
    { id: "settings-validation", label: "Validation defaults" },
    { id: "settings-connectivity", label: "Engine connectivity" },
    { id: "settings-api", label: "API & connectivity" },
    { id: "settings-ai", label: "AI / LLM provider" },
    ...(isAdmin
      ? [
          { id: "settings-kuber-alpha", label: "Kuber Alpha integration" },
          { id: "settings-admin", label: "Admin settings" },
        ]
      : []),
  ];

  useEffect(() => setMounted(true), []);

  // Scroll-spy: highlight the section currently in view in the sticky rail.
  useEffect(() => {
    const update = () => {
      const headerOffset = 56 + 120;
      let current = navItems[0]?.id ?? "";
      for (const item of navItems) {
        const el = document.getElementById(item.id);
        if (el && el.getBoundingClientRect().top <= headerOffset) current = item.id;
      }
      setActiveSection(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  // Keep the switch in sync with the actual theme (the header toggle can change it).
  useEffect(() => {
    if (!mounted) return;
    const isDark = resolvedTheme === "dark";
    setSettings((s) => (s.darkMode === isDark ? s : { ...s, darkMode: isDark }));
  }, [mounted, resolvedTheme]);

  const applyTheme = (dark: boolean) => {
    const next = dark ? "dark" : "light";
    setTheme(next);
    setStoreTheme(next);
    setSettings((s) => {
      const n = { ...s, darkMode: dark };
      saveSettings(n);
      return n;
    });
  };

  return (
    <>
      <AppShell>
        <AnimatedPage>
          <div className="w-full space-y-4" data-testid="settings-management">
            <PageHeader helpTopic="settings-guide" title="Settings" className="pb-0" />

            <div className="management-shell">
              <aside
                className="management-rail rounded-lg border border-border/60 bg-card p-3"
                data-testid="settings-nav"
                aria-label="Settings sections"
              >
                <div className="mb-2 border-b border-border/40 pb-2">
                  <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                    Settings
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Signed in as <span className="font-medium text-foreground">{user?.name}</span> ({user?.role})
                  </p>
                </div>
                <nav className="space-y-0.5">
                  {navItems.map((item) => (
                    <a
                      key={item.id}
                      href={`#${item.id}`}
                      onClick={() => setActiveSection(item.id)}
                      aria-current={activeSection === item.id ? "location" : undefined}
                      data-testid="settings-nav-link"
                      data-active={activeSection === item.id ? "true" : "false"}
                      className={`management-rail__link ${
                        activeSection === item.id ? "bg-primary/10 font-semibold text-primary" : ""
                      }`}
                    >
                      {item.label}
                    </a>
                  ))}
                </nav>
                <p className="mt-3 border-t border-border/40 pt-2 text-xs leading-5 text-muted-foreground">
                  Preferences are local to this browser; provider credentials are sealed server-side.
                </p>
              </aside>

              <div
                className="grid gap-4 xl:grid-cols-2 2xl:gap-[var(--content-gap)]"
                data-testid="settings-cards"
              >
                <Card
                  id="settings-appearance"
                  className="scroll-mt-[calc(var(--header-h)+var(--content-py))] border border-border/50 bg-[hsl(var(--surface))]"
                >
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base font-semibold">Appearance</CardTitle>
                    <CardDescription className="text-sm">Theme and display preferences</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <Label className="text-xs">Dark Mode</Label>
                        <p className="text-sm text-muted-foreground">Switch the whole application theme</p>
                      </div>
                      <Switch
                        checked={mounted ? resolvedTheme === "dark" : settings.darkMode}
                        onCheckedChange={applyTheme}
                        aria-label="Toggle dark mode"
                      />
                    </div>
                    <div className="space-y-1.5 border-t border-border/40 pt-3">
                      <Label htmlFor="density-select" className="text-xs">Interface density</Label>
                      <p className="text-sm text-muted-foreground">
                        Compact fits more rows; Presentation scales spacing and type for wall-screen review.
                      </p>
                      <select
                        id="density-select"
                        data-testid="density-select"
                        value={density}
                        onChange={(e) => setDensity(e.target.value as "compact" | "comfortable" | "presentation")}
                        className="h-8 w-full rounded-md border border-border/60 bg-background px-2.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-56"
                      >
                        <option value="compact">Compact</option>
                        <option value="comfortable">Comfortable (default)</option>
                        <option value="presentation">Presentation</option>
                      </select>
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t border-border/40 pt-3">
                      <div>
                        <Label className="text-xs">Focus mode</Label>
                        <p className="text-sm text-muted-foreground">
                          Hide the navigation rail and top bar for a full 1920×1080 workspace.
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        data-testid="focus-mode-setting"
                        onClick={toggleFocusMode}
                        aria-pressed={focusMode}
                      >
                        {focusMode ? "Exit focus mode" : "Enter focus mode"}
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                <Card
                  id="settings-validation"
                  className="scroll-mt-[calc(var(--header-h)+var(--content-py))] border border-border/50 bg-[hsl(var(--surface))]"
                >
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base font-semibold">Validation Defaults</CardTitle>
                    <CardDescription className="text-sm">Default validation behavior</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <Label className="text-xs">Auto-validate on save</Label>
                        <p className="text-sm text-muted-foreground">Run validation when saving strategy</p>
                      </div>
                      <Switch aria-label="Auto-validate on save" checked={settings.autoValidate} onCheckedChange={(v) => setSettings((s) => { const n = { ...s, autoValidate: v }; saveSettings(n); return n; })} />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <Label className="text-xs">Require exit rules</Label>
                        <p className="text-sm text-muted-foreground">Exit rules must be configured</p>
                      </div>
                      <Switch aria-label="Require exit rules" checked={settings.requireExit} onCheckedChange={(v) => setSettings((s) => { const n = { ...s, requireExit: v }; saveSettings(n); return n; })} />
                    </div>
                    <div className="pt-1">
                      <Button size="sm" className="text-sm h-7" onClick={() => { saveSettings(settings); addToast({ type: "success", title: "Settings saved" }); }}>
                        Save Preferences
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                <Card
                  id="settings-connectivity"
                  className="scroll-mt-[calc(var(--header-h)+var(--content-py))] border border-border/50 bg-[hsl(var(--surface))] xl:col-span-2"
                >
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base font-semibold">Engine Connectivity &amp; Documentation</CardTitle>
                    <CardDescription className="text-sm">
                      Read-only Lakshmi feed status, engine registry, preserved Vega documentation and integration contracts
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3">
                    <p className="max-w-3xl text-xs text-muted-foreground">
                      Lakshmi market-data connectivity, the engine registry and preserved Vega / Lakshmi / integration
                      documentation live in Engine Connectivity. Trading operations, orders and execution are handled
                      exclusively in Kuber Alpha.
                    </p>
                    <Link
                      href="/connectivity"
                      className="inline-flex h-7 shrink-0 items-center rounded-md border border-border px-2.5 text-sm font-medium text-foreground hover:bg-muted"
                    >
                      Open Engine Connectivity
                    </Link>
                  </CardContent>
                </Card>

                <Card
                  id="settings-api"
                  className="scroll-mt-[calc(var(--header-h)+var(--content-py))] border border-border/50 bg-[hsl(var(--surface))] xl:col-span-2"
                >
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base font-semibold">API &amp; Connectivity</CardTitle>
                    <CardDescription className="text-sm">
                      API key lifecycle, Screener Master API keys, DXCC engine information/live status, Kuber Alpha &amp; DXCC connections, heartbeat/recovery and docs — no live trading, no positions, no trade imports
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ConnectivityConsole compact />
                  </CardContent>
                </Card>

                <Card
                  id="settings-ai"
                  className="scroll-mt-[calc(var(--header-h)+var(--content-py))] h-full border border-border/50 bg-[hsl(var(--surface))]"
                >
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base font-semibold flex items-center gap-1.5">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2a10 10 0 1010 10M12 2v4m0 12v4m-8-8H2m20 0h-4"/><circle cx="12" cy="12" r="4"/></svg>
                      AI / LLM Provider
                    </CardTitle>
                    <CardDescription className="text-sm">Server-managed provider configuration</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <p className="text-sm text-muted-foreground">
                      The AI provider, base URL, model and API key are configured on the backend server
                      environment (<span className="font-mono text-foreground">LLM_API_KEY</span>,{" "}
                      <span className="font-mono text-foreground">LLM_BASE_URL</span>,{" "}
                      <span className="font-mono text-foreground">LLM_MODEL</span>) by an administrator.
                      They are intentionally not editable or stored in this browser, and no API key is kept
                      in local storage.
                    </p>
                    <p className="text-sm text-muted-foreground">
                      If AI requests fail with a configuration error, ask an administrator to set the
                      server environment variables and restart the API. AI builder / knowledge features
                      continue to use the deterministic local fallback when the server has no key.
                    </p>
                  </CardContent>
                </Card>

                <RequireRole role="admin">
                  <div id="settings-kuber-alpha" className="scroll-mt-[calc(var(--header-h)+var(--content-py))]">
                    <KuberAlphaIntegrationCard />
                  </div>
                  <Card
                    id="settings-admin"
                    className="h-full scroll-mt-[calc(var(--header-h)+var(--content-py))] border-yellow-500/20 bg-[hsl(var(--surface))]"
                  >
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base font-semibold flex items-center gap-1.5">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-accent"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                        Admin Settings
                        <span className="text-xs text-muted-foreground font-normal">(Admins only)</span>
                      </CardTitle>
                      <CardDescription className="text-sm">Global platform configuration</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      <div className="rounded-md border border-border/50 p-2 text-xs">
                        <div className="font-medium text-foreground">Audit logging</div>
                        <p className="text-muted-foreground">Enabled server-side for all strategy and account mutations; not configurable from this screen.</p>
                      </div>
                      <div className="rounded-md border border-border/50 p-2 text-xs">
                        <div className="font-medium text-foreground">Template sharing</div>
                        <p className="text-muted-foreground">Controlled by template ownership and server permissions; no local toggle is stored here.</p>
                      </div>
                    </CardContent>
                  </Card>
                </RequireRole>
              </div>
            </div>
          </div>
        </AnimatedPage>
      </AppShell>
    </>
  );
}
