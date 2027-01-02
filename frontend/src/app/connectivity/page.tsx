"use client";

import React from "react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout";
import { EngineConnectivity } from "@/components/connectivity/engine-connectivity";

export default function ConnectivityPage() {
  return (
    <AppShell>
      <div className="space-y-3">
        <div>
          <PageHeader helpTopic="connectivity" title="Engine Connectivity" className="pb-0" />
          <p className="mt-0.5 text-xs text-muted-foreground">
            Read-only engine connectivity: DXCC engine information &amp; live status, Lakshmi live market-data status, API keys and
            connections, preserved Vega informational output documentation, engine registry and integration contracts. No live
            trading, no positions, no trade imports in Strategy Factory — execution belongs exclusively to Kuber Alpha.
          </p>
        </div>
        <EngineConnectivity />
      </div>
    </AppShell>
  );
}
