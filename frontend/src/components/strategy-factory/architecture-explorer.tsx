"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Search, ChevronDown, ChevronUp, ArrowRight } from "lucide-react";

export interface ArchitectureLayer {
  title: string;
  description: string;
  items: Array<{ label: string; desc: string }>;
}

export function ArchitectureExplorer({ layers }: { layers: ArchitectureLayer[] }) {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return layers;
    return layers
      .map((layer) => ({
        ...layer,
        items: layer.items.filter((item) =>
          `${layer.title} ${layer.description} ${item.label} ${item.desc}`.toLowerCase().includes(q),
        ),
      }))
      .filter((layer) => layer.items.length > 0);
  }, [layers, query]);
  const shown = filtered.reduce((sum, layer) => sum + layer.items.length, 0);
  const total = layers.reduce((sum, layer) => sum + layer.items.length, 0);

  const setAllCollapsed = (value: boolean) => {
    const next: Record<string, boolean> = {};
    layers.forEach((layer) => { next[layer.title] = value; });
    setCollapsed(next);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-200 bg-white p-3">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search layers, components or data flow…"
            aria-label="Search architecture"
            className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        </div>
        <button type="button" onClick={() => setAllCollapsed(false)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">
          Expand all
        </button>
        <button type="button" onClick={() => setAllCollapsed(true)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">
          Collapse all
        </button>
        <span className="text-xs text-gray-500">{shown} of {total} components</span>
        {query ? (
          <button type="button" onClick={() => setQuery("")} className="text-xs font-medium text-blue-600 hover:underline">
            Clear search
          </button>
        ) : null}
      </div>

      <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-900" data-testid="architecture-boundary-note">
        <span className="font-semibold">Ownership boundary:</span> Strategy Factory creates, tests and publishes canonical definitions. Kuber Alpha owns validation runs, activation, runtime decisions, orders and monitoring; Vega provides venue/order-processing integration. Engine names in the diagrams are ecosystem components, not all running in every deployment.
      </div>

      <section data-testid="architecture-diagram" aria-label="Ownership and data flow diagram" className="rounded-2xl border border-gray-100 bg-white p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-gray-900">Ownership &amp; data flow</h2>
          <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> Strategy Factory</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" /> Kuber Alpha</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-teal-500" /> Market data / providers</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Venue</span>
          </div>
        </div>
        <div className="overflow-x-auto pb-1">
          <ol className="flex min-w-[820px] items-stretch gap-2">
            {[
              { owner: "Market data / providers", title: "Lakshmi · Ganesh · Surya · TalkOptions", detail: "Market data, candles, option chain and contract master inputs", tone: "border-teal-200 bg-teal-50 text-teal-900" },
              { owner: "Strategy Factory", title: "Author · test · publish", detail: "Builder, AI Builder, external sources, testing, readiness, governance", tone: "border-blue-200 bg-blue-50 text-blue-900" },
              { owner: "Handover", title: "Canonical definition + governance", detail: "Queued sync to Kuber Alpha; import never activates", tone: "border-gray-200 bg-gray-50 text-gray-800" },
              { owner: "Kuber Alpha", title: "Validate · activate · run · RMS", detail: "Paper/live validation, lifecycle, runtime decisions, orders and monitoring", tone: "border-indigo-200 bg-indigo-50 text-indigo-900" },
              { owner: "Venue", title: "Vega · broker", detail: "Venue/order-processing connectivity and broker routing", tone: "border-amber-200 bg-amber-50 text-amber-900" },
              { owner: "Risk monitoring", title: "DDM → Kavach → Kuber Alpha", detail: "Breach detection and adjustment alerts; Kavach never places orders", tone: "border-violet-200 bg-violet-50 text-violet-900" },
            ].map((stage, index) => (
              <React.Fragment key={stage.title}>
                <li className={`flex-1 rounded-xl border p-3 ${stage.tone}`}>
                  <p className="text-xs font-semibold uppercase tracking-wider opacity-80">{stage.owner}</p>
                  <p className="mt-0.5 text-sm font-semibold">{stage.title}</p>
                  <p className="mt-1 text-xs leading-5 opacity-90">{stage.detail}</p>
                </li>
                {index < 5 ? (
                  <li className="flex items-center" aria-hidden="true">
                    <ArrowRight className="h-4 w-4 shrink-0 text-gray-300" />
                  </li>
                ) : null}
              </React.Fragment>
            ))}
          </ol>
        </div>
        <p className="mt-3 text-xs leading-5 text-gray-500">
          Solid ownership handoff: Strategy Factory stops at publishing canonical definitions; execution rights and order placement remain inside Kuber Alpha and the venue path. Kavach is monitoring/alerting only.
        </p>
      </section>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 p-10 text-center">
          <p className="text-sm font-medium text-gray-900">No architecture components match “{query}”</p>
          <button type="button" onClick={() => setQuery("")} className="mt-2 text-sm font-medium text-blue-600 hover:underline">
            Clear search
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {filtered.map((layer) => {
            const isCollapsed = Boolean(collapsed[layer.title]);
            return (
              <section key={layer.title} className="scroll-mt-24">
                <button
                  type="button"
                  onClick={() => setCollapsed((prev) => ({ ...prev, [layer.title]: !prev[layer.title] }))}
                  aria-expanded={!isCollapsed}
                  className="flex w-full items-start justify-between gap-3 text-left"
                >
                  <div>
                    <h2 className="text-2xl font-bold text-gray-900">{layer.title}</h2>
                    <p className="mt-1 text-base leading-relaxed text-gray-600">{layer.description}</p>
                  </div>
                  {isCollapsed ? <ChevronDown className="mt-1.5 h-5 w-5 shrink-0 text-gray-400" aria-hidden="true" /> : <ChevronUp className="mt-1.5 h-5 w-5 shrink-0 text-gray-400" aria-hidden="true" />}
                </button>
                {!isCollapsed ? (
                  <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                    {layer.items.map((item) => (
                      <div key={item.label} className="rounded-xl border border-gray-100 bg-white p-5 transition-colors hover:border-blue-200">
                        <h3 className="mb-1 text-sm font-semibold text-gray-900">{item.label}</h3>
                        <p className="text-sm leading-relaxed text-gray-600">{item.desc}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}

      <div className="rounded-2xl border border-gray-100 bg-gray-50 p-4 text-sm text-gray-600" data-testid="architecture-help-links">
        <span className="font-medium text-gray-900">Related references:</span>{" "}
        <Link href="/strategy-factory/api" className="text-blue-600 hover:underline">API reference</Link>{" "}
        · <Link href="/strategy-factory/docs" className="text-blue-600 hover:underline">Documentation</Link>{" "}
        · <Link href="/strategy-factory/execution" className="text-blue-600 hover:underline">Kuber Alpha handover</Link>{" "}
        · Last updated: 02 Jan 2027
      </div>
    </div>
  );
}
