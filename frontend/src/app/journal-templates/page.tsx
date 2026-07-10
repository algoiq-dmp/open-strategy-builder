"use client";

import React from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Button, Switch, Label, AnimatedPage, StaggerContainer, StaggerItem, Breadcrumb } from "@/components/ui";

export default function JournalTemplatesPage() {
  return (
    <>
      <Sidebar /><Topbar />
      <PageContainer>
        <AnimatedPage>
        <div className="space-y-6">
          <StaggerContainer>
          <StaggerItem>
          <Breadcrumb items={[{ label: "Journal Templates" }]} />
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold">Trade Journal Templates</h1>
              <p className="text-sm text-muted-foreground mt-1">Manage trade journal capture templates</p>
            </div>
            <Button size="sm">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-1"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
              New Template
            </Button>
          </div>
          </StaggerItem>
          <StaggerItem>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">Default Journal Template</CardTitle>
              <CardDescription>Captures comprehensive trade data</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {[
                { label: "Market Snapshot", desc: "Record market data at time of trade", enabled: true },
                { label: "Greeks", desc: "Capture delta, gamma, theta, vega", enabled: true },
                { label: "Premium", desc: "Record premium collected/paid", enabled: true },
                { label: "Entry Details", desc: "Full entry execution data", enabled: true },
                { label: "Adjustments", desc: "Auto-record all adjustments", enabled: true },
                { label: "Exit Details", desc: "Exit execution recording", enabled: true },
                { label: "PnL", desc: "Profit and loss capture", enabled: true },
                { label: "AI Notes", desc: "Auto-generated analysis notes", enabled: true },
                { label: "Operator Notes", desc: "Manual operator annotations", enabled: false },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between py-1">
                  <div>
                    <span className="text-sm text-foreground">{item.label}</span>
                    <p className="text-xs text-muted-foreground">{item.desc}</p>
                  </div>
                  <Switch checked={item.enabled} />
                </div>
              ))}
            </CardContent>
          </Card>
          </StaggerItem>
          </StaggerContainer>
        </div>
      </AnimatedPage>
      </PageContainer>
    </>
  );
}
