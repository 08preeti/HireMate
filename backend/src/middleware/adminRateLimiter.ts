import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";
import { HybridRateLimitStore } from "./redisRateLimitStore.js";

// Separate from the Worker / Employer limiters. By default only FAILED attempts
// count, so normal use is never throttled but brute force is.
export const createAdminLimiter = ({
  windowMs = 15 * 60 * 1000,
  max,
  message,
  skipSuccessfulRequests = true,
  storeName = `admin:${max}:${windowMs}`,
}: {
  windowMs?: number;
  max: number;
  message: string;
  skipSuccessfulRequests?: boolean;
  storeName?: string;
}) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    store: new HybridRateLimitStore(`rl:${storeName}:`),
    message: { message },
  });

export const adminLoginLimiter = createAdminLimiter({
  max: env.admin.loginRateLimitMax,
  message: "Too many sign-in attempts. Please try again in 15 minutes.",
});

export const adminMfaLimiter = createAdminLimiter({
  max: env.admin.mfaRateLimitMax,
  message: "Too many verification attempts. Please try again in 15 minutes.",
});

export const adminRefreshLimiter = createAdminLimiter({
  windowMs: 60 * 1000,
  max: 60,
  skipSuccessfulRequests: false,
  message: "Too many session refreshes. Please slow down.",
});
