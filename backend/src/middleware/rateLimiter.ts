import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";
import { HybridRateLimitStore } from "./redisRateLimitStore.js";

const store = (name: string) => new HybridRateLimitStore(`rl:${name}:`);

export const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isProduction ? 5 : 500,
  standardHeaders: true,
  legacyHeaders: false,
  store: store("otp"),
  message: {
    message: "Too many OTP requests. Please try again in 15 minutes.",
  },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  store: store("auth"),
  message: { error: "Too many attempts. Please try again in 15 minutes." },
});

// Separate from authLimiter: failed logins must not block the way to reset the password.
export const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  store: store("pwreset"),
  message: { message: "Too many attempts. Please try again in 15 minutes." },
});

export const perUserLimiter = ({ windowMs = 60 * 1000, max, message }) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    store: store(`user:${max}:${windowMs}`),
    keyGenerator: (req: any) => `${req.auth?.role}:${req.auth?.id}`,
    message: { message },
  });

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3000,
  standardHeaders: true,
  legacyHeaders: false,
  store: store("api"),
  message: {
    message: "Too many requests. Please slow down and try again shortly.",
  },
});

// Reports: shared by every report endpoint so alternating routes cannot dodge it.
// Counted per signed-in account, after authentication.
export const REPORT_RATE_LIMIT = Object.freeze({
  windowMs: 15 * 60 * 1000,
  max: 5,
});

export const reportLimiter = perUserLimiter({
  ...REPORT_RATE_LIMIT,
  message: "You are sending reports too quickly. Please try again later.",
});
