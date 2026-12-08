"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { ROLE_HOME, ROLE_SELECT } from "@/config/routes";
import {
  APPEAL_MAX_CHARS,
  APPEAL_MIN_CHARS,
  getMyAppeal,
  submitAppeal,
  type AppealState,
} from "@/services/appeals";

const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString() : "");

/** Shown to a suspended Worker / Employer: what happened, the appeal form, and the latest decision. */
export default function AccountSuspended() {
  const router = useRouter();
  const { status, role, token, logout } = useAuth();
  const [state, setState] = useState<AppealState | null>(null);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    try {
      setLoadError("");
      setState(await getMyAppeal());
    } catch (caught) {
      setLoadError(caught instanceof Error ? caught.message : "Could not load your account status");
    }
  }, []);

  useEffect(() => {
    if (status === "unauthenticated") router.replace(ROLE_SELECT);
  }, [status, router]);

  useEffect(() => {
    if (token) void load();
  }, [token, load]);

  // Not suspended (any more): send the user to their normal home.
  useEffect(() => {
    if (state && !state.suspended && role) router.replace(ROLE_HOME[role]);
  }, [state, role, router]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    setSending(true);
    try {
      await submitAppeal(message.trim());
      setMessage("");
      await load();
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : "Could not send your appeal");
    } finally {
      setSending(false);
    }
  };

  const signOut = () => {
    logout();
    router.replace(ROLE_SELECT);
  };

  const appeal = state?.appeal;
  const length = message.trim().length;

  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center px-4 py-10">
      <div className="w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-xl font-semibold text-slate-900">Your account is suspended</h1>
        <p className="mt-2 text-sm text-slate-600">
          You can’t use HireMate while your account is suspended. If you think this is a mistake, tell us what happened and our team will
          review it.
          {state?.suspendedAt ? ` Suspended on ${fmt(state.suspendedAt)}.` : ""}
        </p>

        {loadError && (
          <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {loadError}{" "}
            <button type="button" className="font-semibold underline" onClick={() => void load()}>
              Try again
            </button>
          </div>
        )}

        {!state && !loadError && <p className="mt-6 text-sm text-slate-500">Loading…</p>}

        {appeal && (
          <section className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Your appeal {appeal.reference}</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  appeal.decision === "approved"
                    ? "bg-emerald-100 text-emerald-800"
                    : appeal.decision === "denied"
                      ? "bg-rose-100 text-rose-800"
                      : "bg-amber-100 text-amber-800"
                }`}
              >
                {appeal.decision === "approved" ? "Approved" : appeal.decision === "denied" ? "Not approved" : "Under review"}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">Sent {fmt(appeal.submittedAt)}</p>
            <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{appeal.message}</p>
            {appeal.decision && (
              <div className="mt-3 border-t border-slate-200 pt-3 text-sm text-slate-700">
                <span className="font-medium">Decision{appeal.decidedAt ? ` (${fmt(appeal.decidedAt)})` : ""}:</span>{" "}
                {appeal.decisionNote || (appeal.decision === "approved" ? "Your account is active again." : "Your account stays suspended.")}
              </div>
            )}
          </section>
        )}

        {state?.suspended && state.canAppeal && (
          <form onSubmit={onSubmit} className="mt-6 space-y-3">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700">
                {appeal ? "Send a new appeal" : "Why should your account be restored?"}
              </span>
              <textarea
                required
                rows={6}
                maxLength={APPEAL_MAX_CHARS}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Explain what happened and anything we should know…"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
              <span className="mt-1 flex justify-between text-xs text-slate-500">
                <span>At least {APPEAL_MIN_CHARS} characters.</span>
                <span>
                  {length}/{APPEAL_MAX_CHARS}
                </span>
              </span>
            </label>
            {formError && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {formError}
              </div>
            )}
            <button
              type="submit"
              disabled={sending || length < APPEAL_MIN_CHARS}
              className="w-full rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sending ? "Sending…" : "Send appeal"}
            </button>
          </form>
        )}

        {state?.suspended && state.reason === "pending" && (
          <p className="mt-6 text-sm text-slate-600">Your appeal is being reviewed. Check back here for the decision.</p>
        )}
        {state?.suspended && state.reason === "cooldown" && (
          <p className="mt-6 text-sm text-slate-600">
            Your last appeal was not approved. You can send another one after {fmt(state.retryAt)}.
          </p>
        )}

        <div className="mt-6 flex justify-between border-t border-slate-100 pt-4 text-sm">
          <button type="button" onClick={() => void load()} className="font-medium text-brand hover:underline">
            Refresh status
          </button>
          <button type="button" onClick={signOut} className="text-slate-500 hover:underline">
            Sign out
          </button>
        </div>
      </div>
    </main>
  );
}
