"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  clearSession,
  onSessionChange,
  readSession,
  updateSessionEmployer,
  updateSessionWorker,
  writeSession,
} from "@/lib/session";
import { subscribeSuspension } from "@/lib/suspension";
import { setUnauthorizedHandler } from "@/services/api";
import { fetchVerifiedSession } from "@/services/auth";
import type {
  AuthStatus,
  Employer,
  Session,
  User,
  UserRole,
  Worker,
} from "@/types";

interface AuthContextValue {
  status: AuthStatus;
  loading: boolean;
  authenticated: boolean;
  role: UserRole | null;
  user: User | null;
  token: string | null;

  worker: Worker | null;
  employer: Employer | null;

  login: (session: Session) => void;
  logout: () => void;

  refresh: () => void;
  setWorker: (worker: Worker) => void;
  setEmployer: (employer: Employer) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  const verifyStored = useCallback((stored: Session) => {
    fetchVerifiedSession(stored.token)
      .then((verified) => {
        const current = readSession();
        if (!current || current.token !== stored.token) return;
        const cUser = current.user as {
          _id: string;
          verified?: boolean;
          verificationStatus?: string;
          status?: string;
          rejectionReason?: string;
          verificationNotes?: string;
          verificationSubmittedAt?: string | null;
          name?: string;
          companyName?: string;
          photo?: string;
        };
        const vUser = verified.user as typeof cUser;
        if (
          current.role === verified.role &&
          cUser._id === vUser._id &&
          cUser.verified === vUser.verified &&
          cUser.verificationStatus === vUser.verificationStatus &&
          cUser.status === vUser.status &&
          cUser.rejectionReason === vUser.rejectionReason &&
          cUser.verificationNotes === vUser.verificationNotes &&
          cUser.verificationSubmittedAt === vUser.verificationSubmittedAt &&
          cUser.name === vUser.name &&
          cUser.companyName === vUser.companyName &&
          cUser.photo === vUser.photo
        ) {
          return;
        }
        writeSession(verified);
        setSession(verified);
      })
      .catch(() => {});
  }, []);

  const refresh = useCallback(() => {
    const stored = readSession();
    setSession(stored);
    setLoading(false);
    if (stored) verifyStored(stored);
  }, [verifyStored]);

  useEffect(() => {
    refresh();
    return onSessionChange(refresh);
  }, [refresh]);

  const login = useCallback((next: Session) => {
    writeSession(next);
    setSession(next);
    setLoading(false);
  }, []);

  const logout = useCallback(() => {
    clearSession();
    setSession(null);
  }, []);

  const setWorker = useCallback((worker: Worker) => {
    setSession(updateSessionWorker(worker));
  }, []);

  const setEmployer = useCallback((employer: Employer) => {
    setSession(updateSessionEmployer(employer));
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // A 403 ACCOUNT_SUSPENDED on a signed-in request ends the session; the dialog explains why.
  useEffect(
    () =>
      subscribeSuspension((_notice, forceLogout) => {
        if (forceLogout) logout();
      }),
    [logout],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status: loading
        ? "loading"
        : session
          ? "authenticated"
          : "unauthenticated",
      loading,
      authenticated: !!session,
      role: session?.role ?? null,
      user: session?.user ?? null,
      token: session?.token ?? null,
      worker: session?.role === "worker" ? session.user : null,
      employer: session?.role === "employer" ? session.user : null,
      login,
      logout,
      refresh,
      setWorker,
      setEmployer,
    }),
    [session, loading, login, logout, refresh, setWorker, setEmployer],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}