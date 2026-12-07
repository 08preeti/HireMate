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

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [status, setStatus] = useState<AdminAuthStatus>("loading");

  // On every page load, try to restore the session from the HttpOnly refresh cookie.
  useEffect(() => {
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
  }, []);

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

export function useAdminAuth(): AdminAuthValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error("useAdminAuth must be used inside <AdminAuthProvider>");
  return ctx;
}
