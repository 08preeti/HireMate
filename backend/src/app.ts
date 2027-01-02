import express from "express";
import cors from "cors";
import compression from "compression";
import { requestLogger } from "./middleware/requestLogger.js";
import { traceMiddleware } from "./config/telemetry.js";
import jwt from "jsonwebtoken";
import { env } from "./config/env.js";
import routes from "./routes/index.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import { apiLimiter } from "./middleware/rateLimiter.js";
import { securityHeaders } from "./middleware/securityHeaders.js";

const app = express();

app.set("trust proxy", env.trustProxy);
app.disable("x-powered-by");
app.use(securityHeaders);
app.use("/api", traceMiddleware, requestLogger);

// Public API: unchanged behaviour (no credentials).
// maxAge lets the browser reuse a preflight for 10 minutes instead of repeating it on almost every poll.
const publicCors = cors({ origin: env.corsOrigins, maxAge: 600 });
// Admin API: cookie-based sessions need credentialed CORS, restricted to the allowed frontend origins.
const adminCors = cors({
  origin: env.corsOrigins,
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "X-CSRF-Token",
    "X-Requested-With",
    "Idempotency-Key",
    "traceparent",
  ],
  maxAge: 600,
});
const isAdminPath = (req) => /^\/api\/admin(\/|$)/.test(req.path);
app.use((req, res, next) =>
  isAdminPath(req) ? adminCors(req, res, next) : publicCors(req, res, next),
);

// Brotli or gzip (whichever the client accepts) for text responses over 1 KB. Images and audio are skipped by content type, the notification stream
// by its "no-transform" header. Admin sign-in responses carry tokens and stay uncompressed.
app.use(
  compression({
    filter: (req, res) =>
      !req.originalUrl.startsWith("/api/admin/auth") &&
      compression.filter(req, res),
  }),
);

// Throttle BEFORE any body is read, so a flood is rejected without parsing megabytes of JSON.
app.use("/api", apiLimiter);

// Large JSON bodies are only accepted from a caller holding a token this server signed. An expired
// token still counts, so those requests keep answering 401 (and the app signs out) as before.
const hasSignedToken = (req) => {
  const [scheme, token] = String(req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) return false;
  try {
    jwt.verify(token, env.jwtSecret, { ignoreExpiration: true });
    return true;
  } catch {
    return false;
  }
};
const signedJson = (limit: string) => {
  const large = express.json({ limit });
  const small = express.json({ limit: "100kb" });
  return (req, res, next) =>
    (hasSignedToken(req) ? large : small)(req, res, next);
};

app.use("/api/jobs", signedJson("4mb"));
// Employer profile edits can carry a small, client-resized profile photo.
app.use("/api/employer/profile", signedJson("400kb"));
app.use("/api/reports", signedJson("25mb"));
app.use("/api/workers/verification", signedJson("8mb"));
app.use("/api/employer/verification", signedJson("8mb"));
app.use(
  "/api/admin/portal/settings/categories",
  express.json({ limit: "8mb" }),
);
// The settings save carries the whole job category list (up to 5000 rows).
app.use("/api/admin/portal/settings", express.json({ limit: "3mb" }));
app.use("/api/admin/portal/wake-words", express.json({ limit: "3mb" }));
app.use(
  "/api/monetization/webhook/razorpay",
  express.json({
    limit: "200kb",
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);
app.use(express.json({ limit: "100kb" }));

app.get("/", (req, res) => {
  res.send("HireMate Backend Running 🚀");
});

app.use("/api", routes);

app.use(notFound);
app.use(errorHandler);

export default app;
