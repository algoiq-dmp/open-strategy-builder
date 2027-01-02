"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { getMenuItemsForRole } from "@/lib/menu-data";
import { useAuth } from "@/lib/auth-context";

interface Command {
  id: string;
  label: string;
  group: string;
  action: string;
  roles?: string[];
}

const allActionCommands: Command[] = [
  { id: "act-builder", label: "Create a new strategy", group: "Actions", action: "/builder?new=1", roles: ["admin", "trader"] },
  { id: "act-ai-builder", label: "Create a strategy with AI", group: "Actions", action: "/ai-builder", roles: ["admin", "trader", "analyst"] },
  { id: "act-strategies", label: "Open Strategy Bank", group: "Actions", action: "/strategies" },
  { id: "act-testing", label: "Open Test & Validate", group: "Actions", action: "/testing" },
  { id: "act-readiness", label: "Open Kuber Alpha readiness", group: "Actions", action: "/readiness" },
  { id: "act-connectivity", label: "Open Engine Connectivity", group: "Actions", action: "/connectivity", roles: ["admin"] },
  { id: "act-settings", label: "Open Settings", group: "Actions", action: "/settings" },
];

function buildCommandsForRole(role?: string | null): Command[] {
  const effectiveRole = role || "viewer";
  const navCommands = getMenuItemsForRole(effectiveRole).flatMap((item) => {
    const own: Command = {
      id: `nav-${item.id}`,
      label: item.label,
      group: "Navigate",
      action: item.path,
    };
    const children = (item.children || []).map((child) => ({
      id: `nav-${child.id}`,
      label: `${item.label} → ${child.label}`,
      group: "Navigate",
      action: child.path,
    }));
    return [own, ...children];
  });
  const actionCommands = allActionCommands.filter(
    (command) => !command.roles || command.roles.includes(effectiveRole),
  );
  return [...actionCommands, ...navCommands];
}

const shortcuts = [
  { keys: "⌘K", label: "Open command palette" },
  { keys: "?", label: "Show this shortcut sheet" },
  { keys: "⌘S", label: "Save strategy (builder / forms)" },
  { keys: "← →", label: "Previous / next builder step" },
  { keys: "↑ ↓", label: "Move through palette results" },
  { keys: "↵", label: "Open selected result" },
  { keys: "Esc", label: "Close palette, drawer or sheet (or exit focus mode)" },
  { keys: "⌘⇧F", label: "Toggle focus mode (hide chrome)" },
  { keys: "⌘⇧D", label: "Cycle density (compact / comfortable / presentation)" },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const router = useRouter();
  const { user } = useAuth();
  const commands = useMemo(() => buildCommandsForRole(user?.role), [user?.role]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q),
    );
  }, [query, commands]);

  const execute = useCallback(
    (action: string) => {
      router.push(action);
      setOpen(false);
      setQuery("");
      setSelectedIndex(0);
    },
    [router],
  );

  const show = useCallback(() => {
    setOpen(true);
    setQuery("");
    setSelectedIndex(0);
  }, []);

  const showShortcuts = useCallback(() => {
    setSheetOpen(true);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((p) => !p);
        setQuery("");
        setSelectedIndex(0);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("osf-save"));
      }
      if (e.key === "?" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setSheetOpen(true);
      }
      if (e.key === "Escape" && open) {
        setOpen(false);
        setQuery("");
      }
      if (e.key === "Escape" && sheetOpen) {
        setSheetOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("osf-open-palette", show);
    window.addEventListener("osf-open-shortcuts", showShortcuts);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("osf-open-palette", show);
      window.removeEventListener("osf-open-shortcuts", showShortcuts);
    };
  }, [open, sheetOpen, show, showShortcuts]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, filtered.length - 1));
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    }
    if (e.key === "Enter" && filtered[selectedIndex]) {
      execute(filtered[selectedIndex].action);
    }
  };

  return (
    <>
      <AnimatePresence>
        {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          className="fixed inset-0 z-[var(--z-popover)] flex items-start justify-center pt-[15vh]"
        >
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => {
              setOpen(false);
              setQuery("");
            }}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -6 }}
            transition={{ duration: 0.12 }}
            className="relative w-full max-w-lg overflow-hidden rounded-xl border border-border bg-card shadow-2xl 2xl:max-w-[780px]"
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            data-testid="command-palette"
          >
            <div className="flex items-center border-b border-border px-4">
              <svg
                className="h-4 w-4 shrink-0 text-muted-foreground"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Search pages, actions…"
                aria-label="Search pages and actions"
                className="flex-1 border-0 bg-transparent px-3 py-3.5 text-sm text-foreground outline-none placeholder:text-muted-foreground/80"
              />
              <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                ESC
              </kbd>
            </div>
            <div className="grid max-h-72 gap-1 overflow-y-auto p-2 2xl:max-h-96 2xl:grid-cols-2">
              {filtered.length === 0 && (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No results for &ldquo;{query}&rdquo;
                </p>
              )}
              {filtered.map((cmd, i) => (
                <button
                  key={cmd.id}
                  onClick={() => execute(cmd.action)}
                  onMouseEnter={() => setSelectedIndex(i)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    i === selectedIndex
                      ? "bg-primary/10 text-primary"
                      : "text-foreground hover:bg-muted"
                  }`}
                >
                  <span className="truncate">{cmd.label}</span>
                  <span className="ml-3 shrink-0 text-xs uppercase tracking-wider text-muted-foreground/80">
                    {cmd.group}
                  </span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 border-t border-border px-4 py-2 text-xs text-muted-foreground">
              <span>↑↓ navigate</span>
              <span>↵ open</span>
              <span>esc close</span>
              <span className="ml-auto">? shortcuts</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>

    <AnimatePresence>
      {sheetOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          className="fixed inset-0 z-[var(--z-popover)] flex items-start justify-center pt-[15vh]"
        >
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setSheetOpen(false)}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -6 }}
            transition={{ duration: 0.12 }}
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard shortcuts"
            className="relative w-full max-w-md overflow-hidden rounded-xl border border-border bg-card shadow-2xl 2xl:max-w-lg"
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">Keyboard shortcuts</h2>
              <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                ESC
              </kbd>
            </div>
            <dl className="divide-y divide-border/60">
              {shortcuts.map((s) => (
                <div key={s.keys} className="flex items-center justify-between px-4 py-2">
                  <dt className="text-xs text-foreground">{s.label}</dt>
                  <dd>
                    <kbd className="rounded border border-border bg-muted/40 px-1.5 py-0.5 font-mono text-xs text-foreground">
                      {s.keys}
                    </kbd>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
              Press <span className="font-mono text-foreground">?</span> anywhere outside a text
              field to reopen this sheet.
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  </>
  );
}
