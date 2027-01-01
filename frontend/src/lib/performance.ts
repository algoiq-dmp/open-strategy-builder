export function measure<T>(label: string, fn: () => T): T {
  const start = performance.now();
  try {
    return fn();
  } finally {
    const elapsed = performance.now() - start;
    if (elapsed > 100) {
      console.warn(`[PERF] ${label}: ${elapsed.toFixed(1)}ms`);
    }
  }
}

export async function measureAsync<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    return await fn();
  } finally {
    const elapsed = performance.now() - start;
    if (elapsed > 100) {
      console.warn(`[PERF] ${label}: ${elapsed.toFixed(1)}ms`);
    }
  }
}

class PerfMonitor {
  private marks = new Map<string, { start: number; count: number; total: number; max: number }>();

  start(label: string): () => void {
    const start = performance.now();
    return () => {
      const elapsed = performance.now() - start;
      const existing = this.marks.get(label) || { start: 0, count: 0, total: 0, max: 0 };
      existing.count++;
      existing.total += elapsed;
      existing.max = Math.max(existing.max, elapsed);
      this.marks.set(label, existing);
    };
  }

  report(): Record<string, { avg: string; max: string; count: number }> {
    const result: Record<string, { avg: string; max: string; count: number }> = {};
    for (const label of Array.from(this.marks.keys())) {
      const data = this.marks.get(label)!;
      result[label] = {
        avg: (data.total / data.count).toFixed(1) + "ms",
        max: data.max.toFixed(1) + "ms",
        count: data.count,
      };
    }
    return result;
  }

  clear(): void {
    this.marks.clear();
  }
}

export const perfMonitor = new PerfMonitor();

export function debounce<T extends (...args: unknown[]) => void>(fn: T, delay: number): T & { cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const debounced = (...args: unknown[]) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
  debounced.cancel = () => {
    if (timer) clearTimeout(timer);
  };
  return debounced as T & { cancel: () => void };
}

export function throttle<T extends (...args: unknown[]) => void>(fn: T, limit: number): T {
  let inThrottle = false;
  return ((...args: unknown[]) => {
    if (!inThrottle) {
      fn(...args);
      inThrottle = true;
      setTimeout(() => { inThrottle = false; }, limit);
    }
  }) as T;
}
