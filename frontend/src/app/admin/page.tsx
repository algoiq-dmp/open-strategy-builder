"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import {
  Card, CardHeader, CardTitle, CardDescription, CardContent,
  Badge, Button,
  AnimatedPage, StaggerContainer, StaggerItem, } from "@/components/ui";
import { RequireRole } from "@/lib/auth-context";
import { PageHeader } from "@/components/layout";
import { MonitoringService } from "@/services/enterprise-service";
import { listUsers, listRoles } from "@/api/admin";
import type { SystemMetrics } from "@/types";
import { RefreshCw } from "lucide-react";

export default function AdminPage() {
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [counts, setCounts] = useState({ users: 0, roles: 0 });
  const [loadError, setLoadError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const load = useCallback(async (cancelledRef?: { cancelled: boolean }) => {
    setRefreshing(true);
    setLoadError("");
    try {
      const [m, u, r] = await Promise.allSettled([
        MonitoringService.getMetrics(),
        listUsers(),
        listRoles(),
      ]);
      if (cancelledRef?.cancelled) return;
      if (m.status === "fulfilled") setMetrics(m.value);
      else setLoadError("Metrics unavailable");
      if (u.status === "fulfilled") setCounts((c) => ({ ...c, users: u.value.length }));
      if (r.status === "fulfilled") setCounts((c) => ({ ...c, roles: r.value.length }));
      setLastUpdated(new Date());
    } finally {
      if (!cancelledRef?.cancelled) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const ref = { cancelled: false };
    void load(ref);
    return () => { ref.cancelled = true; };
  }, [load]);

  const systemStats = metrics ? [
    { label: "Memory", value: `${metrics.memoryUsage}%`, tone: metrics.memoryUsage > 85 ? "warning" : "success" },
    { label: "API Latency", value: `${metrics.responseTime}ms`, tone: metrics.responseTime > 500 ? "warning" : "success" },
    { label: "Active Sessions", value: String(metrics.activeUsers), tone: "info" },
    { label: "Requests (audit)", value: String(metrics.requestCount24h), tone: "info" },
    { label: "Database", value: metrics.dbStatus.toUpperCase(), tone: metrics.dbStatus === "healthy" ? "success" : "warning" },
    { label: "Uptime", value: metrics.uptime, tone: "success" },
  ] : [];

  return (
    <RequireRole role="admin" fallback={
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mx-auto mb-4 text-muted-foreground/80" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
          <h2 className="text-lg font-semibold text-foreground">Access denied</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Administration requires an administrator account. Ask an admin if you need a change, or return to your workspace.
          </p>
          <Link href="/dashboard" className="mt-4 inline-flex h-8 items-center rounded-md border border-border px-3 text-sm font-medium text-foreground hover:bg-muted">
            Back to dashboard
          </Link>
        </div>
      </div>
    }>
      <AppShell>
        <AnimatedPage>
          <div className="space-y-3">
            <StaggerContainer>
              <StaggerItem>
                <div>
                  <PageHeader
                    helpTopic="admin-overview"
                    title="Administration"
                    subtitle="Platform administration and system management. Counts and metrics come from live backend endpoints; refresh to update. Admin-only surfaces never expose trading execution."
                    meta={
                      <span>
                        {lastUpdated ? `Last updated ${lastUpdated.toLocaleTimeString()}` : "Loading administration data…"}
                        {loadError ? " · some data unavailable" : ""}
                      </span>
                    }
                    className="pb-0"
                    actions={
                      <Button
                        size="sm"
                        variant="outline"
                        data-testid="admin-overview-refresh"
                        onClick={() => void load()}
                        disabled={refreshing}
                      >
                        <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
                        Refresh
                      </Button>
                    }
                  />
                </div>
              </StaggerItem>

              <StaggerItem>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Link href="/admin/users" className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <Card className="h-full cursor-pointer transition-colors hover:border-primary/30">
                      <CardHeader>
                        <CardTitle className="text-sm font-medium">Users</CardTitle>
                        <CardDescription>
                          User management · <span className="font-mono text-foreground">{counts.users}</span> account{counts.users === 1 ? "" : "s"}
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <span className="inline-flex h-7 items-center rounded-md border border-border px-2.5 text-sm font-medium text-foreground">Manage Users</span>
                      </CardContent>
                    </Card>
                  </Link>
                  <Link href="/admin/roles" className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <Card className="h-full cursor-pointer transition-colors hover:border-primary/30">
                      <CardHeader>
                        <CardTitle className="text-sm font-medium">Roles</CardTitle>
                        <CardDescription>
                          Role &amp; permission management · <span className="font-mono text-foreground">{counts.roles}</span> role{counts.roles === 1 ? "" : "s"}
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <span className="inline-flex h-7 items-center rounded-md border border-border px-2.5 text-sm font-medium text-foreground">Manage Roles</span>
                      </CardContent>
                    </Card>
                  </Link>
                  <Link href="/connectivity" className="block">
                    <Card className="hover:border-primary/30 transition-colors cursor-pointer h-full">
                      <CardHeader>
                        <CardTitle className="text-sm font-medium">Engine Connectivity &amp; Health</CardTitle>
                        <CardDescription>
                          <Badge variant={loadError ? "warning" : metrics ? "success" : "outline"} size="sm">
                            {loadError ? "Metrics unavailable" : metrics ? "Metrics reporting" : "Checking status"}
                          </Badge>
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Button variant="outline" size="sm">Open Engine Connectivity</Button>
                      </CardContent>
                    </Card>
                  </Link>
                </div>
              </StaggerItem>

              <StaggerItem>
                <Card className="border border-border/50 bg-[hsl(var(--surface))]">
                  <CardHeader>
                    <CardTitle className="text-sm font-medium">System Metrics</CardTitle>
                    <CardDescription className="text-sm">Real-time platform health</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {loadError ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-accent/40 bg-accent/5 p-3 text-sm">
                        <span className="text-muted-foreground">
                          <span className="font-medium text-foreground">System metrics unavailable.</span> {loadError} — user/role counts may still be current.
                        </span>
                        <Button size="sm" variant="outline" onClick={() => void load()} disabled={refreshing}>
                          Retry metrics
                        </Button>
                      </div>
                    ) : systemStats.length === 0 ? (
                      <p className="text-sm text-muted-foreground" role="status">Loading metrics…</p>
                    ) : (
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                        {systemStats.map((stat) => (
                          <Link
                            key={stat.label}
                            href="/connectivity"
                            className="rounded-md border border-border/50 p-2.5 transition-colors hover:border-primary/40 hover:bg-muted/20"
                            title={`${stat.label} from live monitoring metrics — open Engine Connectivity`}
                          >
                            <div className="mb-1 flex items-center justify-between">
                              <span className="text-xs text-muted-foreground">{stat.label}</span>
                              <span className={`h-2 w-2 rounded-full ${stat.tone === "success" ? "bg-emerald-400" : stat.tone === "warning" ? "bg-amber-400" : "bg-sky-400"}`} />
                            </div>
                            <p className="font-mono text-base font-bold text-foreground">{stat.value}</p>
                          </Link>
                        ))}
                      </div>
                    )}
                    <div className="mt-3 flex flex-wrap items-center gap-3 text-meta text-muted-foreground">
                      <Link href="/admin/users" className="text-primary hover:underline">Users: {counts.users}</Link>
                      <Link href="/admin/roles" className="text-primary hover:underline">Roles: {counts.roles}</Link>
                      <Link href="/connectivity" className="hover:text-foreground">Open Engine Connectivity</Link>
                      <span className="ml-auto">Source: monitoring metrics endpoint</span>
                    </div>
                  </CardContent>
                </Card>
              </StaggerItem>

              <StaggerItem>
                <Card className="border border-border/50 bg-[hsl(var(--surface))]">
                  <CardHeader>
                    <CardTitle className="text-sm font-medium">Service Status</CardTitle>
                    <CardDescription className="text-sm">
                      Structured status from the live metrics endpoint{lastUpdated ? ` · checked ${lastUpdated.toLocaleTimeString()}` : ""}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <dl className="grid gap-2 sm:grid-cols-2">
                      {[
                        { label: "API Gateway", value: metrics ? "Healthy" : loadError ? "Unavailable" : "Checking…" },
                        { label: "Database", value: metrics ? metrics.dbStatus : loadError ? "Unavailable" : "Checking…" },
                        { label: "WebSocket", value: metrics?.wsStatus === "down" ? "Not configured" : (metrics?.wsStatus ?? "Unknown") },
                        { label: "Redis cache", value: "Not used by this build" },
                        { label: "Uptime", value: metrics?.uptime ?? "—" },
                        { label: "Runtime", value: metrics ? `PID ${metrics.pid ?? "—"} · ${metrics.nodeVersion ?? "—"}` : "—" },
                      ].map((row) => (
                        <div key={row.label} className="flex items-center justify-between gap-2 rounded-md border border-border/50 px-3 py-2 text-sm">
                          <dt className="text-muted-foreground">{row.label}</dt>
                          <dd className="font-mono text-foreground">{row.value}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-3 text-meta text-muted-foreground">
                      Warnings are highlighted in System Metrics above; healthy services stay compact. Market-data feed status is managed in Engine Connectivity.
                    </p>
                  </CardContent>
                </Card>
              </StaggerItem>
            </StaggerContainer>
          </div>
        </AnimatedPage>
      </AppShell>
    </RequireRole>
  );
}
