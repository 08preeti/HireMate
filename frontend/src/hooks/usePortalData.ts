"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function errorMessage(error: unknown, fallback = "Request failed"): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return fallback;
}

/** Small async-data hook: re-runs whenever the supplied dependency list changes. */
export function useAsyncData<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  // The caller controls the dependency list; the loader identity is intentionally ignored.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(async () => {
    const current = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const result = await loader();
      if (current === requestId.current) setData(result);
    } catch (caught) {
      if (current === requestId.current) setError(errorMessage(caught));
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, deps);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, loading, error, reload: load, setData };
}

export function useDebouncedValue<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
