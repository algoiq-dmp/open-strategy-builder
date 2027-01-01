"use client";

import React from "react";
import { motion } from "framer-motion";
import { ExternalLink } from "lucide-react";
import { BrandLogo } from "@/components/brand";

interface EcosystemProduct {
  id: string;
  name: string;
}

const ecosystemProducts: EcosystemProduct[] = [
  { id: "extranet", name: "Extranet" },
  { id: "ganesh", name: "Ganesh" },
  { id: "lakshmi", name: "Lakshmi" },
  { id: "suchak", name: "Suchak" },
  { id: "manthan", name: "Manthan" },
  { id: "garuda", name: "Garuda" },
  { id: "kavach", name: "Kavach" },
  { id: "rakshak", name: "Rakshak" },
  { id: "delta-xi", name: "Delta XI" },
  { id: "spread-watch", name: "Spread Watch" },
  { id: "strategy-factory", name: "Strategy Factory" },
  { id: "dxcc", name: "DXCC" },
  { id: "kuber-alpha", name: "Kuber Alpha" },
  { id: "vega", name: "Vega OMS" },
  { id: "talkdelta", name: "TalkDelta" },
  { id: "talkoptions", name: "TalkOptions" },
  { id: "aalap-mis", name: "AALAP MIS" },
  { id: "narad", name: "Narad" },
  { id: "suraksha", name: "Suraksha" },
  { id: "ai-agents", name: "AI Agents" },
];

const productLinks = [
  { label: "Features", href: "/strategy-factory#features" },
  { label: "Architecture", href: "/strategy-factory/architecture" },
  { label: "Documentation", href: "/strategy-factory/docs" },
  { label: "API", href: "/strategy-factory/api" },
  { label: "FAQ", href: "/strategy-factory/faq" },
  { label: "Ask AI", href: "/strategy-factory#ask-ai" },
  { label: "Strategy Academy", href: "/strategy-factory/docs" },
];

const resourceLinks = [
  { label: "Documentation", href: "/strategy-factory/docs" },
  { label: "API Reference", href: "/strategy-factory/api" },
  { label: "FAQ", href: "/strategy-factory/faq" },
  { label: "Troubleshooting", href: "/strategy-factory/troubleshooting" },
  { label: "Release Notes", href: "/strategy-factory/certification/reports" },
  { label: "System Status", href: "/strategy-factory/testing" },
];

const companyLinks = [
  { label: "About Us", href: "/about" },
  { label: "Guidelines", href: "/guidelines" },
  { label: "Platform Overview", href: "/strategy-factory" },
];

const footerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.06, delayChildren: 0.1 },
  },
};

const columnVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: "spring", stiffness: 200, damping: 25 },
  },
};

export function StrategyFactoryFooter() {
  const halfLength = Math.ceil(ecosystemProducts.length / 2);
  const leftEcosystem = ecosystemProducts.slice(0, halfLength);
  const rightEcosystem = ecosystemProducts.slice(halfLength);

  return (
    <footer className="bg-gray-900 text-gray-300">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="py-14 lg:py-16">
          <motion.div
            variants={footerVariants}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, margin: "-50px" }}
            className="grid grid-cols-2 md:grid-cols-12 gap-8"
          >
            <motion.div
              variants={columnVariants}
              className="col-span-2 md:col-span-4"
            >
              <div className="mb-4">
                <BrandLogo size={38} scheme="on-dark" />
              </div>
              <p className="text-sm text-gray-400 leading-relaxed mb-5 max-w-sm">
                Enterprise AI Strategy Builder, Backtesting &amp; Deployment
                Platform. Part of the Algo IQ Ecosystem — a complete suite
                of 20+ integrated trading products.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/about"
                  className="inline-flex items-center gap-1 rounded-md bg-gray-800 px-2.5 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
                >
                  About Strategy Factory
                </a>
                <a
                  href="/guidelines"
                  className="inline-flex items-center gap-1 rounded-md bg-gray-800 px-2.5 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
                >
                  Trading Guidelines
                </a>
              </div>
            </motion.div>

            <motion.div variants={columnVariants} className="col-span-1 md:col-span-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-4">
                Product
              </h4>
              <ul className="space-y-2.5">
                {productLinks.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      className="text-sm text-gray-400 hover:text-white transition-colors duration-200"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </motion.div>

            <motion.div variants={columnVariants} className="col-span-2 md:col-span-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-4">
                Ecosystem
              </h4>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
                <ul className="space-y-2.5">
                  {leftEcosystem.map((product) => (
                    <li key={product.id}>
                      <span className="text-sm text-gray-400">{product.name}</span>
                    </li>
                  ))}
                </ul>
                <ul className="space-y-2.5">
                  {rightEcosystem.map((product) => (
                    <li key={product.id}>
                      <span className="text-sm text-gray-400">{product.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </motion.div>

            <motion.div variants={columnVariants} className="col-span-1 md:col-span-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-4">
                Resources
              </h4>
              <ul className="space-y-2.5">
                {resourceLinks.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      className="text-sm text-gray-400 hover:text-white transition-colors duration-200"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </motion.div>

            <motion.div variants={columnVariants} className="col-span-1 md:col-span-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-4">
                Company
              </h4>
              <ul className="space-y-2.5">
                {companyLinks.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      className="text-sm text-gray-400 hover:text-white transition-colors duration-200"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </motion.div>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ delay: 0.3 }}
          className="border-t border-gray-800 py-6 flex flex-col sm:flex-row items-center justify-between gap-3"
        >
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-gray-500">
              Part of the
            </span>
            <span className="text-xs font-semibold text-blue-400 inline-flex items-center gap-1">
              Algo IQ Ecosystem
              <ExternalLink className="h-3 w-3" />
            </span>
          </div>
          <p className="text-xs text-gray-600">
            &copy; {new Date().getFullYear()} ALGO Strategy Factory by ALGO IQ. All rights reserved.
          </p>
        </motion.div>
      </div>
    </footer>
  );
}
