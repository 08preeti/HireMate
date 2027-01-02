"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  FiAlertCircle,
  FiArrowLeft,
  FiCheck,
  FiCreditCard,
  FiShield,
  FiX,
  FiZap,
} from "react-icons/fi";
import EmployerShell from "@/components/layout/EmployerShell";
import { useAuth } from "@/context/AuthContext";
import { useEmployerData } from "@/context/EmployerDataContext";
import { toast } from "@/components/ui/Toast";
import {
  createEmployerSubOrder,
  getEmployerPlans,
  getEmployerSubscription,
  loadRazorpayCheckout,
  openRazorpayModal,
  reportEmployerPaymentStatus,
  verifyEmployerPayment,
} from "@/services/monetization";
import type {
  EmployerSubscriptionPlan,
  EmployerSubscriptionSummary,
} from "@/types/monetization";

const BEST_SUITED_FOR: Record<string, string> = {
  free: "Best for trying out HireMate with a single active job.",
  starter: "Best for small shops & contractors hiring regularly.",
  business: "Best for growing teams needing priority listings & analytics.",
  enterprise: "Best for high-volume agencies & multi-manager hiring.",
};

export default function EmployerPricing() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectReason = searchParams.get("reason");
  const { employer } = useAuth();
  const { refreshSubscription } = useEmployerData();
  const [plans, setPlans] = useState<EmployerSubscriptionPlan[]>([]);
  const [summary, setSummary] = useState<EmployerSubscriptionSummary | null>(null);
  const [rzConfigured, setRzConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [confirmPlan, setConfirmPlan] = useState<EmployerSubscriptionPlan | null>(null);
  const [buyingPlanId, setBuyingPlanId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [pRes, sRes] = await Promise.all([
        getEmployerPlans(),
        getEmployerSubscription().catch(() => null),
      ]);
      setPlans(pRes.plans || []);
      setRzConfigured(pRes.razorpayConfigured);
      if (sRes) setSummary(sRes);
    } catch (err: any) {
      setError(err?.message || "Failed to load employer plans");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const currentSlug = summary?.subscription?.planSlug;
  const currentDaysLeft = summary?.subscription?.daysRemaining ?? null;

  const startCheckout = async (plan: EmployerSubscriptionPlan) => {
    if (!employer) {
      toast("Please sign in as an employer to purchase a plan.", "error");
      router.push("/employer-login");
      return;
    }
    if (plan.isDefaultFree || plan.monthlyPrice <= 0) return;

    setBuyingPlanId(plan._id);
    try {
      const loaded = await loadRazorpayCheckout();
      if (!loaded) {
        toast("Could not load Razorpay checkout. Check your network and retry.", "error");
        setBuyingPlanId(null);
        return;
      }

      const order = await createEmployerSubOrder(plan._id);
      setConfirmPlan(null);

      openRazorpayModal({
        order,
        name: "HireMate",
        description: `${plan.name} — Monthly Subscription (${plan.durationDays || 30} days)`,
        prefill: {
          name: employer.companyName || "",
          email: employer.email || "",
        },
        onSuccess: async (resp) => {
          try {
            const verified = await verifyEmployerPayment({
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            });
            setSummary(verified);
            await refreshSubscription({ force: true });
            toast(`${plan.name} verified and activated!`, "success");
            router.push("/employer-dashboard?upgraded=1");
          } catch (err: any) {
            toast(
              err?.message ||
                "Payment received, but verification failed. Please check Payment History or contact support.",
              "error",
            );
          } finally {
            setBuyingPlanId(null);
          }
        },
        onFailure: async (reason) => {
          await reportEmployerPaymentStatus({
            razorpayOrderId: order.razorpayOrderId,
            status: "failed",
            reason,
          }).catch(() => {});
          toast(reason || "Payment failed. No subscription was activated.", "error");
          setBuyingPlanId(null);
        },
        onDismiss: async () => {
          await reportEmployerPaymentStatus({
            razorpayOrderId: order.razorpayOrderId,
            status: "cancelled",
            reason: "Checkout closed by user",
          }).catch(() => {});
          toast("Checkout cancelled. Your current plan remains unchanged.", "info");
          setBuyingPlanId(null);
        },
      });
    } catch (err: any) {
      toast(err?.message || "Unable to create payment order. Please try again.", "error");
      setBuyingPlanId(null);
    }
  };

  return (
    <EmployerShell>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/employer-dashboard"
              className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-brand no-underline hover:underline"
            >
              <FiArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
            </Link>
            <h1 className="m-0 text-[24px] font-bold text-slate-900">
              Employer Plans &amp; Billing
            </h1>
            <p className="mt-1 text-[14px] text-slate-500">
              Simple monthly plans with clear active job-post limits. No silent auto-renewals.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/employer-billing"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-semibold text-slate-700 no-underline shadow-sm hover:bg-slate-50"
            >
              <FiCreditCard className="h-4 w-4" />
              Payment History
            </Link>
            {summary && (
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-right shadow-sm">
                <div className="text-[11px] text-slate-500">Current Plan</div>
                <div className="text-[15px] font-bold text-slate-900">
                  {summary.subscription.planName}
                </div>
                <div className="text-[11px] text-slate-500">
                  {summary.subscription.activeJobCount} / {summary.subscription.activeJobLimit} active jobs
                </div>
              </div>
            )}
          </div>
        </div>

        {redirectReason === "limit_reached" && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-950"
          >
            <FiAlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <strong>
                You&apos;ve reached your active job posting limit on your current plan. Upgrade your subscription to post more jobs.
              </strong>
              {summary && (
                <div className="mt-0.5 text-[12.5px] text-amber-800">
                  Current usage: {summary.subscription.activeJobCount} /{" "}
                  {summary.subscription.activeJobLimit} active jobs on{" "}
                  {summary.subscription.planName}.
                </div>
              )}
            </div>
          </div>
        )}

        {redirectReason === "expired" && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-[13.5px] text-rose-900"
          >
            <FiAlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            <div>
              <strong>
                Your subscription has expired. Renew or upgrade your subscription below to unlock higher active job limits.
              </strong>
            </div>
          </div>
        )}

        {!rzConfigured && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
            <FiAlertCircle className="h-4 w-4 shrink-0" />
            Online payments are not yet configured on this server (missing Razorpay credentials).
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-[13.5px] text-red-800">
            <p className="m-0 font-semibold">{error}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-2 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-80 animate-pulse rounded-2xl bg-slate-200" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
              {plans.map((plan) => {
                const isFree = plan.isDefaultFree || plan.monthlyPrice <= 0;
                const isCurrent = currentSlug === plan.slug;
                const canRenew =
                  isCurrent && !isFree && (currentDaysLeft === null || currentDaysLeft <= 7);
                const purchasable =
                  !isFree &&
                  plan.isActive &&
                  !plan.isArchived &&
                  (!isCurrent || canRenew);

                return (
                  <div
                    key={plan._id}
                    className={`relative flex flex-col justify-between rounded-2xl bg-white p-5 shadow-sm transition ${
                      plan.isPopular
                        ? "border-2 border-brand ring-1 ring-brand/20"
                        : isCurrent
                          ? "border-2 border-emerald-500"
                          : "border border-slate-200"
                    }`}
                  >
                    {plan.isPopular && (
                      <span className="absolute -top-3 right-4 rounded-full bg-brand px-3 py-0.5 text-[11px] font-bold text-white">
                        Recommended
                      </span>
                    )}
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="m-0 text-[17px] font-bold text-slate-900">
                          {plan.name}
                        </h2>
                        {isCurrent && (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-700">
                            Current Plan
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-baseline gap-1">
                        <span className="text-[28px] font-extrabold text-slate-900">
                          ₹{plan.monthlyPrice}
                        </span>
                        <span className="text-[12.5px] text-slate-500">
                          {isFree ? "/month (Free)" : "/month"}
                        </span>
                      </div>
                      <p className="mt-2 text-[12.5px] font-medium text-brand">
                        {BEST_SUITED_FOR[plan.slug] || plan.description}
                      </p>
                      <p className="mt-1 text-[12.5px] text-slate-500">
                        {plan.description}
                      </p>

                      <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-[13px] text-slate-700">
                        <div className="flex items-center gap-2 font-semibold text-slate-900">
                          <FiCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                          {plan.activeJobLimit} active job post
                          {plan.activeJobLimit === 1 ? "" : "s"}
                        </div>
                        <div className="flex items-center gap-2">
                          <FiCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                          {plan.applicationLimitPerJob !== null
                            ? `Up to ${plan.applicationLimitPerJob} applications/job`
                            : "Advanced applicant capacity"}
                        </div>
                        {(plan.features || []).map((f, idx) => (
                          <div key={idx} className="flex items-start gap-2">
                            <FiCheck className="mt-0.5 h-4 w-4 text-emerald-600 shrink-0" />
                            <span>{f}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-6">
                      {isFree ? (
                        <div className="rounded-xl bg-slate-100 py-2.5 text-center text-[12.5px] font-semibold text-slate-600">
                          {isCurrent ? "Active Free Plan" : "Default Free Tier"}
                        </div>
                      ) : isCurrent && !canRenew ? (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 py-2.5 text-center text-[12.5px] font-semibold text-emerald-700">
                          Currently Active ({currentDaysLeft}d left)
                        </div>
                      ) : purchasable ? (
                        <button
                          type="button"
                          disabled={buyingPlanId === plan._id}
                          onClick={() => setConfirmPlan(plan)}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-[13.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                        >
                          <FiZap className="h-4 w-4" />
                          {buyingPlanId === plan._id
                            ? "Processing..."
                            : isCurrent
                              ? `Renew ${plan.name}`
                              : `Upgrade to ${plan.name}`}
                        </button>
                      ) : (
                        <div className="rounded-xl bg-slate-100 py-2.5 text-center text-[12.5px] font-medium text-slate-500">
                          Currently Unavailable
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="m-0 mb-3 text-[16px] font-bold text-slate-900">
                Compare Plans Side-by-Side
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-slate-200 text-[11.5px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Feature</th>
                      {plans.map((p) => (
                        <th key={p._id} className="py-2 px-3">
                          {p.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    <tr>
                      <td className="py-2.5 pr-4 font-semibold text-slate-900">Monthly Price</td>
                      {plans.map((p) => (
                        <td key={p._id} className="py-2.5 px-3 font-bold text-slate-900">
                          ₹{p.monthlyPrice}/mo
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-semibold text-slate-900">Active Job Posts</td>
                      {plans.map((p) => (
                        <td key={p._id} className="py-2.5 px-3">
                          {p.activeJobLimit}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-semibold text-slate-900">
                        Applications per Job
                      </td>
                      {plans.map((p) => (
                        <td key={p._id} className="py-2.5 px-3">
                          {p.applicationLimitPerJob ?? "Unlimited / Custom"}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-semibold text-slate-900">Validity</td>
                      {plans.map((p) => (
                        <td key={p._id} className="py-2.5 px-3">
                          {p.isDefaultFree ? "Ongoing" : `${p.durationDays || 30} days`}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2.5 pr-4 font-semibold text-slate-900">Key Highlights</td>
                      {plans.map((p) => (
                        <td key={p._id} className="py-2.5 px-3 text-[12px] text-slate-600">
                          {(p.features || []).slice(0, 3).join(" · ")}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>

      {confirmPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="m-0 text-[18px] font-bold text-slate-900">
                  Confirm Plan Purchase
                </h3>
                <p className="mt-1 text-[13px] text-slate-500">
                  Review your subscription details before proceeding to Razorpay Checkout.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmPlan(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <FiX className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-[13px]">
              <div className="flex justify-between">
                <span className="text-slate-600">Selected Plan</span>
                <strong className="text-slate-900">{confirmPlan.name}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Amount Payable</span>
                <strong className="text-[16px] text-slate-900">
                  ₹{confirmPlan.monthlyPrice}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Billing &amp; Validity</span>
                <span className="font-medium text-slate-900">
                  {confirmPlan.durationDays || 30} days (one-time monthly)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Active Job Allowance</span>
                <span className="font-medium text-slate-900">
                  {confirmPlan.activeJobLimit} active jobs
                </span>
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-[12px] text-sky-900 flex items-start gap-2">
              <FiShield className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                <strong>Validity &amp; Renewal Policy:</strong> Your plan activates immediately upon server-side Razorpay verification for {confirmPlan.durationDays || 30} days. There are no automatic silent charges — you can manually renew or upgrade anytime.
              </span>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmPlan(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-[13px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={buyingPlanId === confirmPlan._id}
                onClick={() => void startCheckout(confirmPlan)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                <FiZap className="h-4 w-4" />
                {buyingPlanId === confirmPlan._id
                  ? "Opening Checkout..."
                  : `Proceed to Pay ₹${confirmPlan.monthlyPrice}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </EmployerShell>
  );
}
