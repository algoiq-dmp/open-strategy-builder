"use client";

import React from "react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout";
import { EngineConnectivity } from "@/components/connectivity/engine-connectivity";

export default function ConnectivityPage() {
  return (
    <AppShell>
      <div className="space-y-3">
        <PageHeader
          helpTopic="connectivity"
          title="Engine Connectivity"
          subtitle="Read-only engine connectivity: DXCC engine information and live status, Lakshmi live market-data status, API keys and connections, preserved Vega informational output documentation, engine registry and integration contracts. No live trading, no positions and no trade imports in Strategy Factory — execution belongs exclusively to Kuber Alpha. Admin mutations require an admin account; analyst and other roles get a read-only view."
          meta={<span>Read-only visibility · Stage 2 boundary: no live trading, no positions, no trade imports</span>}
          className="pb-0"
        />
        <EngineConnectivity />
      </div>
    </AppShell>
  );
}
