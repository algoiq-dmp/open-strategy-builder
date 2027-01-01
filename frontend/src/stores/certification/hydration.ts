"use client";

import { useEffect, useState } from "react";

/**
 * Sprint 6: safe hydration for localStorage-persisted Zustand stores on
 * publicly rendered pages. Stores use `skipHydration: true` so server and
 * first client render agree; this hook rehydrates after mount (once) and
 * returns whether hydration has completed.
 */
export function usePersistedStoreHydration(store: any): boolean {
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    const persist = store?.persist;
    if (!persist) {
      setHydrated(true);
      return;
    }
    if (persist.hasHydrated?.()) {
      setHydrated(true);
      return;
    }
    const finish = () => {
      if (active) setHydrated(true);
    };
    const unsubscribe = persist.onFinishHydration?.(finish);
    try {
      const result = persist.rehydrate?.();
      if (result && typeof result.then === "function") {
        result.then(finish, finish);
      } else {
        finish();
      }
    } catch {
      finish();
    }
    return () => {
      active = false;
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [store]);

  return hydrated;
}
