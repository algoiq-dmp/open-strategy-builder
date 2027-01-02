"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * SSR-safe persisted state backed by localStorage.
 *
 * The first render always uses `defaultValue` (so server and client markup
 * match). The saved value is loaded in an effect, and updates are written back
 * best-effort (quota/private-mode failures are ignored).
 */
export function usePersistentState<T>(
  key: string,
  defaultValue: T,
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = useState<T>(defaultValue);
  const loaded = useRef(false);

  useEffect(() => {
    loaded.current = true;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) {
        setValue(JSON.parse(raw) as T);
      }
    } catch {
      /* unreadable/corrupt storage — keep default */
    }
    // Only load once per key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const setPersistentValue = useCallback<React.Dispatch<React.SetStateAction<T>>>(
    (next) => {
      setValue((current) => {
        const resolved =
          typeof next === "function"
            ? (next as (previous: T) => T)(current)
            : next;
        if (loaded.current) {
          try {
            window.localStorage.setItem(key, JSON.stringify(resolved));
          } catch {
            /* storage full / unavailable */
          }
        }
        return resolved;
      });
    },
    [key],
  );

  return [value, setPersistentValue];
}
