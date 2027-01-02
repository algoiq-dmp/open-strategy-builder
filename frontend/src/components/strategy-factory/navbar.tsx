"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import {
  Menu,
  X,
  ChevronDown,
  Bot,
  MessageSquare,
} from "lucide-react";
import { BrandLogo } from "@/components/brand";

interface NavLink {
  label: string;
  href: string;
}

const navLinks: NavLink[] = [
  { label: "Home", href: "/strategy-factory" },
  { label: "Features", href: "/strategy-factory#features" },
  { label: "Architecture", href: "/strategy-factory/architecture" },
  { label: "Documentation", href: "/strategy-factory/docs" },
  { label: "API", href: "/strategy-factory/api" },
  { label: "FAQ", href: "/strategy-factory/faq" },
];

const mobileMenuVariants = {
  closed: { opacity: 0, height: 0, transition: { duration: 0.25, ease: "easeInOut" } },
  open: { opacity: 1, height: "auto", transition: { duration: 0.3, ease: "easeInOut" } },
};

const mobileItemVariants = {
  closed: { opacity: 0, x: -12 },
  open: (i: number) => ({
    opacity: 1,
    x: 0,
    transition: { delay: i * 0.04, type: "spring", stiffness: 300, damping: 25 },
  }),
};

export function StrategyFactoryNavbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isAuthenticated: authed } = useAuth();

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [mobileOpen]);

  return (
    <motion.header
      initial={{ y: -80 }}
      animate={{ y: 0 }}
      transition={{ type: "spring", stiffness: 200, damping: 28 }}
      className={cn(
        "fixed top-0 left-0 right-0 z-50 transition-all duration-300",
        scrolled
          ? "bg-white/85 backdrop-blur-xl shadow-[0_1px_3px_rgba(0,0,0,0.06),0_4px_16px_rgba(0,0,0,0.04)] border-b border-gray-200/60"
          : "bg-white border-b border-transparent"
      )}
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          <a
            href="/strategy-factory"
            className="flex items-center group transition-transform duration-200 hover:scale-[1.02]"
            aria-label="ALGO Strategy Factory by ALGO IQ — home"
          >
            <BrandLogo size={36} decorative />
          </a>

          <nav className="hidden lg:flex items-center gap-1">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="px-3 py-2 text-sm font-medium text-gray-600 hover:text-blue-600 rounded-lg hover:bg-blue-50/70 transition-colors duration-200"
              >
                {link.label}
              </a>
            ))}
            <a
              href="/strategy-factory#ask-ai"
              className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-purple-600 hover:text-purple-700 rounded-lg hover:bg-purple-50/70 transition-colors duration-200 ml-1"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Ask AI
            </a>
          </nav>

          <div className="hidden lg:flex items-center gap-3">
            <a
              href={authed ? "/dashboard" : "/login"}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 hover:shadow-md active:scale-[0.98] transition-all duration-200"
            >
              {authed ? "Open app" : "Sign in"}
            </a>
          </div>

          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="lg:hidden inline-flex items-center justify-center rounded-lg p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
          >
            <AnimatePresence mode="wait">
              {mobileOpen ? (
                <motion.div
                  key="close"
                  initial={{ rotate: -90, opacity: 0 }}
                  animate={{ rotate: 0, opacity: 1 }}
                  exit={{ rotate: 90, opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  <X className="h-5 w-5" />
                </motion.div>
              ) : (
                <motion.div
                  key="menu"
                  initial={{ rotate: 90, opacity: 0 }}
                  animate={{ rotate: 0, opacity: 1 }}
                  exit={{ rotate: -90, opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  <Menu className="h-5 w-5" />
                </motion.div>
              )}
            </AnimatePresence>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            variants={mobileMenuVariants}
            initial="closed"
            animate="open"
            exit="closed"
            className="lg:hidden overflow-hidden bg-white border-b border-gray-200"
          >
            <div className="px-4 py-3 space-y-1">
              {navLinks.map((link, i) => (
                <motion.div
                  key={link.href}
                  variants={mobileItemVariants}
                  custom={i}
                  initial="closed"
                  animate="open"
                >
                  <a
                    href={link.href}
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-lg px-3 py-2.5 text-sm font-medium text-gray-600 hover:text-blue-600 hover:bg-blue-50/70 transition-colors"
                  >
                    {link.label}
                  </a>
                </motion.div>
              ))}
              <motion.div
                variants={mobileItemVariants}
                custom={navLinks.length}
                initial="closed"
                animate="open"
              >
                <a
                  href="/strategy-factory#ask-ai"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-purple-600 hover:text-purple-700 hover:bg-purple-50/70 transition-colors"
                >
                  <Bot className="h-4 w-4" />
                  Ask AI
                </a>
              </motion.div>
              <motion.div
                variants={mobileItemVariants}
                custom={navLinks.length + 1}
                initial="closed"
                animate="open"
                className="pt-2"
              >
                <a
                  href={authed ? "/dashboard" : "/login"}
                  className="block w-full text-center rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition-colors"
                >
                  {authed ? "Open app" : "Sign in"}
                </a>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
