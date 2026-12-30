"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { AdminApiError, adminApi } from "@/lib/admin-api";
import type {
  AdminLoginResponse,
  AdminMeResponse,
  AdminPermissions,
  AdminUser,
} from "@/types/admin";

const EMPTY_PERMISSIONS: AdminPermissions = {
  can_review: false,
  can_control_agents: false,
  can_manage_settings: false,
};

function permissionsFor(user: AdminUser | null): AdminPermissions {
  if (!user) return EMPTY_PERMISSIONS;
  return {
    can_review: user.role === "admin" || user.role === "editor",
    can_control_agents: user.role === "admin",
    can_manage_settings: user.role === "admin",
  };
}

interface AdminAuthContextValue {
  user: AdminUser | null;
  csrfToken: string | null;
  permissions: AdminPermissions;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<AdminUser | null>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (): Promise<AdminUser | null> => {
    try {
      const data = await adminApi<AdminMeResponse>("/auth/me");
      setUser(data.user);
      setCsrfToken(data.csrf_token);
      return data.user;
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 401) {
        setUser(null);
        setCsrfToken(null);
        return null;
      }
      throw error;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await adminApi<AdminMeResponse>("/auth/me");
        if (!active) return;
        setUser(data.user);
        setCsrfToken(data.csrf_token);
      } catch (error) {
        if (!(error instanceof AdminApiError && error.status === 401)) {
          console.error("Admin session check failed", error);
        }
        if (active) {
          setUser(null);
          setCsrfToken(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const data = await adminApi<AdminLoginResponse>("/auth/login", {
      method: "POST",
      body: { email, password },
    });
    setUser(data.user);
    setCsrfToken(data.csrf_token);
  }, []);

  const logout = useCallback(async () => {
    try {
      await adminApi("/auth/logout", {
        method: "POST",
        csrfToken: csrfToken ?? undefined,
      });
    } catch {
      // Ignore logout errors; local state is cleared regardless.
    }
    setUser(null);
    setCsrfToken(null);
  }, [csrfToken]);

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      user,
      csrfToken,
      permissions: permissionsFor(user),
      loading,
      login,
      logout,
      refresh,
    }),
    [user, csrfToken, loading, login, logout, refresh]
  );

  return (
    <AdminAuthContext.Provider value={value}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const context = useContext(AdminAuthContext);
  if (!context) {
    throw new Error("useAdminAuth must be used within AdminAuthProvider");
  }
  return context;
}
