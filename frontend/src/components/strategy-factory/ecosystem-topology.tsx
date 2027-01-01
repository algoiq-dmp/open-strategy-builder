"use client";

import React, { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { ecosystemTopology, type TopologyNode } from "@/data/strategy-factory/topology";

const tierColors: Record<number, { bg: string; text: string; border: string }> = {
  0: { bg: "bg-slate-100", text: "text-slate-700", border: "border-slate-300" },
  1: { bg: "bg-blue-50", text: "text-blue-700", border: "border-blue-300" },
  2: { bg: "bg-violet-50", text: "text-violet-700", border: "border-violet-300" },
  3: { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-300" },
  4: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-300" },
};

const tierLabelColors: Record<number, string> = {
  0: "bg-slate-400",
  1: "bg-blue-500",
  2: "bg-violet-500",
  3: "bg-emerald-500",
  4: "bg-amber-500",
};

function NodeTooltip({ node }: { node: TopologyNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 6, scale: 0.95 }}
      transition={{ duration: 0.15 }}
      className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 rounded-lg border border-gray-200 bg-white shadow-xl z-50 p-4"
    >
      <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-px">
        <div className="h-2.5 w-2.5 rotate-45 border-r border-b border-gray-200 bg-white" />
      </div>
      <h4 className="text-sm font-bold text-gray-900 mb-1">{node.label}</h4>
      <p className="text-xs text-gray-500 mb-2">{node.description}</p>
      <div>
        <h5 className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1">
          Responsibilities
        </h5>
        <ul className="space-y-0.5">
          {node.responsibilities.map((r, i) => (
            <li key={i} className="text-xs text-gray-600 flex items-center gap-1.5">
              <span className="h-1 w-1 rounded-full bg-gray-400 flex-shrink-0" />
              {r}
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-2 pt-2 border-t border-gray-100">
        <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">
          Connected: {node.connectedTo.filter((c) => c !== "all").join(", ")}
        </span>
      </div>
    </motion.div>
  );
}

function ConnectionLines({
  nodes,
  hoveredNode,
}: {
  nodes: TopologyNode[];
  hoveredNode: string | null;
}) {
  const nodePositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const containerWidth = 1000;
    const tierPadding = 60;
    const usableWidth = containerWidth - tierPadding * 2;
    const nodeHeight = 140;

    const tiers = new Map<number, TopologyNode[]>();
    nodes.forEach((n) => {
      if (!tiers.has(n.tier)) tiers.set(n.tier, []);
      tiers.get(n.tier)!.push(n);
    });

    tiers.forEach((tierNodes, tier) => {
      tierNodes.forEach((node, i) => {
        const x = tierPadding + (usableWidth / (tierNodes.length + 1)) * (i + 1);
        const y = 60 + tier * nodeHeight;
        map.set(node.id, { x, y });
      });
    });

    return map;
  }, [nodes]);

  const lines: { from: string; to: string; x1: number; y1: number; x2: number; y2: number }[] = [];

  nodes.forEach((node) => {
    const from = nodePositions.get(node.id);
    if (!from) return;

    node.connectedTo.forEach((targetId) => {
      if (targetId === "all") return;
      const to = nodePositions.get(targetId);
      if (!to) return;

      lines.push({
        from: node.id,
        to: targetId,
        x1: from.x,
        y1: from.y + 20,
        x2: to.x,
        y2: to.y - 20,
      });
    });
  });

  return (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none"
      viewBox="0 0 1000 800"
      preserveAspectRatio="xMidYMid meet"
    >
      {lines.map((line, i) => {
        const isHighlighted =
          hoveredNode === line.from || hoveredNode === line.to;
        const midX = (line.x1 + line.x2) / 2;
        const midY = (line.y1 + line.y2) / 2;

        return (
          <g key={i}>
            <motion.path
              d={`M${line.x1},${line.y1} C${line.x1},${midY} ${line.x2},${midY} ${line.x2},${line.y2}`}
              fill="none"
              stroke={isHighlighted ? "#3b82f6" : "#e2e8f0"}
              strokeWidth={isHighlighted ? 2 : 1}
              initial={{ pathLength: 0, opacity: 0 }}
              whileInView={{ pathLength: 1, opacity: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 1, delay: i * 0.02, ease: "easeInOut" }}
            />
            {isHighlighted && (
              <motion.circle
                cx={midX}
                cy={midY}
                r={3}
                fill="#3b82f6"
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.2 }}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function EcosystemTopology() {
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);

  const tiers = useMemo(() => {
    const map = new Map<number, TopologyNode[]>();
    ecosystemTopology.nodes.forEach((node) => {
      if (!map.has(node.tier)) map.set(node.tier, []);
      map.get(node.tier)!.push(node);
    });
    return Array.from(map.entries()).sort(([a], [b]) => a - b);
  }, []);

  return (
    <section className="relative bg-gray-50/50 py-16 sm:py-20 lg:py-16 2xl:py-24 overflow-hidden">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ type: "spring", stiffness: 200, damping: 25 }}
          className="text-center mb-12 sm:mb-16"
        >
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-gray-900">
            Ecosystem Topology
          </h2>
          <p className="mt-3 text-lg text-gray-500 max-w-2xl mx-auto">
            The Algo IQ Ecosystem comprises 20+ interconnected products across 5
            tiers, from data ingestion to live trading.
          </p>
        </motion.div>

        <div className="relative rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden p-4 sm:p-6">
          <div className="relative w-full" style={{ paddingBottom: "80%" }}>
            <div className="absolute inset-0 flex flex-col">
              {tiers.map(([tier, tierNodes]) => (
                <div key={tier} className="flex-1 flex items-center relative">
                  <div
                    className={cn(
                      "absolute left-0 top-0 bottom-0 w-40 sm:w-48 flex items-center justify-center",
                      "border-r border-dashed border-gray-200"
                    )}
                  >
                    <div className="text-center">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-md px-2.5 py-1 text-xs font-bold text-white shadow-sm",
                          tierLabelColors[tier]
                        )}
                      >
                        {ecosystemTopology.layers[tier]}
                      </span>
                    </div>
                  </div>

                  <div className="ml-40 sm:ml-48 flex-1 flex items-center justify-around px-2 sm:px-4 py-3">
                    {tierNodes.map((node) => (
                      <div
                        key={node.id}
                        className="relative"
                        onMouseEnter={() => setHoveredNode(node.id)}
                        onMouseLeave={() => setHoveredNode(null)}
                      >
                        <motion.button
                          initial={{ opacity: 0, scale: 0.8 }}
                          whileInView={{ opacity: 1, scale: 1 }}
                          viewport={{ once: true }}
                          transition={{
                            type: "spring",
                            stiffness: 200,
                            damping: 22,
                          }}
                          whileHover={{ scale: 1.08, y: -2 }}
                          whileTap={{ scale: 0.95 }}
                          className={cn(
                            "group relative rounded-xl border-2 px-3 py-2 sm:px-4 sm:py-3 text-center transition-all duration-200",
                            tierColors[tier].bg,
                            tierColors[tier].border,
                            hoveredNode === node.id
                              ? "shadow-lg ring-2 ring-blue-400/30 z-20"
                              : "shadow-sm"
                          )}
                        >
                          <span
                            className={cn(
                              "block text-xs sm:text-sm font-bold whitespace-nowrap",
                              tierColors[tier].text
                            )}
                          >
                            {node.label}
                          </span>
                          <span className="block text-xs text-gray-500 mt-0.5 whitespace-nowrap">
                            {node.description}
                          </span>
                        </motion.button>

                        <AnimatePresence>
                          {hoveredNode === node.id && <NodeTooltip node={node} />}
                        </AnimatePresence>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="absolute inset-0 pointer-events-none">
              <ConnectionLines
                nodes={ecosystemTopology.nodes}
                hoveredNode={hoveredNode}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
