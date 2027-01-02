"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { CopyTextButton } from "./copy-button";

export interface ApiEndpoint {
  method: string;
  path: string;
  desc: string;
}

export interface ApiSection {
  title: string;
  endpoints: ApiEndpoint[];
}

export interface ApiSdk {
  language: string;
  install: string;
  docs: string;
}

const methodColors: Record<string, string> = {
  GET: "bg-green-100 text-green-700",
  POST: "bg-blue-100 text-blue-700",
  PUT: "bg-amber-100 text-amber-700",
  DELETE: "bg-red-100 text-red-700",
  WS: "bg-purple-100 text-purple-700",
};

export function ApiReferenceExplorer({ sections, sdks }: { sections: ApiSection[]; sdks: ApiSdk[] }) {
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState("ALL");
  const methods = useMemo(
    () => ["ALL", ...Array.from(new Set(sections.flatMap((s) => s.endpoints.map((ep) => ep.method))))],
    [sections],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sections
      .map((section) => ({
        ...section,
        endpoints: section.endpoints.filter((ep) => {
          if (method !== "ALL" && ep.method !== method) return false;
          if (!q) return true;
          return `${ep.method} ${ep.path} ${ep.desc} ${section.title}`.toLowerCase().includes(q);
        }),
      }))
      .filter((section) => section.endpoints.length > 0);
  }, [sections, query, method]);

  const totalShown = filtered.reduce((sum, s) => sum + s.endpoints.length, 0);
  const total = sections.reduce((sum, s) => sum + s.endpoints.length, 0);

  const jumpTo = (title: string) => {
    const match = filtered.find((s) => s.title === title);
    if (!match) return;
    setQuery("");
    setMethod("ALL");
    const id = `api-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <div className="space-y-10">
      <div data-testid="api-auth-callout" className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-900">
        <span className="font-semibold">Authentication &amp; service calls:</span> operator routes use the signed-in session; service-to-service calls use the documented HMAC service signature or sealed API keys. Response details must match the running backend — nothing here implies live trading access.
      </div>

      <section aria-label="SDKs and libraries">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">SDKs &amp; Libraries</h2>
            <p className="mt-1 text-sm text-gray-600">Copy the install command or open the shared documentation hub. Package availability depends on your deployment.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {sdks.map((sdk) => (
            <div key={sdk.language} className="rounded-xl border border-gray-100 bg-gray-50 p-5">
              <h3 className="mb-2 font-semibold text-gray-900">{sdk.language}</h3>
              <div className="mb-3 flex items-start gap-2">
                <code className="block min-w-0 flex-1 break-all rounded bg-gray-200 px-2 py-1 text-xs text-gray-700">
                  {sdk.install}
                </code>
                <CopyTextButton text={sdk.install} label="Copy" ariaLabel={`Copy ${sdk.language} install command`} className="shrink-0 rounded-md border border-gray-200 bg-white p-1.5 text-gray-500 hover:text-gray-900" />
              </div>
              <Link href={sdk.docs} className="text-sm font-medium text-blue-600 hover:text-blue-700">
                Documentation →
              </Link>
            </div>
          ))}
        </div>
      </section>

      <div className="sticky top-16 z-20 -mx-2 rounded-xl border border-gray-200 bg-white/95 p-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search endpoints, paths or descriptions…"
              aria-label="Search API endpoints"
              className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter endpoints by method">
            {methods.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                aria-pressed={method === m}
                className={
                  method === m
                    ? "rounded-md bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white"
                    : "rounded-md bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-200"
                }
              >
                {m}
              </button>
            ))}
          </div>
          <span className="ml-auto text-xs text-gray-500">{totalShown} of {total} endpoints</span>
          {query || method !== "ALL" ? (
            <button type="button" onClick={() => { setQuery(""); setMethod("ALL"); }} className="text-xs font-medium text-blue-600 hover:underline">
              Clear filters
            </button>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {sections.map((section) => (
            <button
              key={section.title}
              type="button"
              onClick={() => jumpTo(section.title)}
              className="rounded-md border border-gray-200 px-2 py-0.5 text-xs text-gray-600 hover:border-blue-300 hover:text-blue-700"
            >
              {section.title}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 p-10 text-center">
          <p className="text-sm font-medium text-gray-900">No endpoints match “{query}”</p>
          <p className="mt-1 text-sm text-gray-500">Try a shorter path or clear the method filter.</p>
          <button type="button" onClick={() => { setQuery(""); setMethod("ALL"); }} className="mt-3 text-sm font-medium text-blue-600 hover:underline">
            Clear filters
          </button>
        </div>
      ) : (
        filtered.map((section) => {
          const id = `api-${section.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
          return (
            <section key={section.title} id={id} className="scroll-mt-36">
              <h2 className="mb-4 text-xl font-bold text-gray-900">{section.title}</h2>
              <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white">
                {section.endpoints.map((ep, i) => (
                  <div
                    key={ep.path}
                    className={`flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-6 sm:py-4 ${
                      i < section.endpoints.length - 1 ? "border-b border-gray-50" : ""
                    }`}
                  >
                    <span className={`min-w-[52px] rounded-md px-2 py-1 text-center text-xs font-bold ${methodColors[ep.method] || "bg-gray-100 text-gray-600"}`}>
                      {ep.method}
                    </span>
                    <code className="break-all text-sm font-mono text-gray-800">{ep.path}</code>
                    <span className="flex-1 text-sm text-gray-600 sm:text-right">{ep.desc}</span>
                    <CopyTextButton text={ep.path} label="Copy" ariaLabel={`Copy endpoint ${ep.method} ${ep.path}`} className="shrink-0 self-start rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-500 hover:bg-gray-50 hover:text-gray-900 sm:self-auto" />
                  </div>
                ))}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
