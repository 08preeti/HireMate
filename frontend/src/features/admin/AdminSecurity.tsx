"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { adminAuthApi, AdminApiError } from "@/services/adminApi";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { useRouter } from "next/navigation";
import { ACTIVITY_LABELS, describeAgent, formatDateTime } from "@/features/admin/adminFormat";
import type { AdminActivityItem, AdminSessionInfo } from "@/types/admin";

const card = "rounded-xl border border-gray-200 bg-white p-6";
const outlineBtn =
  "rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60";

const errorText = (err: unknown) => (err instanceof AdminApiError ? err.message : "Something went wrong. Please try again.");

export default function AdminSecurity() {
  const router = useRouter();
  const { admin, signOut } = useAdminAuth();
  const [sessions, setSessions] = useState<AdminSessionInfo[]>([]);
  const [activity, setActivity] = useState<AdminActivityItem[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [newCodes, setNewCodes] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const [s, a] = await Promise.all([adminAuthApi.sessions(), adminAuthApi.activity()]);
      setSessions(s.sessions);
      setActivity(a.activity);
    } catch (err) {
      setError(errorText(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const revoke = (s: AdminSessionInfo) =>
    act(async () => {
      await adminAuthApi.revokeSession(s.id);
      if (s.current) {
        await signOut();
        router.replace("/admin/login");
        return;
      }
      setNotice("Session signed out.");
      await load();
    });

  const revokeOthers = () =>
    act(async () => {
      const { revoked } = await adminAuthApi.revokeOtherSessions();
      setNotice(revoked ? `Signed out ${revoked} other session${revoked === 1 ? "" : "s"}.` : "No other active sessions.");
      await load();
    });

  const revokeAll = () =>
    act(async () => {
      await adminAuthApi.revokeAllSessions();
      await signOut();
      router.replace("/admin/login");
    });

  const regenerate = (e: FormEvent) => {
    e.preventDefault();
    void act(async () => {
      const res = await adminAuthApi.regenerateRecoveryCodes(code.trim());
      setNewCodes(res.recoveryCodes);
      setCode("");
      await load();
    });
  };

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">{notice}</div>}

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Active sessions</h2>
            <p className="mt-0.5 text-sm text-gray-500">Browsers currently signed in to this admin account.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={revokeOthers} disabled={busy || sessions.length < 2} className={outlineBtn}>
              Sign out other sessions
            </button>
            <button type="button" onClick={revokeAll} disabled={busy} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60">
              Sign out everywhere
            </button>
          </div>
        </div>
        <ul className="mt-5 divide-y divide-gray-100">
          {sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <div className="text-sm font-medium text-gray-900">
                  {describeAgent(s.userAgent)}
                  {s.current && <span className="ml-2 rounded-full bg-brand-light px-2 py-0.5 text-xs font-medium text-brand">This device</span>}
                </div>
                <div className="mt-0.5 text-xs text-gray-500">
                  {s.ip || "Unknown IP"} · signed in {formatDateTime(s.createdAt)} · last active {formatDateTime(s.lastUsedAt)}
                </div>
              </div>
              <button type="button" onClick={() => revoke(s)} disabled={busy} className={outlineBtn}>
                {s.current ? "Sign out" : "Revoke"}
              </button>
            </li>
          ))}
          {sessions.length === 0 && <li className="py-3 text-sm text-gray-500">Loading…</li>}
        </ul>
      </section>

      {admin?.mfaEnabled && (
        <section className={card}>
          <h2 className="text-base font-semibold text-gray-900">Recovery codes</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            Generate a new set of 10 codes. The old codes stop working immediately. Enter a current authenticator code to confirm.
          </p>
          <form onSubmit={regenerate} className="mt-4 flex flex-wrap items-end gap-3">
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              pattern="\d{6}"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="123456"
              aria-label="Authenticator code"
              className="w-36 rounded-lg border border-gray-300 px-3.5 py-2.5 text-center font-mono text-sm tracking-[0.3em] outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
            />
            <button type="submit" disabled={busy} className="rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
              Generate new codes
            </button>
          </form>
          {newCodes.length > 0 && (
            <div className="mt-4">
              <p className="text-sm text-amber-700">Shown only once — save them now.</p>
              <ul className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-gray-200 bg-gray-50 p-4 font-mono text-sm select-all sm:grid-cols-5">
                {newCodes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section className={card}>
        <h2 className="text-base font-semibold text-gray-900">Recent sign-in activity</h2>
        <ul className="mt-4 divide-y divide-gray-100">
          {activity.map((a, i) => (
            <li key={`${a.createdAt}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="font-medium text-gray-900">{ACTIVITY_LABELS[a.event] ?? a.event}</span>
              <span className="text-xs text-gray-500">
                {a.ip || "—"} · {formatDateTime(a.createdAt)}
              </span>
            </li>
          ))}
          {activity.length === 0 && <li className="py-3 text-sm text-gray-500">No activity yet.</li>}
        </ul>
      </section>
    </div>
  );
}
