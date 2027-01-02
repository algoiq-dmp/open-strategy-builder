"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";

export interface DocSection {
  title: string;
  items: string[];
}

export function DocsExplorer({ sections }: { sections: DocSection[] }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sections;
    return sections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => `${section.title} ${item}`.toLowerCase().includes(q)),
      }))
      .filter((section) => section.items.length > 0);
  }, [sections, query]);
  const totalItems = sections.reduce((sum, s) => sum + s.items.length, 0);
  const shown = filtered.reduce((sum, s) => sum + s.items.length, 0);

  return (
    <div className="space-y-8">
      <div data-testid="marketing-docs-start" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-5">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Start here</h2>
          <p className="mt-0.5 text-sm text-gray-600">New to the platform? Open the in-app documentation or the detailed help guide, then use the topics below as a map.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link href="/docs" className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700">In-app docs</Link>
          <Link href="/docs/builder-overview" className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 font-medium text-blue-700 hover:bg-blue-50">Builder overview</Link>
          <a href="/help/Strategy-Factory-Detailed-Help-Guide.pdf" download className="text-blue-700 hover:underline">Offline PDF guide</a>
        </div>
      </div>

      <div className="relative max-w-2xl">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }}
          placeholder="Search documentation topics…"
          aria-label="Search marketing documentation"
          className="w-full rounded-xl border border-gray-200 bg-white py-2.5 pl-10 pr-24 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded px-1.5 py-0.5 text-xs text-gray-500 hover:bg-gray-100 hover:text-gray-900"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear
          </button>
        ) : (
          <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">{totalItems} topics</span>
        )}
      </div>
      <p className="text-sm text-gray-500">{shown} of {totalItems} topics shown</p>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 p-10 text-center">
          <p className="text-sm font-medium text-gray-900">No documentation topics match “{query}”</p>
          <p className="mt-1 text-sm text-gray-500">Try a shorter term, or open the in-app docs and help guide.</p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm">
            <button type="button" onClick={() => setQuery("")} className="font-medium text-blue-600 hover:underline">Reset search</button>
            <Link href="/docs" className="text-gray-600 hover:text-gray-900">Open in-app docs</Link>
            <Link href="/strategy-factory/troubleshooting" className="text-gray-600 hover:text-gray-900">Troubleshooting</Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((section) => (
            <div key={section.title} className="rounded-2xl border border-gray-100 bg-white p-6 transition-shadow hover:shadow-md">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-gray-900">{section.title}</h2>
                <span className="rounded-full bg-gray-100 px-2 py-0.5 font-mono text-xs text-gray-600">{section.items.length}</span>
              </div>
              <ul className="space-y-2">
                {section.items.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm leading-6 text-gray-600">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
