import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import routes from "./routes/index.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import { apiLimiter } from "./middleware/rateLimiter.js";
import { securityHeaders } from "./middleware/securityHeaders.js";

const app = express();

app.set("trust proxy", env.trustProxy);
app.disable("x-powered-by");
app.use(securityHeaders);

// Public API: unchanged behaviour (no credentials).
const publicCors = cors({ origin: env.corsOrigins });
// Admin API: cookie-based sessions need credentialed CORS, restricted to the allowed frontend origins.
const adminCors = cors({
  origin: env.corsOrigins,
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "X-CSRF-Token", "X-Requested-With"],
  maxAge: 600,
});
const isAdminPath = (req) => /^\/api\/admin(\/|$)/.test(req.path);
app.use((req, res, next) =>
  isAdminPath(req) ? adminCors(req, res, next) : publicCors(req, res, next),
);

app.use("/api/jobs", express.json({ limit: "4mb" }));
// Employer profile edits can carry a small, client-resized profile photo.
app.use("/api/employer/profile", express.json({ limit: "400kb" }));
app.use("/api/reports", express.json({ limit: "25mb" }));
app.use("/api/workers/verification", express.json({ limit: "8mb" }));
app.use("/api/employer/verification", express.json({ limit: "8mb" }));
app.use(
  "/api/admin/portal/settings/categories",
  express.json({ limit: "8mb" }),
);
// The settings save carries the whole job category list (up to 5000 rows).
app.use("/api/admin/portal/settings", express.json({ limit: "3mb" }));
app.use("/api/admin/portal/wake-words", express.json({ limit: "3mb" }));
app.use(express.json({ limit: "100kb" }));

app.get("/", (req, res) => {
  res.send("HireMate Backend Running 🚀");
});

app.use("/api", apiLimiter, routes);

app.use(notFound);
app.use(errorHandler);

export default app;
