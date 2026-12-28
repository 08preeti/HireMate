import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";

export const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isProduction ? 5 : 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many OTP requests. Please try again in 15 minutes.",
  },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please try again in 15 minutes." },
});

export const perUserLimiter = ({ windowMs = 60 * 1000, max, message }) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: any) => `${req.auth?.role}:${req.auth?.id}`,
    message: { message },
  });

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3000,
  standardHeaders: true,
  legacyHeaders: false,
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
