"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FiArrowLeft, FiCheck, FiZap } from "react-icons/fi";
import EmployerShell from "@/components/layout/EmployerShell";
import { useAuth } from "@/context/AuthContext";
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

export default function EmployerPricing() {
  const { employer } = useAuth();
  const [plans, setPlans] = useState<EmployerSubscriptionPlan[]>([]);
  const [summary, setSummary] = useState<EmployerSubscriptionSummary | null>(null);
  const [rzConfigured, setRzConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [buyingPlanId, setBuyingPlanId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([getEmployerPlans(), getEmployerSubscription().catch(() => null)])
      .then(([pRes, sRes]) => {
        setPlans(pRes.plans || []);
        setRzConfigured(pRes.razorpayConfigured);
        if (sRes) setSummary(sRes);
      })
      .finally(() => setLoading(false));
  }, []);

  const currentSlug = summary?.subscription?.planSlug;

  const handleSubscribe = async (plan: EmployerSubscriptionPlan) => {
    if (plan.isDefaultFree || plan.monthlyPrice <= 0) return;
    setBuyingPlanId(plan._id);
    try {
      const loaded = await loadRazorpayCheckout();
      if (!loaded) {
        toast("Could not load Razorpay checkout.", "error");
        return;
      }
      const order = await createEmployerSubOrder(plan._id);
      openRazorpayModal({
        order,
        name: "HireMate",
        description: `${plan.name} (Monthly Subscription)`,
        prefill: {
          name: employer?.companyName || "",
          email: employer?.email || "",
        },
        onSuccess: async (resp) => {
          try {
            const verified = await verifyEmployerPayment({
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            });
            setSummary(verified);
            toast(`${plan.name} activated!`, "success");
          } catch (err: any) {
            toast(err?.message || "Payment verification failed", "error");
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
          toast(reason || "Payment failed", "error");
          setBuyingPlanId(null);
        },
        onDismiss: async () => {
          await reportEmployerPaymentStatus({
            razorpayOrderId: order.razorpayOrderId,
            status: "cancelled",
            reason: "Checkout closed by user",
          }).catch(() => {});
          setBuyingPlanId(null);
        },
      });
    } catch (err: any) {
      toast(err?.message || "Unable to start checkout", "error");
      setBuyingPlanId(null);
    }
  };

  return (
    <EmployerShell>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/employer-dashboard"
              className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-brand no-underline hover:underline"
            >
              <FiArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
            </Link>
            <h1 className="m-0 text-[24px] font-bold text-slate-900">
              Employer Subscription Plans
            </h1>
            <p className="mt-1 text-[14px] text-slate-500">
              Monthly plans with clear active job-post limits. No silent auto-renewals.
            </p>
          </div>
          {summary && (
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-right shadow-sm">
              <div className="text-[11.5px] text-slate-500">Current Plan</div>
              <div className="text-[16px] font-bold text-slate-900">
                {summary.subscription.planName}
              </div>
              <div className="text-[11.5px] text-slate-500">
                {summary.subscription.activeJobCount} / {summary.subscription.activeJobLimit} active jobs
              </div>
            </div>
          )}
        </div>

        {!rzConfigured && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
            Online payments are not configured on this server (missing Razorpay credentials).
          </div>
        )}

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-72 animate-pulse rounded-2xl bg-slate-100" />
            ))}
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan) => {
              const isFree = plan.isDefaultFree || plan.monthlyPrice <= 0;
              const isCurrent = currentSlug === plan.slug;
              const purchasable = !isFree && plan.isActive && !plan.isArchived;

              return (
                <div
                  key={plan._id}
                  className={`relative flex flex-col justify-between rounded-2xl bg-white p-5 shadow-sm ${
                    plan.isPopular
                      ? "border-2 border-brand ring-1 ring-brand/20"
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
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">
                          Current
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-baseline gap-1">
                      <span className="text-[28px] font-extrabold text-slate-900">
                        ₹{plan.monthlyPrice}
                      </span>
                      <span className="text-[12.5px] text-slate-500">
                        {isFree ? "forever" : "/month"}
                      </span>
                    </div>
                    <p className="mt-2 text-[13px] text-slate-500">
                      {plan.description}
                    </p>

                    <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-[13px] text-slate-700">
                      <div className="flex items-center gap-2 font-semibold text-slate-900">
                        <FiCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                        {plan.activeJobLimit} active job post{plan.activeJobLimit === 1 ? "" : "s"}
                      </div>
                      {plan.applicationLimitPerJob !== null && (
                        <div className="flex items-center gap-2">
                          <FiCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                          Up to {plan.applicationLimitPerJob} applications/job
                        </div>
                      )}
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
                        {isCurrent ? "Your Current Plan" : "Default Free Tier"}
                      </div>
                    ) : purchasable ? (
                      <button
                        type="button"
                        disabled={buyingPlanId === plan._id}
                        onClick={() => handleSubscribe(plan)}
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
        )}
      </div>
    </EmployerShell>
  );
}
