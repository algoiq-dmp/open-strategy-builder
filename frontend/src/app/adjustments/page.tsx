"use client";

import React from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Button, Badge, Switch, Input, Label, Separator, AnimatedPage, StaggerContainer, StaggerItem, Breadcrumb, HoverScale } from "@/components/ui";
import { AdjustmentTemplate, AdjustmentType } from "@/types";

const defaultTemplates: AdjustmentTemplate[] = [
  {
    id: "1", name: "Price Shift ATM", type: "PRICE", enabled: true,
    trigger: { id: "t1", operator: "AND", rules: [{ id: "r1", field: "price", operator: ">", value: 0.5, category: "PRICE", label: "Price Move 0.5%" }], enabled: true, priority: 1 },
    conditions: { id: "c1", operator: "AND", rules: [], enabled: true, priority: 1 },
    action: "SHIFT_ATM", actionParameters: {}, priority: 1, maxExecutions: 5, coolingPeriod: 15,
    dependencies: [], executionOrder: 1, description: "Price Shift ATM strike when price moves 0.5%",
    target: "ENTIRE_PORTFOLIO", targetLegIds: [],
  },
  {
    id: "2", name: "Delta Rebalance", type: "DELTA_NEUTRAL", enabled: true,
    trigger: { id: "t2", operator: "AND", rules: [{ id: "r2", field: "delta", operator: ">", value: 15, category: "GREEKS", label: "Delta > 15" }], enabled: true, priority: 1 },
    conditions: { id: "c2", operator: "AND", rules: [], enabled: true, priority: 1 },
    action: "REBALANCE_DELTA", actionParameters: {}, priority: 2, maxExecutions: 10, coolingPeriod: 10,
    dependencies: ["1"], executionOrder: 2, description: "Rebalance delta when exposure exceeds 15",
    target: "ENTIRE_PORTFOLIO", targetLegIds: [],
  },
  {
    id: "3", name: "Premium Harvest", type: "PREMIUM", enabled: true,
    trigger: { id: "t3", operator: "AND", rules: [{ id: "r3", field: "option_premium", operator: ">", value: 10, category: "PREMIUM", label: "Premium +10%" }], enabled: true, priority: 1 },
    conditions: { id: "c3", operator: "AND", rules: [], enabled: true, priority: 1 },
    action: "SELL_ADDITIONAL", actionParameters: {}, priority: 3, maxExecutions: 3, coolingPeriod: 60,
    dependencies: ["2"], executionOrder: 3, description: "Sell additional quantities on premium increase",
    target: "ENTIRE_PORTFOLIO", targetLegIds: [],
  },
];

const adjustmentTypes: { value: AdjustmentType; label: string; description: string; color: string }[] = [
  { value: "PRICE", label: "Price Adjustment", description: "Triggered by price movement", color: "text-blue-400" },
  { value: "DELTA_NEUTRAL", label: "Delta Neutral", description: "Maintain delta neutrality", color: "text-green-400" },
  { value: "GAMMA_NEUTRAL", label: "Gamma Neutral", description: "Maintain gamma neutrality", color: "text-emerald-400" },
  { value: "PREMIUM", label: "Premium Based", description: "Adjust based on premium", color: "text-yellow-400" },
  { value: "TIME", label: "Time Based", description: "Scheduled time adjustments", color: "text-purple-400" },
  { value: "LEG", label: "Leg Based", description: "Individual leg adjustments", color: "text-orange-400" },
  { value: "ROLL", label: "Roll Logic", description: "Roll positions forward", color: "text-pink-400" },
  { value: "REHEDGE", label: "Re-Hedge", description: "Re-balance hedge positions", color: "text-cyan-400" },
  { value: "EXPIRY", label: "Expiry Logic", description: "Expiry-based adjustments", color: "text-red-400" },
  { value: "AI", label: "AI Logic", description: "AI-recommended adjustments", color: "text-indigo-400" },
];

export default function AdjustmentsPage() {
  const [templates, setTemplates] = React.useState(defaultTemplates);

  return (
    <>
      <Sidebar /><Topbar />
      <PageContainer>
        <AnimatedPage>
        <div className="space-y-6">
          <StaggerContainer>
          <StaggerItem>
          <Breadcrumb items={[{ label: "Adjustment Studio" }]} />
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold">Adjustment Studio</h1>
              <p className="text-sm text-muted-foreground mt-1">
                Create and manage reusable adjustment templates
              </p>
            </div>
            <Button size="sm">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="mr-1"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
              New Template
            </Button>
          </div>
          </StaggerItem>

          <StaggerItem>
          <div className="grid grid-cols-5 gap-2">
            {adjustmentTypes.map((at) => (
              <div key={at.value} className={`rounded-lg border border-border p-3 text-center ${at.color}`}>
                <div className="text-xs font-semibold">{at.label}</div>
                <div className="text-[10px] opacity-60 mt-1">{at.description}</div>
              </div>
            ))}
          </div>

          <div className="space-y-4">
            {templates.map((template, i) => (
              <Card key={template.id}>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono text-muted-foreground">#{template.executionOrder}</span>
                      <span className="text-sm font-medium text-foreground">{template.name}</span>
                      <Badge variant="outline" size="sm">{template.type}</Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch checked={template.enabled} onCheckedChange={() => {}} />
                      <Button variant="ghost" size="icon-sm">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                      </Button>
                      <Button variant="ghost" size="icon-sm" className="text-destructive">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 text-xs text-muted-foreground">
                    <span>Priority: {template.priority}</span>
                    <span>Max Exec: {template.maxExecutions}</span>
                    <span>Cooling: {template.coolingPeriod}min</span>
                    <span>Exec Order: {template.executionOrder}</span>
                  </div>

                  <Separator className="my-3" />

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Trigger</Label>
                      <div className="mt-1 space-y-1">
                        {template.trigger.rules.map((rule: any) => (
                          <div key={rule.id} className="flex items-center gap-2 text-xs font-mono text-foreground">
                            <span className="text-primary">IF</span>
                            <span>{rule.label || `${rule.field} ${rule.operator} ${rule.value}`}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Action</Label>
                      <p className="mt-1 text-xs text-foreground">{template.description}</p>
                    </div>
                  </div>

                  {template.dependencies.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      <span className="text-[10px] text-muted-foreground mr-1">Depends on:</span>
                      {template.dependencies.map((dep) => (
                        <Badge key={dep} variant="outline" size="sm">
                          #{dep} - {templates.find((t) => t.id === dep)?.name || "Unknown"}
                        </Badge>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
          </StaggerItem>
          </StaggerContainer>
        </div>
      </AnimatedPage>
      </PageContainer>
    </>
  );
}
