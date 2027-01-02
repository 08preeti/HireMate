"use client";

import { useEffect, useState } from "react";
import { FiStar, FiX, FiZap } from "react-icons/fi";
import { useAuth } from "@/context/AuthContext";
import { toast } from "@/components/ui/Toast";
import {
  createFeaturedJobOrder,
  getFeaturedPackages,
  loadRazorpayCheckout,
  openRazorpayModal,
  reportEmployerPaymentStatus,
  verifyEmployerPayment,
} from "@/services/monetization";
import type { FeaturedJobPlan } from "@/types/monetization";

export default function FeatureJobModal({
  jobId,
  jobTitle,
  open,
  onClose,
  onFeatured,
}: {
  jobId: string;
  jobTitle: string;
  open: boolean;
  onClose: () => void;
  onFeatured?: () => void;
}) {
  const { employer } = useAuth();
  const [plans, setPlans] = useState<FeaturedJobPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [buyingId, setBuyingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    getFeaturedPackages()
      .then((res) => setPlans(res.plans || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const handleBuy = async (plan: FeaturedJobPlan) => {
    setBuyingId(plan._id);
    try {
      const loaded = await loadRazorpayCheckout();
      if (!loaded) {
        toast("Could not load Razorpay checkout.", "error");
        return;
      }
      const order = await createFeaturedJobOrder(jobId, plan._id);
      openRazorpayModal({
        order,
        name: "HireMate",
        description: `${plan.name} for "${jobTitle}"`,
        prefill: {
          name: employer?.companyName || "",
          email: employer?.email || "",
        },
        onSuccess: async (resp) => {
          try {
            await verifyEmployerPayment({
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            });
            toast(`Job featured for ${plan.durationDays} days!`, "success");
            onFeatured?.();
            onClose();
          } catch (err: any) {
            toast(err?.message || "Verification failed", "error");
          } finally {
            setBuyingId(null);
          }
        },
        onFailure: async (reason) => {
          await reportEmployerPaymentStatus({
            razorpayOrderId: order.razorpayOrderId,
            status: "failed",
            reason,
          }).catch(() => {});
          toast(reason || "Payment failed", "error");
          setBuyingId(null);
        },
        onDismiss: async () => {
          await reportEmployerPaymentStatus({
            razorpayOrderId: order.razorpayOrderId,
            status: "cancelled",
          }).catch(() => {});
          setBuyingId(null);
        },
      });
    } catch (err: any) {
      toast(err?.message || "Unable to initiate checkout", "error");
      setBuyingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="m-0 flex items-center gap-2 text-[18px] font-bold text-slate-900">
              <FiStar className="h-5 w-5 text-amber-500" />
              Feature This Job
            </h3>
            <p className="mt-1 text-[13px] text-slate-500">
              Boost <strong>{jobTitle}</strong> to the top of worker job listings.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <FiX className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {loading ? (
            <div className="h-28 animate-pulse rounded-xl bg-slate-100" />
          ) : (
            plans.map((plan) => (
              <div
                key={plan._id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 hover:border-amber-300"
              >
                <div>
                  <div className="font-bold text-slate-900">
                    {plan.name}{" "}
                    {plan.isPopular && (
                      <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">
                        Popular
                      </span>
                    )}
                  </div>
                  <div className="text-[12.5px] text-slate-500">
                    {plan.durationDays} days featured placement · ₹{plan.price}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={buyingId === plan._id}
                  onClick={() => handleBuy(plan)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-amber-600 disabled:opacity-50"
                >
                  <FiZap className="h-3.5 w-3.5" />
                  {buyingId === plan._id ? "Processing..." : `Pay ₹${plan.price}`}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
