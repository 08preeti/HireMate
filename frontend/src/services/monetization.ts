import api from "./api";
import type {
  EmployerSubscriptionPlan,
  EmployerSubscriptionSummary,
  FeaturedJobPlan,
  FeaturedJobPurchase,
  RazorpayOrderResponse,
  WorkerCreditPlan,
  WorkerCreditSummary,
} from "@/types/monetization";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, any>) => {
      open: () => void;
      on: (event: string, cb: (res: any) => void) => void;
    };
  }
}

let razorpayScriptPromise: Promise<boolean> | null = null;

export function loadRazorpayCheckout(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
  return razorpayScriptPromise;
}

export function openRazorpayModal({
  order,
  name,
  description,
  prefill,
  onSuccess,
  onFailure,
  onDismiss,
}: {
  order: RazorpayOrderResponse;
  name: string;
  description: string;
  prefill?: { name?: string; email?: string; contact?: string };
  onSuccess: (res: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) => Promise<void> | void;
  onFailure: (reason: string) => void;
  onDismiss?: () => void;
}) {
  if (!window.Razorpay) {
    onFailure("Razorpay checkout failed to load. Please check your connection.");
    return;
  }
  const rz = new window.Razorpay({
    key: order.keyId,
    amount: order.amountPaise,
    currency: order.currency || "INR",
    name: name || "HireMate",
    description,
    order_id: order.razorpayOrderId,
    prefill,
    theme: { color: "#1d4ed8" },
    handler: (response: any) => {
      void onSuccess(response);
    },
    modal: {
      ondismiss: () => {
        onDismiss?.();
      },
    },
  });
  rz.on("payment.failed", (resp: any) => {
    onFailure(resp?.error?.description || "Payment failed");
  });
  rz.open();
}

// ── Worker Monetization ──────────────────────────────────────────────────────

export const getWorkerPlans = () =>
  api.get<{ success: boolean; plans: WorkerCreditPlan[]; razorpayConfigured: boolean }>(
    "/api/monetization/worker/plans",
  );

export const getWorkerCredits = () =>
  api.get<{ success: boolean } & WorkerCreditSummary>(
    "/api/monetization/worker/credits",
    true,
  );

export const createWorkerCreditOrder = (planId: string) =>
  api.post<RazorpayOrderResponse>(
    "/api/monetization/worker/orders",
    { planId },
    true,
  );

export const verifyWorkerCreditPayment = (payload: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}) =>
  api.post<{ success: boolean; credits: WorkerCreditSummary }>(
    "/api/monetization/worker/verify",
    payload,
    true,
  );

export const reportWorkerPaymentStatus = (payload: {
  razorpayOrderId: string;
  status: "failed" | "cancelled";
  reason?: string;
}) =>
  api.post("/api/monetization/worker/payment-status", payload, true);

// ── Employer Monetization ────────────────────────────────────────────────────

export const getEmployerPlans = () =>
  api.get<{
    success: boolean;
    plans: EmployerSubscriptionPlan[];
    razorpayConfigured: boolean;
  }>("/api/monetization/employer/plans");

export const getEmployerSubscription = () =>
  api.get<{ success: boolean } & EmployerSubscriptionSummary>(
    "/api/monetization/employer/subscription",
    true,
  );

export const createEmployerSubOrder = (planId: string) =>
  api.post<RazorpayOrderResponse>(
    "/api/monetization/employer/orders",
    { planId },
    true,
  );

export const verifyEmployerPayment = (payload: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}) =>
  api.post<{ success: boolean } & EmployerSubscriptionSummary>(
    "/api/monetization/employer/verify",
    payload,
    true,
  );

export const reportEmployerPaymentStatus = (payload: {
  razorpayOrderId: string;
  status: "failed" | "cancelled";
  reason?: string;
}) =>
  api.post("/api/monetization/employer/payment-status", payload, true);

// ── Featured Jobs ────────────────────────────────────────────────────────────

export const getFeaturedPackages = () =>
  api.get<{
    success: boolean;
    plans: FeaturedJobPlan[];
    razorpayConfigured: boolean;
  }>("/api/monetization/featured/plans");

export const createFeaturedJobOrder = (jobId: string, planId: string) =>
  api.post<RazorpayOrderResponse>(
    "/api/monetization/employer/featured/orders",
    { jobId, planId },
    true,
  );

export const getEmployerFeaturedHistory = () =>
  api.get<{ success: boolean; purchases: FeaturedJobPurchase[] }>(
    "/api/monetization/employer/featured/history",
    true,
  );
