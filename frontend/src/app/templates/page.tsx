"use client";

import React from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Button, Input, Select, AnimatedPage, StaggerContainer, StaggerItem, Breadcrumb, HoverScale } from "@/components/ui";

const templates = [
  { name: "Iron Condor Monthly", type: "Strategy", market: "NIFTY", usage: 12, rating: 4.5, author: "Quant Desk" },
  { name: "Bull Put Spread", type: "Strategy", market: "BANKNIFTY", usage: 8, rating: 4.2, author: "Options Team" },
  { name: "Delta Hedge Template", type: "Adjustment", market: "ALL", usage: 24, rating: 4.8, author: "Risk Team" },
  { name: "Stop Loss ATR Based", type: "Risk Rule", market: "ALL", usage: 31, rating: 4.6, author: "Risk Team" },
  { name: "Entry RSI Crossover", type: "Entry Rule", market: "ALL", usage: 15, rating: 4.0, author: "Quant Desk" },
  { name: "Premium Exit Logic", type: "Exit Rule", market: "ALL", usage: 19, rating: 4.3, author: "Options Team" },
];

export default function TemplatesPage() {
  return (
    <>
      <Sidebar /><Topbar />
      <PageContainer>
        <AnimatedPage>
        <div className="space-y-6">
          <StaggerContainer>
          <StaggerItem>
          <Breadcrumb items={[{ label: "Templates" }]} />
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold">Templates</h1>
              <p className="text-sm text-muted-foreground mt-1">Reusable strategy components and templates</p>
            </div>
            <div className="flex items-center gap-3">
              <Input placeholder="Search templates..." className="w-64 h-9" />
              <Select className="w-36" options={[{ value: "all", label: "All Types" }, { value: "strategy", label: "Strategy" }, { value: "adjustment", label: "Adjustment" }]} />
            </div>
          </div>
          </StaggerItem>

          <StaggerItem>
          <div className="grid grid-cols-3 gap-4">
            {templates.map((t) => (
              <HoverScale key={t.name}>
              <Card className="hover-glow cursor-pointer">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between mb-2">
                    <Badge variant="outline" size="sm">{t.type}</Badge>
                    <Badge variant="info" size="sm">{t.market}</Badge>
                  </div>
                  <h3 className="text-sm font-medium text-foreground">{t.name}</h3>
                  <p className="text-xs text-muted-foreground mt-2">
                    Used {t.usage} times · {t.rating} ★
                  </p>
                  <p className="text-xs text-muted-foreground">by {t.author}</p>
                </CardContent>
              </Card>
              </HoverScale>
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
