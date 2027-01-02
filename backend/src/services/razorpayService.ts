import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";
import { HttpError } from "../utils/httpError.js";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

export interface RazorpayClient {
  createOrder(input: {
    amountPaise: number;
    currency?: string;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<{ id: string; amount: number; currency: string; status: string }>;
  createRefund(input: {
    paymentId: string;
    amountPaise?: number;
    notes?: Record<string, string>;
  }): Promise<{ id: string; amount: number; status: string }>;
}

function getCredentials() {
  const { keyId, keySecret, webhookSecret } = env.razorpay;
  return { keyId, keySecret, webhookSecret };
}

export function isRazorpayConfigured(): boolean {
  const { keyId, keySecret } = getCredentials();
  return Boolean(keyId && keySecret);
}

export function getRazorpayPublicKey(): string {
  const { keyId } = getCredentials();
  if (!keyId) {
    throw new HttpError(
      503,
      "Payment gateway is not configured. Please set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
    );
  }
  return keyId;
}

async function razorpayFetch<T>(path: string, body?: unknown): Promise<T> {
  const { keyId, keySecret } = getCredentials();
  if (!keyId || !keySecret) {
    throw new HttpError(
      503,
      "Payment gateway is not configured. Please set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
    );
  }
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  const res = await fetch(`${RAZORPAY_API_BASE}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    const msg =
      data?.error?.description ||
      data?.error?.reason ||
      `Razorpay API error (${res.status})`;
    throw new HttpError(502, msg);
  }
  return data as T;
}

const defaultClient: RazorpayClient = {
  createOrder: ({ amountPaise, currency = "INR", receipt, notes }) =>
    razorpayFetch("/orders", {
      amount: amountPaise,
      currency,
      receipt: receipt.slice(0, 40),
      notes: notes || {},
    }),
  createRefund: ({ paymentId, amountPaise, notes }) =>
    razorpayFetch(`/payments/${encodeURIComponent(paymentId)}/refund`, {
      ...(amountPaise ? { amount: amountPaise } : {}),
      notes: notes || {},
    }),
};

let activeClient: RazorpayClient = defaultClient;

/** Test-only hook to inject a mock Razorpay client during automated tests. */
export function setRazorpayClientForTests(client: RazorpayClient | null) {
  activeClient = client || defaultClient;
}

export function getRazorpayClient(): RazorpayClient {
  return activeClient;
}

export function verifyRazorpaySignature({
  orderId,
  paymentId,
  signature,
  secretOverride,
}: {
  orderId: string;
  paymentId: string;
  signature: string;
  secretOverride?: string;
}): boolean {
  const secret = secretOverride ?? getCredentials().keySecret;
  if (!secret || !orderId || !paymentId || !signature) return false;
  const expected = createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(String(signature).trim(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifyRazorpayWebhookSignature(
  rawBody: string | Buffer,
  signature: string,
  secretOverride?: string,
): boolean {
  const { webhookSecret, keySecret } = getCredentials();
  const secret = secretOverride ?? (webhookSecret || keySecret);
  if (!secret || !signature) return false;
  const payload = typeof rawBody === "string" ? rawBody : rawBody.toString("utf8");
  const expected = createHmac("sha256", secret).update(payload).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(String(signature).trim(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
