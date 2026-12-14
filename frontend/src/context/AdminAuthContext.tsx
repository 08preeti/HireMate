"use client";

// Admin authentication state. Completely separate from AuthContext (Worker / Employer):
// different cookies, different API, different storage (none — nothing is kept in localStorage).
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { adminAuthApi, setAdminSessionLostHandler } from "@/services/adminApi";
import type { AdminUser } from "@/types/admin";

export type AdminAuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AdminAuthValue {
  admin: AdminUser | null;
  status: AdminAuthStatus;
  /** Called by the login flow once the server has created the session. */
  setSession: (admin: AdminUser) => void;
  signOut: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthValue | null>(null);

interface AdminAuthProviderProps {
  children: ReactNode;
  /**
   * The provider lives at the app root so the shared JARVIS can read the admin identity, but the
   * session is only restored while an /admin route is open: Worker / Employer pages never call the
   * Admin API.
   */
  enabled?: boolean;
}

export function AdminAuthProvider({ children, enabled = true }: AdminAuthProviderProps) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [status, setStatus] = useState<AdminAuthStatus>("loading");

  // Once an admin route is open, try to restore the session from the HttpOnly refresh cookie.
  useEffect(() => {
    if (!enabled || status !== "loading") return;
    let alive = true;
    adminAuthApi
      .restore()
      .then((payload) => {
        if (!alive) return;
        setAdmin(payload.admin);
        setStatus("authenticated");
      })
      .catch(() => {
        if (!alive) return;
        setAdmin(null);
        setStatus("unauthenticated");
      });
    return () => {
      alive = false;
    };
  }, [enabled, status]);

  useEffect(() => {
    setAdminSessionLostHandler(() => {
      setAdmin(null);
      setStatus("unauthenticated");
    });
    return () => setAdminSessionLostHandler(null);
  }, []);

  const setSession = useCallback((next: AdminUser) => {
    setAdmin(next);
    setStatus("authenticated");
  }, []);

  const signOut = useCallback(async () => {
    try {
      await adminAuthApi.logout();
    } catch {
      /* the server revokes on a best-effort basis; the UI signs out regardless */
    }
    setAdmin(null);
    setStatus("unauthenticated");
  }, []);

  const value = useMemo(() => ({ admin, status, setSession, signOut }), [admin, status, setSession, signOut]);
  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

/** Like useAdminAuth, but returns null instead of throwing when no provider is mounted. */
export function useOptionalAdminAuth(): AdminAuthValue | null {
  return useContext(AdminAuthContext);
}

export function useAdminAuth(): AdminAuthValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error("useAdminAuth must be used inside <AdminAuthProvider>");
  return ctx;
}
