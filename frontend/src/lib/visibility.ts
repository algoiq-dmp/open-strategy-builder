"use client";

import { useEffect, useRef } from "react";

type VisibilityDoc = Pick<Document, "visibilityState">;
type OnlineNavigator = Pick<Navigator, "onLine">;

/** True when the document is visible (or when rendered outside a browser). */
export function isDocumentVisible(doc?: VisibilityDoc | null): boolean {
  const target = doc === undefined ? (typeof document !== "undefined" ? document : null) : doc;
  if (!target) return true;
  return target.visibilityState !== "hidden";
}

/** True unless the browser explicitly reports being offline. */
export function isBrowserOnline(nav?: OnlineNavigator | null): boolean {
  const target = nav === undefined ? (typeof navigator !== "undefined" ? navigator : null) : nav;
  if (!target) return true;
  return target.onLine !== false;
}

/**
 * Background polling/streaming is only allowed while the page is visible and
 * the browser is online. Hidden tabs and offline browsers must not poll.
 */
export function shouldRunBackgroundWork(
  doc?: VisibilityDoc | null,
  nav?: OnlineNavigator | null,
): boolean {
  return isDocumentVisible(doc) && isBrowserOnline(nav);
}

/**
 * Subscribe to visibility/online/offline changes. Returns an unsubscribe
 * function. Safe in non-browser environments.
 */
export function subscribeActivityChange(listener: () => void): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {};
  document.addEventListener("visibilitychange", listener);
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    document.removeEventListener("visibilitychange", listener);
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

/**
 * Visibility-aware interval: skips ticks while the tab is hidden or offline,
 * fires immediately when the page becomes visible/online again, and clears
 * the interval on unmount/disable.
 */
export function useVisibilityAwareInterval(
  callback: () => void,
  intervalMs: number,
  options: { enabled?: boolean } = {},
): void {
  const enabled = options.enabled !== false;
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const run = () => {
      if (!shouldRunBackgroundWork()) return;
      callbackRef.current();
    };
    const timer = window.setInterval(run, intervalMs);
    const unsubscribe = subscribeActivityChange(() => {
      if (shouldRunBackgroundWork()) {
        callbackRef.current();
      }
    });
    return () => {
      window.clearInterval(timer);
      unsubscribe();
    };
  }, [enabled, intervalMs]);
}
