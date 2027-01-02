"use client";

import { useState } from "react";
import Link from "next/link";
import {
  FiAlertTriangle,
  FiArrowUpRight,
  FiCalendar,
  FiCheck,
  FiCreditCard,
  FiRefreshCw,
  FiStar,
} from "react-icons/fi";
import { useEmployerData } from "@/context/EmployerDataContext";

export default function EmployerSubscriptionSection() {
  const {
    subscriptionSummary: data,
    subscriptionLoading: loading,
  } = useEmployerData();
  const [historyTab, setHistoryTab] = useState<"subscriptions" | "payments" | "featured">(
    "subscriptions",
  );

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
      </div>
    );
  }

  if (!data) return null;

  const { subscription: sub, notifications, subscriptionHistory, paymentHistory, featuredPurchases } =
    data;
  const showRenew =
    !sub.isDefaultFree &&
    (sub.status === "expired" ||
      (sub.daysRemaining !== null && sub.daysRemaining <= 7));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="m-0 text-[17px] font-bold text-slate-900">
              Subscription &amp; Plan Usage
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                sub.status === "active"
                  ? "bg-emerald-100 text-emerald-700"
                  : sub.status === "suspended"
                    ? "bg-red-100 text-red-700"
                    : "bg-amber-100 text-amber-800"
              }`}
            >
              {sub.status}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-slate-500">
            Current Plan: <strong className="text-slate-900">{sub.planName}</strong> (₹
            {sub.monthlyPrice}/month)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/employer-pricing"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[12.5px] font-semibold text-slate-700 no-underline hover:bg-slate-100"
          >
            View All Plans
          </Link>
          <Link
            href="/employer-pricing"
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-[12.5px] font-semibold text-white no-underline hover:opacity-90"
          >
            <FiArrowUpRight className="h-3.5 w-3.5" />
            Upgrade Plan
          </Link>
          {showRenew && (
            <Link
              href={`/employer-pricing?renew=${encodeURIComponent(sub.planSlug)}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-[12.5px] font-semibold text-white no-underline hover:bg-amber-600"
            >
              <FiRefreshCw className="h-3.5 w-3.5" />
              Renew Subscription
            </Link>
          )}
          <Link
            href="/employer-billing"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12.5px] font-semibold text-slate-700 no-underline hover:bg-slate-50"
          >
            <FiCreditCard className="h-3.5 w-3.5" />
            Payment History
          </Link>
        </div>
      </div>

      {/* Free Plan Upgrade Banner */}
      {sub.isDefaultFree && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-[13px] text-sky-950">
          <div>
            <strong>You are on the Free Plan.</strong> Post up to 1 active job and receive up to 10 applications per job. Upgrade to Starter (₹199/mo), Business (₹499/mo), or Enterprise (₹999/mo) to unlock more active jobs and hiring tools.
          </div>
          <Link
            href="/employer-pricing"
            className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-[12px] font-semibold text-white no-underline hover:opacity-90"
          >
            Explore Paid Plans
          </Link>
        </div>
      )}

      {/* Notifications */}
      {notifications.length > 0 && (
        <div className="mt-3 space-y-2">
          {notifications.map((n, i) => (
            <div
              key={i}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-[13px] ${
                n.severity === "error"
                  ? "border-red-200 bg-red-50 text-red-800"
                  : n.severity === "warning"
                    ? "border-amber-200 bg-amber-50 text-amber-900"
                    : "border-blue-200 bg-blue-50 text-blue-900"
              }`}
            >
              <span className="flex items-center gap-2 font-medium">
                <FiAlertTriangle className="h-4 w-4 shrink-0" />
                {n.message}
              </span>
              <Link href="/employer-pricing" className="font-semibold underline">
                View Plans / Upgrade
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* Usage Metrics */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
          <div className="text-[11.5px] text-slate-500">Active Jobs Used</div>
          <div className="mt-1 text-[19px] font-bold text-slate-900">
            {sub.activeJobCount} / {sub.activeJobLimit}
          </div>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
          <div className="text-[11.5px] text-slate-500">Remaining Capacity</div>
          <div className="mt-1 text-[19px] font-bold text-emerald-600">
            {sub.remainingJobAllowance}
          </div>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
          <div className="text-[11.5px] text-slate-500">Max Apps / Job</div>
          <div className="mt-1 text-[19px] font-bold text-slate-900">
            {sub.applicationLimitPerJob ?? "Unlimited"}
          </div>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
          <div className="text-[11.5px] text-slate-500 flex items-center gap-1">
            <FiCalendar className="h-3 w-3" /> Start Date
          </div>
          <div className="mt-1 text-[13.5px] font-semibold text-slate-900">
            {sub.startDate
              ? new Date(sub.startDate).toLocaleDateString("en-IN")
              : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 col-span-2 sm:col-span-1">
          <div className="text-[11.5px] text-slate-500 flex items-center gap-1">
            <FiCalendar className="h-3 w-3" /> Expiry Date
          </div>
          <div className="mt-1 text-[13.5px] font-semibold text-slate-900">
            {sub.expiryDate
              ? `${new Date(sub.expiryDate).toLocaleDateString("en-IN")} (${sub.daysRemaining}d left)`
              : "No expiry (Free)"}
          </div>
        </div>
      </div>

      {/* Available Plan Benefits */}
      {sub.features && sub.features.length > 0 && (
        <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
          <div className="text-[12px] font-bold uppercase tracking-wide text-slate-600 mb-2">
            Included Plan Benefits
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3 text-[12.5px] text-slate-700">
            {sub.features.map((feat, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <FiCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>{feat}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* History Tabs */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setHistoryTab("subscriptions")}
            className={`rounded-lg px-3 py-1.5 text-[12.5px] font-semibold ${
              historyTab === "subscriptions"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Subscription History ({subscriptionHistory.length})
          </button>
          <button
            type="button"
            onClick={() => setHistoryTab("payments")}
            className={`rounded-lg px-3 py-1.5 text-[12.5px] font-semibold ${
              historyTab === "payments"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            Payment History ({paymentHistory.length})
          </button>
          <button
            type="button"
            onClick={() => setHistoryTab("featured")}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold ${
              historyTab === "featured"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <FiStar className="h-3.5 w-3.5" />
            Featured Jobs ({featuredPurchases.length})
          </button>
        </div>
        <Link
          href="/employer-billing"
          className="text-[12px] font-semibold text-brand no-underline hover:underline"
        >
          Full Billing Page →
        </Link>
      </div>

      <div className="mt-3 max-h-52 overflow-y-auto space-y-2 pr-1">
        {historyTab === "subscriptions" &&
          (subscriptionHistory.length === 0 ? (
            <p className="text-[13px] text-slate-500">No subscription history.</p>
          ) : (
            subscriptionHistory.map((item: any) => (
              <div
                key={item._id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[12.5px]"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {item.planSnapshot?.name} — ₹{item.planSnapshot?.monthlyPrice}/mo
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {new Date(item.startDate).toLocaleDateString("en-IN")}
                    {item.expiryDate
                      ? ` → ${new Date(item.expiryDate).toLocaleDateString("en-IN")}`
                      : " (Ongoing)"}
                  </div>
                </div>
                <span className="rounded bg-slate-200 px-2 py-0.5 text-[10.5px] font-semibold uppercase text-slate-700">
                  {item.status}
                </span>
              </div>
            ))
          ))}

        {historyTab === "payments" &&
          (paymentHistory.length === 0 ? (
            <p className="text-[13px] text-slate-500">No payments recorded yet.</p>
          ) : (
            paymentHistory.map((p) => (
              <div
                key={p._id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[12.5px]"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {p.planSnapshot?.name} ({p.purpose.replace(/_/g, " ")})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {new Date(p.createdAt).toLocaleDateString("en-IN")} · {p.razorpayOrderId}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-slate-900">₹{p.amount}</div>
                  <span className="text-[10.5px] font-semibold uppercase text-slate-600">
                    {p.status}
                  </span>
                </div>
              </div>
            ))
          ))}

        {historyTab === "featured" &&
          (featuredPurchases.length === 0 ? (
            <p className="text-[13px] text-slate-500">
              No featured job boosts purchased yet. Boost any active job from My Jobs.
            </p>
          ) : (
            featuredPurchases.map((fp) => (
              <div
                key={fp._id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[12.5px]"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {fp.job?.jobTitle?.en || "Job"} — {fp.planSnapshot?.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {new Date(fp.startsAt).toLocaleDateString("en-IN")} →{" "}
                    {new Date(fp.expiresAt).toLocaleDateString("en-IN")}
                  </div>
                </div>
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10.5px] font-semibold uppercase text-amber-800">
                  {fp.status}
                </span>
              </div>
            ))
          ))}
      </div>
    </section>
  );
}
