"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useHelpStore } from "@/stores/help-store";
import { getHelpTopicForPath } from "@/lib/help-topics";

export function HelpButton() {
  const { open, openPanel } = useHelpStore();
  const pathname = usePathname();

  // The public /strategy-factory microsite owns its own documentation and light
  // surface; the app help FAB must not overlap it. The Builder provides step
  // help triggers in its sticky toolbar, so hide the FAB there to keep the
  // sticky bottom navigation (Next / Finish & Save) unobstructed.
  if ((pathname ?? "").startsWith("/strategy-factory")) return null;
  if ((pathname ?? "") === "/builder" || (pathname ?? "").startsWith("/builder/")) return null;

  const topic = getHelpTopicForPath(pathname);

  return (
    <AnimatePresence>
      {!open && (
        <motion.button
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0, opacity: 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 20 }}
          onClick={() => openPanel(topic ?? undefined)}
          className="fixed bottom-6 right-6 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-colors"
          aria-label={topic ? "Open help for this page" : "Open help"}
          title={topic ? "Help for this page" : "Help"}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
            <path d="M12 17h.01" />
          </svg>
        </motion.button>
      )}
    </AnimatePresence>
  );
}
