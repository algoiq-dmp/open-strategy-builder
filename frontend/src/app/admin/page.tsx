"use client";

import React from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { PageContainer } from "@/components/layout/page-container";
import {
  Card, CardHeader, CardTitle, CardDescription, CardContent,
  Badge, Button, Separator,
  AnimatedPage, StaggerContainer, StaggerItem, Breadcrumb,
} from "@/components/ui";
import { RequireRole } from "@/lib/auth-context";

const systemStats = [
  { label: "CPU Usage", value: "23%", color: "success" },
  { label: "Memory", value: "1.2/4 GB", color: "success" },
  { label: "API Latency", value: "42ms", color: "success" },
  { label: "Active Sessions", value: "8", color: "info" },
  { label: "Database Connections", value: "5/20", color: "success" },
  { label: "Error Rate", value: "0.02%", color: "success" },
];

export default function AdminPage() {
  return (
    <RequireRole role="admin" fallback={
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="text-center">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mx-auto text-muted-foreground/40 mb-4"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
          <h2 className="text-lg font-semibold text-foreground">Access Denied</h2>
          <p className="text-sm text-muted-foreground mt-1">Admin privileges required</p>
        </div>
      </div>
    }>
      <Sidebar /><Topbar />
      <PageContainer>
        <AnimatedPage>
          <div className="space-y-6">
            <StaggerContainer>
              <StaggerItem>
                <Breadcrumb items={[{ label: "Administration" }]} />
                <div>
                  <h1 className="text-2xl font-bold">Administration</h1>
                  <p className="text-sm text-muted-foreground mt-1">Platform administration and system management</p>
                </div>
              </StaggerItem>

              <StaggerItem>
                <div className="grid grid-cols-3 gap-4">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm font-medium">Users</CardTitle>
                      <CardDescription>24 active users</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Button variant="outline" size="sm">Manage Users</Button>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm font-medium">System Health</CardTitle>
                      <CardDescription>
                        <Badge variant="success" size="sm">All Systems Online</Badge>
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Button variant="outline" size="sm">View Status</Button>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm font-medium">Audit Log</CardTitle>
                      <CardDescription>Track all changes</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Button variant="outline" size="sm">View Logs</Button>
                    </CardContent>
                  </Card>
                </div>
              </StaggerItem>

              <StaggerItem>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-medium">System Metrics</CardTitle>
                    <CardDescription>Real-time platform health</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-3 gap-4">
                      {systemStats.map((stat) => (
                        <div key={stat.label} className="rounded-lg border border-border p-3">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs text-muted-foreground">{stat.label}</span>
                            <span className={`h-2 w-2 rounded-full bg-${stat.color === "success" ? "green" : "blue"}-400`} />
                          </div>
                          <p className="text-lg font-bold font-mono text-foreground">{stat.value}</p>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </StaggerItem>

              <StaggerItem>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-medium">System Terminal</CardTitle>
                    <CardDescription>Service status overview</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="bg-terminal-bg rounded-lg p-4 font-mono text-xs space-y-1">
                      <p className="text-terminal-green">$ systemctl status kuber-alpha</p>
                      <p className="text-terminal-foreground ml-4">✓ Strategy Engine: Running</p>
                      <p className="text-terminal-foreground ml-4">✓ Validation Service: Running</p>
                      <p className="text-terminal-foreground ml-4">✓ Database: Connected</p>
                      <p className="text-terminal-foreground ml-4">✓ Document Generator: Ready</p>
                      <p className="text-terminal-foreground ml-4">✓ API Gateway: Online</p>
                      <p className="text-terminal-foreground ml-4">✓ Cache Service: Online</p>
                      <p className="text-terminal-blue mt-2">$ Uptime: 14d 6h 32m</p>
                    </div>
                  </CardContent>
                </Card>
              </StaggerItem>
            </StaggerContainer>
          </div>
        </AnimatedPage>
      </PageContainer>
    </RequireRole>
  );
}
