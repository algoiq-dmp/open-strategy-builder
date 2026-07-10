"use client";

import React from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Progress, Tabs, TabsList, TabsTrigger, TabsContent, Button, Breadcrumb } from "@/components/ui";
import { AnimatedPage, StaggerContainer, StaggerItem, ScaleIn } from "@/components/ui/animated-page";

const stats = [
  { label: "Total Strategies", value: "24", change: "+3", changeType: "up" },
  { label: "Active Strategies", value: "12", change: "+1", changeType: "up" },
  { label: "Ready to Deploy", value: "4", change: "", changeType: "neutral" },
  { label: "Drafts", value: "8", change: "-2", changeType: "down" },
];

const recentStrategies = [
  { name: "Delta Neutral Iron Condor", market: "NIFTY", status: "ACTIVE", version: "2.1.0", updated: "2h ago", risk: "MEDIUM" },
  { name: "Bull Put Spread V2", market: "BANKNIFTY", status: "READY", version: "1.3.0", updated: "5h ago", risk: "LOW" },
  { name: "IV Crush Capture", market: "FINNIFTY", status: "DRAFT", version: "0.9.0", updated: "1d ago", risk: "HIGH" },
  { name: "Theta Decay Scalper", market: "SENSEX", status: "VALIDATING", version: "1.0.0", updated: "2d ago", risk: "EXTREME" },
];

const statusColors: Record<string, "success" | "warning" | "info" | "neutral" | "destructive"> = {
  ACTIVE: "success",
  READY: "info",
  DRAFT: "neutral",
  VALIDATING: "warning",
  DISABLED: "destructive",
};

export default function DashboardPage() {
  return (
    <>
      <Sidebar />
      <Topbar />
      <PageContainer>
        <AnimatedPage>
          <Breadcrumb items={[{ label: "Dashboard" }]} />
          <div className="space-y-6">
            <StaggerContainer>
              <StaggerItem>
                <div className="flex items-center justify-between">
                  <div>
                    <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
                    <p className="text-sm text-muted-foreground mt-1">
                      Welcome back, Analyst Desk
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Button variant="outline" size="sm">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                      Export Report
                    </Button>
                    <Button size="sm">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
                      New Strategy
                    </Button>
                  </div>
                </div>
              </StaggerItem>

              <StaggerItem>
                <div className="grid grid-cols-4 gap-4">
                  {stats.map((stat) => (
                    <Card key={stat.label} className="hover-glow">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
                            {stat.label}
                          </span>
                          {stat.change && (
                            <span
                              className={`text-xs font-medium font-mono ${
                                stat.changeType === "up"
                                  ? "market-up"
                                  : stat.changeType === "down"
                                  ? "market-down"
                                  : "market-flat"
                              }`}
                            >
                              {stat.change}
                            </span>
                          )}
                        </div>
                        <p className="text-2xl font-bold text-foreground mt-1 font-mono">
                          {stat.value}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </StaggerItem>

              <StaggerItem>
                <Tabs value="recent" onValueChange={() => {}}>
                  <div className="flex items-center justify-between">
                    <TabsList>
                      <TabsTrigger value="recent">Recent Strategies</TabsTrigger>
                      <TabsTrigger value="deploy">Ready to Deploy</TabsTrigger>
                      <TabsTrigger value="drafts">Drafts</TabsTrigger>
                    </TabsList>
                  </div>

                  <TabsContent value="recent">
                    <Card>
                      <div className="divide-y divide-border">
                        {recentStrategies.map((s) => (
                          <div
                            key={s.name}
                            className="flex items-center justify-between p-4 hover:bg-muted/50 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-4">
                              <div>
                                <p className="text-sm font-medium text-foreground">{s.name}</p>
                                <div className="flex items-center gap-2 mt-1">
                                  <Badge variant="outline" size="sm">{s.market}</Badge>
                                  <span className="text-xs text-muted-foreground">v{s.version}</span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <Badge variant={statusColors[s.status] || "neutral"} size="sm">
                                {s.status}
                              </Badge>
                              <Badge variant={s.risk === "LOW" ? "success" : s.risk === "HIGH" ? "warning" : s.risk === "EXTREME" ? "destructive" : "info"} size="sm">
                                {s.risk}
                              </Badge>
                              <span className="text-xs text-muted-foreground">{s.updated}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  </TabsContent>
                </Tabs>
              </StaggerItem>

              <StaggerItem>
                <div className="grid grid-cols-3 gap-4">
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm font-medium">Strategy Health</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        {[
                          { label: "Active", value: 50, color: "success" },
                          { label: "Validating", value: 16, color: "warning" },
                          { label: "Draft", value: 34, color: "neutral" },
                        ].map((item) => (
                          <div key={item.label}>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-xs text-muted-foreground">{item.label}</span>
                              <span className="text-xs font-mono text-foreground">{item.value}%</span>
                            </div>
                            <Progress
                              value={item.value}
                              variant={item.color as "default" | "success" | "warning" | "danger"}
                            />
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm font-medium">Market Exposure</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        {[
                          { market: "NIFTY", count: 8, pct: 40 },
                          { market: "BANKNIFTY", count: 6, pct: 30 },
                          { market: "FINNIFTY", count: 4, pct: 20 },
                          { market: "SENSEX", count: 2, pct: 10 },
                        ].map((item) => (
                          <div key={item.market}>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-xs text-muted-foreground">{item.market}</span>
                              <span className="text-xs font-mono text-foreground">{item.count} strategies</span>
                            </div>
                            <Progress value={item.pct} variant="default" />
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm font-medium">Recent Activity</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        {[
                          { action: "Strategy Updated", name: "Delta Neutral Iron Condor", time: "2h ago" },
                          { action: "Version Created", name: "Bull Put Spread V2 to v1.3.0", time: "5h ago" },
                          { action: "Validation Passed", name: "IV Crush Capture", time: "1d ago" },
                          { action: "Template Saved", name: "Hedge Adjustment v3", time: "2d ago" },
                        ].map((activity, i) => (
                          <div key={i} className="flex items-start gap-3">
                            <div className="mt-1 h-2 w-2 rounded-full bg-primary/50" />
                            <div>
                              <p className="text-xs font-medium text-foreground">{activity.action}</p>
                              <p className="text-[10px] text-muted-foreground mt-0.5">{activity.name}</p>
                              <p className="text-[10px] text-muted-foreground">{activity.time}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </StaggerItem>

              <StaggerItem>
                <div className="rounded-lg border border-border bg-card p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-foreground">System Terminal</h3>
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-terminal-green" />
                      <span className="text-xs text-terminal-foreground font-mono">All systems operational</span>
                    </div>
                  </div>
                  <div className="space-y-1 font-mono text-xs">
                    <p className="text-terminal-foreground">
                      <span className="text-terminal-green">$</span> kuber-alpha status
                    </p>
                    <p className="text-terminal-foreground ml-4">Strategy Engine: Online</p>
                    <p className="text-terminal-foreground ml-4">Validation Service: Online</p>
                    <p className="text-terminal-foreground ml-4">Document Generator: Ready</p>
                    <p className="text-terminal-foreground ml-4">Database: Connected</p>
                    <p className="text-terminal-blue mt-2">
                      <span className="text-terminal-green">$</span> Last sync: {new Date().toLocaleTimeString()}
                    </p>
                  </div>
                </div>
              </StaggerItem>
            </StaggerContainer>
          </div>
        </AnimatedPage>
      </PageContainer>
    </>
  );
}
