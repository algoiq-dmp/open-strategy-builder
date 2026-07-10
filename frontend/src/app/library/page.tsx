"use client";

import React from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardContent, Badge, Tabs, TabsList, TabsTrigger, TabsContent, Breadcrumb } from "@/components/ui";
import { AnimatedPage, StaggerContainer, StaggerItem } from "@/components/ui/animated-page";

const libraryItems = [
  { name: "Delta Neutral Core", type: "Strategy", market: "NIFTY/BANKNIFTY", category: "Neutral", complexity: "Advanced" },
  { name: "Monthly Income Engine", type: "Strategy", market: "NIFTY", category: "Income", complexity: "Intermediate" },
  { name: "Volatility Arbitrage", type: "Strategy", market: "FINNIFTY", category: "Volatility", complexity: "Advanced" },
  { name: "Price Action Entry", type: "Component", market: "ALL", category: "Entry", complexity: "Beginner" },
  { name: "IV Hedge Module", type: "Component", market: "ALL", category: "Hedge", complexity: "Intermediate" },
  { name: "SuperTrend Stop", type: "Component", market: "ALL", category: "Risk", complexity: "Beginner" },
  { name: "Multi-Leg Adjustment", type: "Component", market: "ALL", category: "Adjustment", complexity: "Advanced" },
  { name: "Greeks Monitor Rule", type: "Rule", market: "ALL", category: "Monitoring", complexity: "Intermediate" },
];

export default function LibraryPage() {
  return (
    <>
      <Sidebar /><Topbar />
      <PageContainer>
        <AnimatedPage>
          <Breadcrumb items={[{ label: "Library" }]} />
          <div className="space-y-6">
            <StaggerContainer>
              <StaggerItem>
                <div>
                  <h1 className="text-2xl font-bold">Institutional Library</h1>
                  <p className="text-sm text-muted-foreground mt-1">Curated collection of strategies, components, and rules</p>
                </div>
              </StaggerItem>

              <StaggerItem>
                <Tabs value="strategies" onValueChange={() => {}}>
                  <TabsList>
                    <TabsTrigger value="strategies" badge={3}>Strategy Library</TabsTrigger>
                    <TabsTrigger value="components" badge={4}>Component Library</TabsTrigger>
                    <TabsTrigger value="rules" badge={1}>Rule Library</TabsTrigger>
                  </TabsList>

                  <TabsContent value="strategies">
                    <div className="grid grid-cols-3 gap-4">
                      {libraryItems.filter(i => i.type === "Strategy").map((item) => (
                        <Card key={item.name} className="cursor-pointer hover-glow">
                          <CardContent className="p-4">
                            <div className="flex items-start justify-between mb-2">
                              <Badge variant="info" size="sm">{item.category}</Badge>
                              <Badge variant={item.complexity === "Advanced" ? "warning" : "info"} size="sm">{item.complexity}</Badge>
                            </div>
                            <h3 className="text-sm font-medium text-foreground">{item.name}</h3>
                            <p className="text-xs text-muted-foreground mt-1">{item.market}</p>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </TabsContent>

                  <TabsContent value="components">
                    <div className="grid grid-cols-3 gap-4">
                      {libraryItems.filter(i => i.type === "Component").map((item) => (
                        <Card key={item.name} className="cursor-pointer hover-glow">
                          <CardContent className="p-4">
                            <div className="flex items-start justify-between mb-2">
                              <Badge variant="secondary" size="sm">{item.category}</Badge>
                              <Badge variant={item.complexity === "Advanced" ? "warning" : "info"} size="sm">{item.complexity}</Badge>
                            </div>
                            <h3 className="text-sm font-medium text-foreground">{item.name}</h3>
                            <p className="text-xs text-muted-foreground mt-1">{item.market}</p>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </TabsContent>
                </Tabs>
              </StaggerItem>
            </StaggerContainer>
          </div>
        </AnimatedPage>
      </PageContainer>
    </>
  );
}
