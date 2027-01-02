"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FiAlertTriangle, FiAward, FiClock, FiCreditCard, FiZap } from "react-icons/fi";
import { SectionCard } from "@/components/worker/WorkerUi";
import { getWorkerCredits } from "@/services/monetization";
import type { WorkerCreditSummary } from "@/types/monetization";

export default function WorkerCreditsSection() {
  const [summary, setSummary] = useState<WorkerCreditSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"transactions" | "purchases">("transactions");

  useEffect(() => {
    let active = true;
    getWorkerCredits()
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <SectionCard title="Application Credits">
        <div className="animate-pulse space-y-3">
          <div className="h-16 rounded-xl bg-[var(--w-skeleton)]" />
          <div className="h-12 rounded-xl bg-[var(--w-skeleton)]" />
        </div>
      </SectionCard>
    );
  }

  if (!summary) return null;

  return (
    <SectionCard
      title="Application Credits"
      href="/worker-pricing"
      linkLabel="Buy Credits"
    >
      {/* Notifications */}
      {summary.lowCreditAlert === "empty_0" && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-800">
          <span className="flex items-center gap-2 font-medium">
            <FiAlertTriangle className="h-4 w-4 shrink-0" />
            You have 0 credits remaining. Purchase a credit pack to apply for jobs.
          </span>
          <Link
            href="/worker-pricing"
            className="font-semibold text-red-900 underline"
          >
            View Plans
          </Link>
        </div>
      )}
      {summary.lowCreditAlert === "warning_1" && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
          <span className="flex items-center gap-2 font-medium">
            <FiAlertTriangle className="h-4 w-4 shrink-0" />
            Warning: Only 1 application credit remaining!
          </span>
          <Link
            href="/worker-pricing"
            className="font-semibold text-amber-950 underline"
          >
            Top up now
          </Link>
        </div>
      )}
      {summary.lowCreditAlert === "low_3" && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[13px] text-blue-900">
          <span className="flex items-center gap-2 font-medium">
            <FiAward className="h-4 w-4 shrink-0" />
            Low credits: {summary.availableCredits} application credits remaining.
          </span>
          <Link
            href="/worker-pricing"
            className="font-semibold text-blue-950 underline"
          >
            Buy Credits
          </Link>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="hm-worker-glass-subtle rounded-xl p-3">
          <div className="text-[11.5px] text-[var(--w-text-muted)]">Available</div>
          <div className="mt-1 text-[20px] font-bold text-[var(--w-text)]">
            {summary.availableCredits}
          </div>
        </div>
        <div className="hm-worker-glass-subtle rounded-xl p-3">
          <div className="text-[11.5px] text-[var(--w-text-muted)]">Free (Lifetime)</div>
          <div className="mt-1 text-[20px] font-bold text-emerald-600">
            {summary.freeCreditsRemaining}
          </div>
        </div>
        <div className="hm-worker-glass-subtle rounded-xl p-3">
          <div className="text-[11.5px] text-[var(--w-text-muted)]">Purchased</div>
          <div className="mt-1 text-[20px] font-bold text-[var(--w-accent-text)]">
            {summary.purchasedCreditsRemaining}
          </div>
        </div>
        <div className="hm-worker-glass-subtle rounded-xl p-3">
          <div className="text-[11.5px] text-[var(--w-text-muted)]">Consumed</div>
          <div className="mt-1 text-[20px] font-bold text-[var(--w-text)]">
            {summary.totalCreditsConsumed}
          </div>
        </div>
        <div className="hm-worker-glass-subtle rounded-xl p-3 col-span-2 sm:col-span-1">
          <div className="text-[11.5px] text-[var(--w-text-muted)] flex items-center gap-1">
            <FiClock className="h-3 w-3" /> Expiring Soon
          </div>
          <div className="mt-1 text-[20px] font-bold text-amber-600">
            {summary.expiringCredits}
          </div>
        </div>
      </div>

      {/* History Tabs */}
      <div className="mt-4 flex items-center gap-2 border-b border-[var(--w-border)] pb-2">
        <button
          type="button"
          onClick={() => setTab("transactions")}
          className={`rounded-lg px-3 py-1 text-[12.5px] font-semibold transition ${
            tab === "transactions"
              ? "bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]"
              : "text-[var(--w-text-muted)] hover:text-[var(--w-text)]"
          }`}
        >
          Credit History ({summary.transactions.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("purchases")}
          className={`rounded-lg px-3 py-1 text-[12.5px] font-semibold transition ${
            tab === "purchases"
              ? "bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]"
              : "text-[var(--w-text-muted)] hover:text-[var(--w-text)]"
          }`}
        >
          Purchase History ({summary.purchases.length})
        </button>
      </div>

      {tab === "transactions" ? (
        summary.transactions.length === 0 ? (
          <p className="mt-3 text-[13px] text-[var(--w-text-muted)]">
            No credit transactions yet.
          </p>
        ) : (
          <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
            {summary.transactions.slice(0, 15).map((tx) => (
              <div
                key={tx._id}
                className="hm-worker-glass-subtle flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-[12.5px]"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-[var(--w-text)]">
                    {tx.note || tx.type.replace(/_/g, " ")}
                  </div>
                  <div className="text-[11px] text-[var(--w-text-muted)]">
                    {new Date(tx.createdAt).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                    {tx.expiresAt
                      ? ` · Expires ${new Date(tx.expiresAt).toLocaleDateString("en-IN")}`
                      : ""}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <span
                    className={`font-bold ${
                      tx.amount >= 0 ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                  </span>
                  <div className="text-[10.5px] text-[var(--w-text-muted)]">
                    Bal: {tx.balanceAfterTotal}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : summary.purchases.length === 0 ? (
        <p className="mt-3 text-[13px] text-[var(--w-text-muted)]">
          No credit pack purchases yet.
        </p>
      ) : (
        <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
          {summary.purchases.map((p) => (
            <div
              key={p._id}
              className="hm-worker-glass-subtle flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-[12.5px]"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-medium text-[var(--w-text)]">
                  <FiCreditCard className="h-3.5 w-3.5 text-[var(--w-accent-text)]" />
                  {p.planSnapshot?.name || "Credit Pack"} ({p.creditsQuantity || p.planSnapshot?.credits} credits)
                </div>
                <div className="text-[11px] text-[var(--w-text-muted)]">
                  {new Date(p.createdAt).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}{" "}
                  · {p.razorpayOrderId}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-bold text-[var(--w-text)]">₹{p.amount}</div>
                <span
                  className={`inline-block rounded px-1.5 py-0.5 text-[10.5px] font-semibold uppercase ${
                    p.status === "paid"
                      ? "bg-emerald-100 text-emerald-700"
                      : p.status === "refunded"
                        ? "bg-purple-100 text-purple-700"
                        : p.status === "failed"
                          ? "bg-red-100 text-red-700"
                          : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {p.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}
