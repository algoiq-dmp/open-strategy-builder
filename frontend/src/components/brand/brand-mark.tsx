"use client";

import React, { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * ALGO STRATEGY FACTORY — Modular Blocks mark.
 *
 * Three isometric cubes built from reusable blocks (top + bottom-left cool
 * faces, top-right and bottom-right gold accents). Recreated as clean vector
 * artwork from the brand asset pack (`Algo_Strategy_Factory_Brand_Assets`).
 *
 * Face colours are driven by CSS custom properties (`--asf-cool-*`) so the
 * mark adapts automatically to the active theme:
 *   - dark surfaces  -> ivory/white blocks + gold (matches App Icon / dark lockup)
 *   - light surfaces -> deep navy blocks + gold (matches primary horizontal lockup)
 */
export type BrandMarkTone = "auto" | "on-light" | "on-dark";

export interface BrandMarkProps extends Omit<React.SVGProps<SVGSVGElement>, "title"> {
  /** Accessible label. Omit when the mark is decorative (default). */
  title?: string;
  /** Optional tone override for fixed surface contexts. */
  tone?: BrandMarkTone;
}

export function BrandMark({
  className,
  title,
  tone = "auto",
  ...props
}: BrandMarkProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (name: string) => `asf-${name}-${uid}`;

  const toneClass =
    tone === "on-light"
      ? "asf-on-light"
      : tone === "on-dark"
        ? "asf-on-dark"
        : undefined;

  return (
    <svg
      viewBox="0 0 190 185"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", toneClass, className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      <defs>
        <linearGradient id={id("cool-top")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--asf-cool-top-a, #24508c)" />
          <stop offset="1" stopColor="var(--asf-cool-top-b, #163c70)" />
        </linearGradient>
        <linearGradient id={id("cool-left")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--asf-cool-left-a, #123362)" />
          <stop offset="1" stopColor="var(--asf-cool-left-b, #0b234b)" />
        </linearGradient>
        <linearGradient id={id("cool-right")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--asf-cool-right-a, #173f75)" />
          <stop offset="1" stopColor="var(--asf-cool-right-b, #0f2f5f)" />
        </linearGradient>
        <linearGradient id={id("gold-top")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f0d07a" />
          <stop offset="1" stopColor="#dcb455" />
        </linearGradient>
        <linearGradient id={id("gold-left")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d2a340" />
          <stop offset="1" stopColor="#a87b25" />
        </linearGradient>
        <linearGradient id={id("gold-right")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ddb14e" />
          <stop offset="1" stopColor="#b98a2f" />
        </linearGradient>
      </defs>

      {/* Top cube — cool faces + gold right face */}
      <polygon
        points="95,8.12 137.02,32 95,55.88 52.98,32"
        fill={`url(#${id("cool-top")})`}
      />
      <polygon
        points="51.99,33.64 94.01,57.52 94.01,103.36 51.99,79.48"
        fill={`url(#${id("cool-left")})`}
      />
      <polygon
        points="95.99,57.52 138.01,33.64 138.01,79.48 95.99,103.36"
        fill={`url(#${id("gold-right")})`}
      />

      {/* Bottom-left cube — cool faces */}
      <polygon
        points="49,82.12 91.02,106 49,129.88 6.98,106"
        fill={`url(#${id("cool-top")})`}
      />
      <polygon
        points="5.99,107.64 48.01,131.52 48.01,177.36 5.99,153.48"
        fill={`url(#${id("cool-left")})`}
      />
      <polygon
        points="49.99,131.52 92.01,107.64 92.01,153.48 49.99,177.36"
        fill={`url(#${id("cool-right")})`}
      />

      {/* Bottom-right cube — gold faces */}
      <polygon
        points="141,82.12 183.02,106 141,129.88 98.98,106"
        fill={`url(#${id("gold-top")})`}
      />
      <polygon
        points="97.99,107.64 140.01,131.52 140.01,177.36 97.99,153.48"
        fill={`url(#${id("gold-left")})`}
      />
      <polygon
        points="141.99,131.52 184.01,107.64 184.01,153.48 141.99,177.36"
        fill={`url(#${id("gold-right")})`}
      />
    </svg>
  );
}
