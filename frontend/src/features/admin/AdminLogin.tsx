"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { adminAuthApi, AdminApiError } from "@/services/adminApi";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { AdminSpinner } from "@/components/admin/RequireAdmin";
import type { AdminMfaSetupBegin, AdminUser } from "@/types/admin";

type Step = "credentials" | "mfa" | "setup" | "codes";

const inputCls =
  "w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20";
const primaryBtn =
  "w-full rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60";
const linkBtn = "text-sm font-medium text-brand hover:underline";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-gray-700">{label}</span>
      {children}
    </label>
  );
}

const errorText = (err: unknown): string =>
  err instanceof AdminApiError ? err.message : "Could not reach the server. Please try again.";

export default function AdminLogin() {
  const router = useRouter();
  const { status, setSession } = useAdminAuth();

  const [step, setStep] = useState<Step>("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [setup, setSetup] = useState<AdminMfaSetupBegin | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [pendingAdmin, setPendingAdmin] = useState<AdminUser | null>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Already signed in (restored from the refresh cookie) → straight to the dashboard.
  useEffect(() => {
    if (status === "authenticated" && step !== "codes") router.replace("/admin/dashboard");
  }, [status, step, router]);

  if (status === "loading" || (status === "authenticated" && step !== "codes")) return <AdminSpinner />;

  const finish = (admin: AdminUser) => {
    setSession(admin);
    router.replace("/admin/dashboard");
  };

  const restart = () => {
    setStep("credentials");
    setChallenge("");
    setCode("");
    setRecovery("");
    setUseRecovery(false);
    setSetup(null);
    setPassword("");
    setError("");
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(errorText(err));
      // An expired challenge (5 min) cannot be recovered — start over.
      if (err instanceof AdminApiError && err.status === 401 && step !== "credentials" && /expired/i.test(err.message)) {
        setTimeout(restart, 1500);
      }
    } finally {
      setBusy(false);
    }
  };

  const onCredentials = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await adminAuthApi.login(email.trim(), password);
      if (res.stage === "authenticated") return finish(res.admin);
      setChallenge(res.challengeToken);
      setPassword("");
      if (res.stage === "mfa_required") return setStep("mfa");
      setSetup(await adminAuthApi.beginMfaSetup(res.challengeToken));
      setStep("setup");
    });
  };

  const onMfa = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await adminAuthApi.verifyMfa(
        challenge,
        useRecovery ? { recoveryCode: recovery.trim() } : { code: code.trim() },
      );
      finish(res.admin);
    });
  };

  const onConfirmSetup = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const res = await adminAuthApi.confirmMfaSetup(challenge, code.trim());
      setCodes(res.recoveryCodes ?? []);
      setPendingAdmin(res.admin);
      setCode("");
      setStep("codes");
    });
  };

  const copyCodes = async () => {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
    } catch {
      setError("Could not copy. Select the codes and copy them manually.");
    }
  };

  const downloadCodes = () => {
    const blob = new Blob([`HireMate Admin recovery codes\nEach code works once.\n\n${codes.join("\n")}\n`], {
      type: "text/plain",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hiremate-admin-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const heading: Record<Step, { title: string; sub: string }> = {
    credentials: { title: "Admin sign in", sub: "Authorised HireMate administrators only." },
    mfa: { title: "Two-step verification", sub: useRecovery ? "Enter one of your recovery codes." : "Enter the 6-digit code from your authenticator app." },
    setup: { title: "Set up two-step verification", sub: "Required for the Super Admin account." },
    codes: { title: "Save your recovery codes", sub: "Use them if you lose access to your authenticator app." },
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-10 font-app">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-lg font-bold text-white">H</span>
          <span className="text-lg font-semibold text-gray-900">HireMate Admin</span>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-xl font-semibold text-gray-900">{heading[step].title}</h1>
          <p className="mt-1 text-sm text-gray-500">{heading[step].sub}</p>

          {error && (
            <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}





          

          {step === "credentials" && (
            <form onSubmit={onCredentials} className="mt-6 space-y-4">
              <Field label="Email">
                <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Password">
                <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
              </Field>
              <button type="submit" disabled={busy} className={primaryBtn}>
                {busy ? "Signing in…" : "Continue"}
              </button>
              <div className="text-center">
                <a href="/admin/recover" className={linkBtn}>
                  Super Admin: lost your password?
                </a>
              </div>
            </form>
          )}

          {step === "mfa" && (
            <form onSubmit={onMfa} className="mt-6 space-y-4">
              {useRecovery ? (
                <Field label="Recovery code">
                  <input
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                    required
                    value={recovery}
                    onChange={(e) => setRecovery(e.target.value)}
                    placeholder="XXXXX-XXXXX"
                    className={`${inputCls} font-mono uppercase tracking-wider`}
                  />
                </Field>
              ) : (
                <Field label="Authenticator code">
                  <input
                    autoFocus
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    className={`${inputCls} text-center font-mono text-lg tracking-[0.4em]`}
                  />
                </Field>
              )}
              <button type="submit" disabled={busy} className={primaryBtn}>
                {busy ? "Verifying…" : "Verify and sign in"}
              </button>
              <div className="flex items-center justify-between">
                <button type="button" className={linkBtn} onClick={() => { setUseRecovery(!useRecovery); setError(""); }}>
                  {useRecovery ? "Use authenticator code" : "Use a recovery code"}
                </button>
                <button type="button" className="text-sm text-gray-500 hover:underline" onClick={restart}>
                  Back
                </button>
              </div>
            </form>
          )}

          {step === "setup" && setup && (
            <form onSubmit={onConfirmSetup} className="mt-6 space-y-5">
              <ol className="list-decimal space-y-3 pl-5 text-sm text-gray-600">
                <li>
                  Open an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…) and add an account using
                  “Enter a setup key”.
                </li>
                <li>
                  Type in this key:
                  <div className="mt-2 break-all rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 font-mono text-sm tracking-wider text-gray-900 select-all">
                    {setup.secret}
                  </div>
                  <a href={setup.otpauthUri} className={`${linkBtn} mt-1.5 inline-block`}>
                    On your phone? Open in your authenticator app
                  </a>
                </li>
                <li>Enter the 6-digit code it shows below.</li>
              </ol>
              <Field label="Authenticator code">
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="123456"
                  className={`${inputCls} text-center font-mono text-lg tracking-[0.4em]`}
                />
              </Field>
              <button type="submit" disabled={busy} className={primaryBtn}>
                {busy ? "Verifying…" : "Turn on two-step verification"}
              </button>
              <button type="button" className="block w-full text-center text-sm text-gray-500 hover:underline" onClick={restart}>
                Cancel
              </button>
            </form>
          )}

          {step === "codes" && (
            <div className="mt-6 space-y-5">
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800">
                These are shown <strong>only once</strong>. Each code works a single time. Store them somewhere safe and offline.
              </div>
              <ul className="grid grid-cols-2 gap-2 rounded-lg border border-gray-200 bg-gray-50 p-4 font-mono text-sm text-gray-900 select-all">
                {codes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <div className="flex gap-2">
                <button type="button" onClick={copyCodes} className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                  {copied ? "Copied" : "Copy"}
                </button>
                <button type="button" onClick={downloadCodes} className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                  Download
                </button>
              </div>
              <label className="flex items-start gap-2.5 text-sm text-gray-700">
                <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand" />
                I have saved my recovery codes.
              </label>
              <button type="button" disabled={!saved || !pendingAdmin} onClick={() => pendingAdmin && finish(pendingAdmin)} className={primaryBtn}>
                Continue to dashboard
              </button>
            </div>
          )}
        </div>

        <p className="mt-5 text-center text-xs text-gray-400">Protected area · sign-ins are logged</p>
      </div>
    </main>
  );
}
