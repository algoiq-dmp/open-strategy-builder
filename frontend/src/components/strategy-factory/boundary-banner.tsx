import React from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";

/**
 * Shared public-surface boundary callout. Keeps the Strategy Factory vs
 * Kuber Alpha ownership boundary and Gate 4 status visible near CTAs.
 */
export function BoundaryBanner({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      data-testid="marketing-boundary-banner"
      className={`rounded-xl border border-amber-200 bg-amber-50 ${compact ? "px-4 py-2.5" : "p-4"} ${className}`}
      role="note"
      aria-label="Platform boundary"
    >
      <div className="flex flex-wrap items-start gap-2.5">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
        <div className={`flex-1 ${compact ? "text-xs leading-5" : "text-sm leading-6"} text-amber-900`}>
          <span className="font-semibold">Strategy Factory prepares and validates strategies; Kuber Alpha owns activation, runtime execution, orders and monitoring.</span>{" "}
          <span className="text-amber-800">
            Gate 4 is not signed — live trading is not authorised. Importing or approving in Strategy Factory never places an order.
          </span>
          {!compact ? (
            <span className="mt-1 flex flex-wrap gap-3 text-xs font-medium">
              <Link href="/strategy-factory/execution" className="text-blue-700 hover:underline">Handover to Kuber Alpha</Link>
              <Link href="/strategy-factory/certification" className="text-blue-700 hover:underline">Certification status</Link>
              <Link href="/strategy-factory/faq" className="text-blue-700 hover:underline">Boundary FAQ</Link>
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
