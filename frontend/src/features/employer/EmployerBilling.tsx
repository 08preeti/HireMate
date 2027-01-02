"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  FiArrowLeft,
  FiArrowUpRight,
  FiCreditCard,
  FiRefreshCw,
  FiStar,
} from "react-icons/fi";
import EmployerShell from "@/components/layout/EmployerShell";
import { getEmployerSubscription } from "@/services/monetization";
import type { EmployerSubscriptionSummary } from "@/types/monetization";

export default function EmployerBilling() {
  const [data, setData] = useState<EmployerSubscriptionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getEmployerSubscription();
      setData(res);
    } catch (err: any) {
      setError(err?.message || "Failed to load billing & payment history");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const sub = data?.subscription;
  const subPayments = (data?.paymentHistory || []).filter(
    (p) => p.purpose === "employer_subscription",
  );
  const featuredPayments = (data?.paymentHistory || []).filter(
    (p) => p.purpose === "featured_job",
  );

  return (
    <EmployerShell>
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/employer-dashboard"
              className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-brand no-underline hover:underline"
            >
              <FiArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
            </Link>
            <h1 className="m-0 text-[22px] font-bold text-slate-900">
              Subscription &amp; Payment History
            </h1>
            <p className="mt-1 text-[13.5px] text-slate-500">
              View your active plan, subscription renewals, and featured job boost transactions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <FiRefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <Link
              href="/employer-pricing"
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-[13px] font-semibold text-white no-underline hover:opacity-90"
            >
              View Plans <FiArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-28 rounded-2xl bg-slate-200" />
            <div className="h-52 rounded-2xl bg-slate-200" />
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-[13.5px] text-red-800">
            <p className="m-0 font-semibold">{error}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Try Again
            </button>
          </div>
        ) : (
          <>
            {sub && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-[12px] font-semibold uppercase tracking-wide text-slate-500">
                    Current Plan
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-[20px] font-bold text-slate-900">
                      {sub.planName}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        sub.status === "active"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {sub.status}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] text-slate-600">
                    ₹{sub.monthlyPrice}/month · {sub.activeJobCount} / {sub.activeJobLimit} active jobs used ·{" "}
                    {sub.applicationLimitPerJob
                      ? `Up to ${sub.applicationLimitPerJob} applications/job`
                      : "Unlimited applications/job"}
                  </p>
                </div>
                <div className="text-right text-[13px] text-slate-600">
                  <div>
                    Started:{" "}
                    <strong>
                      {sub.startDate
                        ? new Date(sub.startDate).toLocaleDateString("en-IN")
                        : "—"}
                    </strong>
                  </div>
                  <div>
                    Expires:{" "}
                    <strong>
                      {sub.expiryDate
                        ? `${new Date(sub.expiryDate).toLocaleDateString("en-IN")} (${sub.daysRemaining}d left)`
                        : "No expiry (Free Plan)"}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {/* Subscription Payments */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="m-0 flex items-center gap-2 text-[16px] font-bold text-slate-900">
                  <FiCreditCard className="h-4 w-4 text-brand" />
                  Subscription Payments
                </h2>
                <span className="text-[12px] text-slate-500">
                  {subPayments.length} transaction{subPayments.length === 1 ? "" : "s"}
                </span>
              </div>

              {subPayments.length === 0 ? (
                <p className="m-0 text-[13px] text-slate-500">
                  No subscription payments yet. You are currently on the Free Plan.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-slate-200 text-[11.5px] uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Plan</th>
                        <th className="py-2 pr-3">Amount</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Transaction / Order ID</th>
                        <th className="py-2 pr-3">Purchase Date</th>
                        <th className="py-2">Validity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {subPayments.map((p) => (
                        <tr key={p._id}>
                          <td className="py-2.5 pr-3 font-semibold text-slate-900">
                            {p.planSnapshot?.name || "Subscription"}
                          </td>
                          <td className="py-2.5 pr-3 font-bold text-slate-900">
                            ₹{p.amount}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                                p.status === "paid"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : p.status === "failed"
                                    ? "bg-red-100 text-red-700"
                                    : p.status === "refunded"
                                      ? "bg-purple-100 text-purple-700"
                                      : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[11.5px] text-slate-600">
                            <div>{p.razorpayPaymentId || "—"}</div>
                            <div className="text-[10.5px] text-slate-400">
                              Order: {p.razorpayOrderId}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 text-slate-600">
                            {new Date(p.createdAt).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </td>
                          <td className="py-2.5 text-slate-600">
                            {p.planSnapshot?.durationDays
                              ? `${p.planSnapshot.durationDays} days`
                              : "30 days"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Featured Job Purchases */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="m-0 flex items-center gap-2 text-[16px] font-bold text-slate-900">
                  <FiStar className="h-4 w-4 text-amber-500" />
                  Featured Job Purchases
                </h2>
                <Link
                  href="/employer-jobs"
                  className="text-[12.5px] font-semibold text-brand no-underline hover:underline"
                >
                  Boost a Job →
                </Link>
              </div>

              {(data?.featuredPurchases || []).length === 0 &&
              featuredPayments.length === 0 ? (
                <p className="m-0 text-[13px] text-slate-500">
                  No featured job boosts purchased yet. Boost any active job from My Jobs.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead className="border-b border-slate-200 text-[11.5px] uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Job</th>
                        <th className="py-2 pr-3">Package</th>
                        <th className="py-2 pr-3">Amount</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Featured Window</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data?.featuredPurchases || []).map((fp) => (
                        <tr key={fp._id}>
                          <td className="py-2.5 pr-3 font-semibold text-slate-900">
                            {fp.job?.jobTitle?.en || "Job"}
                          </td>
                          <td className="py-2.5 pr-3">
                            {fp.planSnapshot?.name} ({fp.planSnapshot?.durationDays}d)
                          </td>
                          <td className="py-2.5 pr-3 font-bold text-slate-900">
                            ₹{fp.planSnapshot?.price}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                                fp.status === "active"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {fp.status}
                            </span>
                          </td>
                          <td className="py-2.5 text-slate-600">
                            {new Date(fp.startsAt).toLocaleDateString("en-IN")} →{" "}
                            {new Date(fp.expiresAt).toLocaleDateString("en-IN")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </EmployerShell>
  );
}
