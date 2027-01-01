"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { BrandMark, type BrandMarkTone } from "./brand-mark";

export type BrandLogoVariant = "horizontal" | "mark";

export interface BrandLogoProps {
  /** Horizontal lockup (mark + wordmark) or mark-only icon. */
  variant?: BrandLogoVariant;
  /** Height of the mark / overall lockup in pixels. */
  size?: number;
  /** Surface tone override. `auto` follows the active theme. */
  scheme?: BrandMarkTone;
  /** Show the "by ALGO IQ" tagline line (default true). */
  showTagline?: boolean;
  /** Hide from assistive tech when wrapped in an already-labelled link. */
  decorative?: boolean;
  /** Accessible name when not decorative. */
  label?: string;
  className?: string;
}

/**
 * ALGO STRATEGY FACTORY by ALGO IQ — horizontal brand lockup.
 *
 * Typography guidance from the brand pack: modern geometric sans-serif, bold
 * weights for the product name (Montserrat / Inter suggested, system sans
 * fallback so the UI never blocks on a third-party font request).
 */
export function BrandLogo({
  variant = "horizontal",
  size = 36,
  scheme = "auto",
  showTagline = true,
  decorative = false,
  label = "ALGO Strategy Factory by ALGO IQ",
  className,
}: BrandLogoProps) {
  const toneClass =
    scheme === "on-light"
      ? "asf-on-light"
      : scheme === "on-dark"
        ? "asf-on-dark"
        : undefined;

  if (variant === "mark") {
    return (
      <BrandMark
        tone={scheme}
        title={decorative ? undefined : label}
        className={className}
        style={{ height: size, width: size }}
      />
    );
  }

  const wordmarkStyle: React.CSSProperties = {
    fontFamily:
      'var(--font-montserrat), Montserrat, Inter, "Segoe UI", ui-sans-serif, system-ui, -apple-system, sans-serif',
    color: "var(--asf-ink, #0f2b5c)",
  };

  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
      data-brand-logo="horizontal"
      className={cn(
        "inline-flex select-none items-center whitespace-nowrap align-middle",
        toneClass,
        className,
      )}
      style={{ fontSize: `${size}px`, lineHeight: 1, ...wordmarkStyle }}
    >
      <BrandMark style={{ height: `${size}px`, width: "auto" }} />

      {/* Gold vertical divider */}
      <span
        aria-hidden="true"
        className="mx-[0.16em] block w-[0.045em] min-w-[1.5px] self-stretch rounded-full"
        style={{
          background:
            "linear-gradient(180deg, #e2bc5d 0%, #c9a14a 45%, #a67b25 100%)",
        }}
      />

      {/* Wordmark */}
      <span
        aria-hidden="true"
        className="flex flex-col justify-center leading-none"
        style={wordmarkStyle}
      >
        <span
          className="font-extrabold italic tracking-[0.015em]"
          style={{ fontSize: "0.36em", lineHeight: 0.92 }}
        >
          ALGO
        </span>

        <span className="mt-[0.05em] flex items-center gap-[0.06em]">
          <span
            className="font-extrabold italic tracking-[-0.015em]"
            style={{ fontSize: "0.4em", lineHeight: 1 }}
          >
            STRATEGY
          </span>
          <span
            className="inline-flex -skew-x-12 items-center px-[0.16em] py-[0.05em]"
            style={{
              background:
                "linear-gradient(180deg, #e6c369 0%, #c9a14a 48%, #a87b25 100%)",
              boxShadow: "0 1px 1px rgba(15, 43, 92, 0.18)",
            }}
          >
            <span
              className="skew-x-12 font-extrabold italic tracking-[0.01em] text-white"
              style={{ fontSize: "0.4em", lineHeight: 1 }}
            >
              FACTORY
            </span>
          </span>
        </span>

        {showTagline ? (
          <span className="mt-[0.05em] flex items-center gap-[0.08em]">
            <span
              className="block h-[0.045em] min-h-[1.5px] flex-1 -skew-x-[38deg]"
              style={{
                background:
                  "linear-gradient(90deg, #e2bc5d 0%, #c9a14a 55%, #a67b25 100%)",
              }}
            />
            <span className="flex items-center gap-[0.05em]">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="block h-[0.115em] w-[0.08em] -skew-x-12"
                  style={{ background: "#c9a14a" }}
                />
              ))}
            </span>
            <span
              className="whitespace-nowrap font-bold italic"
              style={{ fontSize: "0.18em", lineHeight: 1 }}
            >
              by ALGO IQ
            </span>
          </span>
        ) : null}
      </span>
    </span>
  );
}
