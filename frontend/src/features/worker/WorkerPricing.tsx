"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FiArrowLeft, FiCheck, FiClock, FiZap } from "react-icons/fi";
import { PageContainer, SectionCard } from "@/components/worker/WorkerUi";
import { useAuth } from "@/context/AuthContext";
import { toast } from "@/components/ui/Toast";
import {
  createWorkerCreditOrder,
  getWorkerCredits,
  getWorkerPlans,
  loadRazorpayCheckout,
  openRazorpayModal,
  reportWorkerPaymentStatus,
  verifyWorkerCreditPayment,
} from "@/services/monetization";
import type { WorkerCreditPlan, WorkerCreditSummary } from "@/types/monetization";

export default function WorkerPricing() {
  const { worker } = useAuth();
  const [plans, setPlans] = useState<WorkerCreditPlan[]>([]);
  const [credits, setCredits] = useState<WorkerCreditSummary | null>(null);
  const [rzConfigured, setRzConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [buyingPlanId, setBuyingPlanId] = useState<string | null>(null);

  const refresh = async () => {
    const [plansRes, creditsRes] = await Promise.all([
      getWorkerPlans(),
      getWorkerCredits().catch(() => null),
    ]);
    setPlans(plansRes.plans || []);
    setRzConfigured(plansRes.razorpayConfigured);
    if (creditsRes) setCredits(creditsRes);
  };

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, []);

  const handleBuy = async (plan: WorkerCreditPlan) => {
    if (plan.isDefaultFree || plan.price <= 0) return;
    setBuyingPlanId(plan._id);
    try {
      const loaded = await loadRazorpayCheckout();
      if (!loaded) {
        toast("Could not load Razorpay checkout. Please try again.", "error");
        return;
      }
      const order = await createWorkerCreditOrder(plan._id);
      openRazorpayModal({
        order,
        name: "HireMate",
        description: `${plan.name} — ${plan.credits} Application Credits`,
        prefill: {
          name: worker?.name || "",
          email: (worker as any)?.email || "",
          contact: worker?.phone || "",
        },
        onSuccess: async (resp) => {
          try {
            const verified = await verifyWorkerCreditPayment({
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            });
            setCredits(verified.credits);
            toast(`${plan.credits} application credits added to your account!`, "success");
          } catch (err: any) {
            toast(err?.message || "Payment verification failed", "error");
          } finally {
            setBuyingPlanId(null);
          }
        },
        onFailure: async (reason) => {
          await reportWorkerPaymentStatus({
            razorpayOrderId: order.razorpayOrderId,
            status: "failed",
            reason,
          }).catch(() => {});
          toast(reason || "Payment failed", "error");
          setBuyingPlanId(null);
        },
        onDismiss: async () => {
          await reportWorkerPaymentStatus({
            razorpayOrderId: order.razorpayOrderId,
            status: "cancelled",
            reason: "Checkout closed by user",
          }).catch(() => {});
          setBuyingPlanId(null);
        },
      });
    } catch (err: any) {
      toast(err?.message || "Unable to initiate purchase", "error");
      setBuyingPlanId(null);
    }
  };

  return (
    <PageContainer>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/worker-dashboard"
            className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--w-accent-text)] no-underline hover:underline"
          >
            <FiArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
          </Link>
          <h1 className="m-0 text-[22px] font-bold text-[var(--w-text)]">
            Worker Application Credit Packs
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--w-text-muted)]">
            Browsing jobs is always free. Each new job application uses 1 credit.
          </p>
        </div>

        {credits && (
          <div className="hm-worker-glass rounded-xl px-4 py-2.5 text-right">
            <div className="text-[11.5px] text-[var(--w-text-muted)]">
              Current Credit Balance
            </div>
            <div className="text-[20px] font-bold text-[var(--w-text)]">
              {credits.availableCredits} Credits
            </div>
            <div className="text-[11px] text-[var(--w-text-muted)]">
              {credits.freeCreditsRemaining} free · {credits.purchasedCreditsRemaining} purchased
            </div>
          </div>
        )}
      </div>

      {!rzConfigured && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
          Online payments are not yet configured on this server (missing Razorpay credentials).
        </div>
      )}

      {loading ? (
        <SectionCard title="Loading plans...">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-52 animate-pulse rounded-xl bg-[var(--w-skeleton)]" />
            ))}
          </div>
        </SectionCard>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {plans.map((plan) => {
            const isFree = plan.isDefaultFree || plan.price <= 0;
            const purchasable = !isFree && plan.isActive && !plan.isArchived;
            return (
              <div
                key={plan._id}
                className={`hm-worker-glass relative flex flex-col justify-between rounded-2xl p-5 transition ${
                  plan.isPopular
                    ? "ring-2 ring-[var(--w-accent)]"
                    : "border border-[var(--w-border)]"
                }`}
              >
                {plan.isPopular && (
                  <span className="absolute -top-2.5 right-4 rounded-full bg-[var(--w-accent)] px-2.5 py-0.5 text-[11px] font-bold text-white">
                    Most Popular
                  </span>
                )}
                <div>
                  <div className="text-[16px] font-bold text-[var(--w-text)]">
                    {plan.name}
                  </div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-[28px] font-extrabold text-[var(--w-text)]">
                      ₹{plan.price}
                    </span>
                    {!isFree && (
                      <span className="text-[12px] text-[var(--w-text-muted)]">
                        one-time
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-[13px] text-[var(--w-text-muted)]">
                    {plan.description}
                  </p>
                  <ul className="mt-4 space-y-2 text-[13px] text-[var(--w-text)]">
                    <li className="flex items-center gap-2">
                      <FiCheck className="h-4 w-4 text-emerald-600" />
                      <strong>{plan.credits}</strong> application credits
                    </li>
                    <li className="flex items-center gap-2">
                      <FiClock className="h-4 w-4 text-[var(--w-accent-text)]" />
                      {plan.validityDays ? `${plan.validityDays} days validity` : "Lifetime validity"}
                    </li>
                  </ul>
                </div>

                <div className="mt-5">
                  {isFree ? (
                    <div className="rounded-xl bg-[var(--w-surface-hover)] py-2.5 text-center text-[12.5px] font-semibold text-[var(--w-text-muted)]">
                      Included with your account
                    </div>
                  ) : purchasable ? (
                    <button
                      type="button"
                      disabled={buyingPlanId === plan._id}
                      onClick={() => handleBuy(plan)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--w-accent)] px-4 py-2.5 text-[13.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                    >
                      <FiZap className="h-4 w-4" />
                      {buyingPlanId === plan._id ? "Processing..." : `Buy ${plan.name}`}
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
    </PageContainer>
  );
}
