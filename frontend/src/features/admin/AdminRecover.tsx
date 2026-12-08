"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { adminAuthApi } from "@/services/adminApi";

const inputCls =
  "w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm text-gray-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";
const primaryBtn =
  "w-full rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-gray-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
    </label>
  );
}

/**
 * Super Admin password recovery. It needs a single-use token that only someone with access to the
 * server can create (`npm run admin:recover`), plus an authenticator / recovery code when MFA is on.
 * It never signs anyone in: after success every session is revoked and the admin signs in normally.
 */
export default function AdminRecover() {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await adminAuthApi.recover({
        email: email.trim(),
        token: token.trim(),
        newPassword: password,
        ...(useRecovery
          ? recoveryCode.trim() ? { recoveryCode: recoveryCode.trim() } : {}
          : code.trim() ? { code: code.trim() } : {}),
      });
      setPassword("");
      setConfirm("");
      setToken("");
      setDone(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Recovery failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-10 font-app">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-lg font-bold text-white">H</span>
          <span className="text-lg font-semibold text-gray-900">HireMate Admin</span>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          {done ? (
            <>
              <h1 className="text-xl font-semibold text-gray-900">Password reset</h1>
              <p className="mt-2 text-sm text-gray-600">
                Your password was changed and every signed-in session was ended. Sign in with the new password and your authenticator as usual.
              </p>
              <Link href="/admin/login" className={`${primaryBtn} mt-6 block text-center`}>
                Go to sign in
              </Link>
            </>
          ) : (
            <>
              <h1 className="text-xl font-semibold text-gray-900">Super Admin recovery</h1>
              <p className="mt-1 text-sm text-gray-500">
                Ask the person who runs the server to run <span className="font-mono text-gray-700">npm run admin:recover</span>. It prints a
                one-time token that is valid for 15 minutes.
              </p>

              {error && (
                <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={submit} className="mt-6 space-y-4">
                <Field label="Super Admin email">
                  <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
                </Field>
                <Field label="Recovery token">
                  <input
                    required
                    autoComplete="off"
                    spellCheck={false}
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    className={`${inputCls} font-mono`}
                  />
                </Field>
                <Field label="New password" hint="12+ characters with upper-case, lower-case, a number and a symbol.">
                  <input type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
                </Field>
                <Field label="Confirm new password">
                  <input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputCls} />
                </Field>

                {useRecovery ? (
                  <Field label="MFA recovery code" hint="Needed when two-step verification is on. Each code works once.">
                    <input
                      autoComplete="off"
                      spellCheck={false}
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value)}
                      placeholder="XXXXX-XXXXX"
                      className={`${inputCls} font-mono uppercase tracking-wider`}
                    />
                  </Field>
                ) : (
                  <Field label="Authenticator code" hint="Needed when two-step verification is on.">
                    <input
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                      placeholder="123456"
                      className={`${inputCls} text-center font-mono text-lg tracking-[0.4em]`}
                    />
                  </Field>
                )}
                <button
                  type="button"
                  className="text-sm font-medium text-brand hover:underline"
                  onClick={() => {
                    setUseRecovery(!useRecovery);
                    setError("");
                  }}
                >
                  {useRecovery ? "Use an authenticator code instead" : "Use a recovery code instead"}
                </button>

                <button type="submit" disabled={busy} className={primaryBtn}>
                  {busy ? "Resetting…" : "Reset password"}
                </button>
                <div className="text-center">
                  <Link href="/admin/login" className="text-sm text-gray-500 hover:underline">
                    Back to sign in
                  </Link>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
