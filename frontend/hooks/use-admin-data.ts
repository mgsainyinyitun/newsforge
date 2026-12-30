"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { AdminApiError, adminApi } from "@/lib/admin-api";

interface AdminDataState<T> {
  path: string | null;
  data: T | null;
  error: string | null;
  loading: boolean;
}

export function useAdminData<T>(
  path: string | null,
  pollMs?: number
) {
  const router = useRouter();
  const [state, setState] = useState<AdminDataState<T>>({
    path: null,
    data: null,
    error: null,
    loading: false,
  });
  const requestSeq = useRef(0);

  const reload = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!path) return;
      const seq = ++requestSeq.current;
      if (!options?.silent) {
        setState((previous) =>
          previous.path === path
            ? { ...previous, loading: true }
            : { path, data: null, error: null, loading: true }
        );
      }
      try {
        const result = await adminApi<T>(path);
        if (seq !== requestSeq.current) return;
        setState({ path, data: result, error: null, loading: false });
      } catch (err) {
        if (seq !== requestSeq.current) return;
        if (err instanceof AdminApiError && err.status === 401) {
          setState({ path, data: null, error: "Session expired", loading: false });
          router.replace("/admin/login");
          return;
        }
        setState((previous) => ({
          path,
          data: previous.path === path ? previous.data : null,
          error:
            err instanceof AdminApiError
              ? err.detail
              : err instanceof Error
                ? err.message
                : "Request failed",
          loading: false,
        }));
      }
    },
    [path, router]
  );

  useEffect(() => {
    if (!path) return;
    void reload({ silent: true });
    if (pollMs) {
      const timer = window.setInterval(() => void reload({ silent: true }), pollMs);
      return () => window.clearInterval(timer);
    }
  }, [path, pollMs, reload]);

  const isCurrentPath = state.path === path;
  const data = isCurrentPath ? state.data : null;
  const error = isCurrentPath ? state.error : null;
  const loading = Boolean(path) && (!isCurrentPath || state.loading);

  return {
    data,
    loading,
    error,
    reload: () => void reload(),
    reloadSilent: () => void reload({ silent: true }),
    setData: (value: T | null) =>
      setState((previous) => ({
        path,
        data: value,
        error: previous.path === path ? previous.error : null,
        loading: false,
      })),
  };
}
