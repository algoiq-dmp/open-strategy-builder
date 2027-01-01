"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import {
  Card, CardHeader, CardTitle, CardDescription, CardContent,
  Badge, Button, Separator,
  AnimatedPage, StaggerContainer, StaggerItem, } from "@/components/ui";
import { RequireRole } from "@/lib/auth-context";
import { PageHeader } from "@/components/layout";
import { MonitoringService } from "@/services/enterprise-service";
import { listUsers, listRoles } from "@/api/admin";
import type { SystemMetrics } from "@/types";

export default function AdminPage() {
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [counts, setCounts] = useState({ users: 0, roles: 0 });
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([MonitoringService.getMetrics(), listUsers(), listRoles()])
      .then(([m, u, r]) => {
        if (cancelled) return;
        if (m.status === "fulfilled") setMetrics(m.value);
        else setLoadError("Metrics unavailable");
        if (u.status === "fulfilled") setCounts((c) => ({ ...c, users: u.value.length }));
        if (r.status === "fulfilled") setCounts((c) => ({ ...c, roles: r.value.length }));
      });
    return () => { cancelled = true; };
  }, []);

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
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="text-center">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mx-auto text-muted-foreground/80 mb-4"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
          <h2 className="text-lg font-semibold text-foreground">Access Denied</h2>
          <p className="text-sm text-muted-foreground mt-1">Admin privileges required</p>
        </div>
      </div>
    }>
      <AppShell>
        <AnimatedPage>
          <div className="space-y-3">
            <StaggerContainer>
              <StaggerItem>
                <div>
                  <PageHeader helpTopic="admin-overview" title="Administration" subtitle="Platform administration and system management" className="pb-0" />
                </div>
              </StaggerItem>

              <StaggerItem>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Link href="/admin/users" className="block">
                    <Card className="hover:border-primary/30 transition-colors cursor-pointer h-full">
                      <CardHeader>
                        <CardTitle className="text-sm font-medium">Users</CardTitle>
                        <CardDescription>User management</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Button variant="outline" size="sm">Manage Users</Button>
                      </CardContent>
                    </Card>
                  </Link>
                  <Link href="/admin/roles" className="block">
                    <Card className="hover:border-primary/30 transition-colors cursor-pointer h-full">
                      <CardHeader>
                        <CardTitle className="text-sm font-medium">Roles</CardTitle>
                        <CardDescription>Role & permission management</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <Button variant="outline" size="sm">Manage Roles</Button>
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
                    <CardTitle className="text-xs font-medium">System Metrics</CardTitle>
                    <CardDescription className="text-xs">Real-time platform health</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {loadError ? (
                      <p className="text-xs text-amber-500">{loadError}</p>
                    ) : systemStats.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Loading metrics…</p>
                    ) : (
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                        {systemStats.map((stat) => (
                          <div key={stat.label} className="rounded-md border border-border/50 p-2.5">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-xs text-muted-foreground">{stat.label}</span>
                              <span className={`h-2 w-2 rounded-full ${stat.tone === "success" ? "bg-emerald-400" : stat.tone === "warning" ? "bg-amber-400" : "bg-sky-400"}`} />
                            </div>
                            <p className="text-base font-bold font-mono text-foreground">{stat.value}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="mt-3 text-xs text-muted-foreground">
                      Users: {counts.users} | Roles: {counts.roles}
                    </p>
                  </CardContent>
                </Card>
              </StaggerItem>

              <StaggerItem>
                <Card className="border border-border/50 bg-[hsl(var(--surface))]">
                  <CardHeader>
                    <CardTitle className="text-xs font-medium">System Terminal</CardTitle>
                    <CardDescription className="text-xs">Service status overview</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="bg-terminal-bg rounded-lg p-4 font-mono text-xs space-y-1">
                      <p className="text-terminal-green">$ status kuber-alpha</p>
                      <p className="text-terminal-foreground ml-4">- API Gateway: {metrics ? "Healthy" : "Unknown"}</p>
                      <p className="text-terminal-foreground ml-4">- Database: {metrics ? metrics.dbStatus : "Unknown"}</p>
                      <p className="text-terminal-foreground ml-4">- WebSocket: {metrics?.wsStatus === "down" ? "Not configured" : (metrics?.wsStatus ?? "Unknown")}</p>
                      <p className="text-terminal-foreground ml-4">- Market data: see Market Overview for live feed status</p>
                      <p className="text-terminal-foreground ml-4">- Redis cache: not used by this build</p>
                      <p className="text-terminal-blue mt-2">$ Uptime: {metrics?.uptime ?? "-"} | PID {metrics?.pid ?? "-"} | {metrics?.nodeVersion ?? ""}</p>
                    </div>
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
