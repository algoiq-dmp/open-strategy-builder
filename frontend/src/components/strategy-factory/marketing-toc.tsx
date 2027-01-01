"use client";

import React, { useEffect, useState } from "react";

interface TocItem {
  id: string;
  label: string;
  level: number;
}

/**
 * Sticky in-page table of contents for long marketing pages (P2/P3 parity).
 * Collects the page's h2/h3 headings after mount, assigns stable ids and
 * highlights the section currently in view. Shown only on ≥1920px where the
 * 1440px content column leaves room in the right gutter.
 */
export function MarketingToc() {
  const [items, setItems] = useState<TocItem[]>([]);
  const [activeId, setActiveId] = useState("");

  useEffect(() => {
    const main = document.querySelector("main");
    if (!main) return;
    let currentItems: TocItem[] = [];
    let lastSignature = "";

    const updateActive = () => {
      let current = currentItems[0]?.id ?? "";
      for (const item of currentItems) {
        const node = document.getElementById(item.id);
        if (node && node.getBoundingClientRect().top <= 150) current = item.id;
      }
      setActiveId(current);
    };

    const collect = () => {
      const headings = Array.from(main.querySelectorAll<HTMLElement>("h2, h3")).filter(
        (el) => (el.textContent || "").trim().length > 0,
      );
      const collected: TocItem[] = headings.map((el, index) => {
        if (!el.id) el.id = `marketing-section-${index + 1}`;
        el.classList.add("scroll-mt-24");
        return {
          id: el.id,
          label: (el.textContent || "").trim(),
          level: el.tagName === "H3" ? 3 : 2,
        };
      });
      const signature = JSON.stringify(collected);
      if (signature !== lastSignature) {
        lastSignature = signature;
        currentItems = collected;
        setItems(collected);
      }
      updateActive();
    };

    collect();
    // Client-side phase switches replace headings inside <main>; keep the TOC
    // in sync with the current DOM instead of freezing the initial mount list.
    const observer = new MutationObserver(() => collect());
    observer.observe(main, { childList: true, subtree: true, characterData: true });
    window.addEventListener("scroll", updateActive, { passive: true });
    window.addEventListener("resize", updateActive);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", updateActive);
      window.removeEventListener("resize", updateActive);
    };
  }, []);

  if (items.length < 2) return null;

  return (
    <nav
      aria-label="On this page"
      data-testid="marketing-toc"
      className="fixed right-3 top-24 z-30 hidden max-h-[70vh] w-48 overflow-y-auto rounded-lg border border-gray-200 bg-white/95 p-3 shadow-md backdrop-blur 3xl:block"
    >
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
        On this page
      </p>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              aria-current={activeId === item.id ? "location" : undefined}
              className={`block rounded px-1.5 py-1 text-xs leading-4 transition-colors ${
                item.level === 3 ? "pl-4" : ""
              } ${
                activeId === item.id
                  ? "bg-blue-50 font-medium text-blue-700"
                  : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
              }`}
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
