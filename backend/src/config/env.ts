import dotenv from "dotenv";
import { fileURLToPath } from "url";
import path from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config();

const required = ["MONGODB_URI", "JWT_SECRET"];
const missing = required.filter((key) => !process.env[key]);
if (missing.length) {
  console.error(
    `❌ Missing required environment variables: ${missing.join(", ")}`,
  );
  console.error("   Copy .env.example to .env and fill them in.");
  process.exit(1);
}

const isProduction = process.env.NODE_ENV === "production";

const frontendUrls = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(",")
      .map((o) => o.trim().replace(/\/$/, ""))
      .filter(Boolean)
  : [];

if (isProduction && !frontendUrls.length) {
  console.error(
    "❌ FRONTEND_URL is required in production (the deployed frontend origin, e.g. https://your-app.vercel.app).",
  );
  process.exit(1);
}
if (isProduction && process.env.JWT_SECRET.length < 32) {
  console.warn(
    "⚠️ JWT_SECRET is shorter than 32 characters. Use a long random value in production.",
  );
}

// ── Super Admin portal (Phase 1) ─────────────────────────────────────────────
// Admin tokens use their OWN secret, issuer and audience so a Worker/Employer
// token can never be accepted as an Admin token (and vice versa).
const adminJwtSecret = process.env.ADMIN_JWT_SECRET || "";
let adminEnabled = adminJwtSecret.length >= 32;
if (!adminJwtSecret) {
  console.warn(
    "⚠️ ADMIN_JWT_SECRET is not set — the Super Admin portal API is disabled.",
  );
} else if (!adminEnabled) {
  console.error(
    "❌ ADMIN_JWT_SECRET must be at least 32 characters — the Super Admin portal API is disabled.",
  );
} else if (adminJwtSecret === process.env.JWT_SECRET) {
  console.error(
    "❌ ADMIN_JWT_SECRET must differ from JWT_SECRET — the Super Admin portal API is disabled.",
  );
  adminEnabled = false;
}

const requestedSameSite = (
  process.env.ADMIN_COOKIE_SAMESITE || ""
).toLowerCase();
const adminSameSite = ["strict", "lax", "none"].includes(requestedSameSite)
  ? requestedSameSite
  : isProduction
    ? "none" // frontend and API are normally on different sites in production
    : "lax";

const intFromEnv = (
  name,
  fallback,
  { min = 1, max = Number.MAX_SAFE_INTEGER } = {},
) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= min && n <= max ? Math.floor(n) : fallback;
};

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  isProduction,
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI,

  mongoDbName: process.env.MONGODB_DB_NAME,
  jwtSecret: process.env.JWT_SECRET,
  corsOrigins: frontendUrls.length ? frontendUrls : ["http://localhost:3000"],
  trustProxy:
    process.env.TRUST_PROXY !== undefined
      ? Number(process.env.TRUST_PROXY)
      : isProduction
        ? 1
        : 0,
  maps: {
    nominatimUrl: (
      process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org"
    ).replace(/\/$/, ""),
    photonUrl: (process.env.PHOTON_URL || "https://photon.komoot.io").replace(
      /\/$/,
      "",
    ),
    osrmUrl: (
      process.env.OSRM_URL || "https://router.project-osrm.org"
    ).replace(/\/$/, ""),
    contactEmail: process.env.MAP_CONTACT_EMAIL || "",

    geoapifyKey:
      process.env.GEOAPIFY_API_KEY &&
      !process.env.GEOAPIFY_API_KEY.startsWith("http")
        ? process.env.GEOAPIFY_API_KEY.trim()
        : "",
    geoapifyUrl: (
      process.env.GEOAPIFY_URL || "https://api.geoapify.com"
    ).replace(/\/$/, ""),
  },

  ai: {
    provider: process.env.AI_PROVIDER || "anthropic",
    apiKey: process.env.ANTHROPIC_API_KEY || "",
    model: process.env.AI_MODEL || "claude-haiku-5-5",
    baseUrl: (process.env.AI_BASE_URL || "https://api.anthropic.com").replace(
      /\/$/,
      "",
    ),
    timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 30000,
    maxOutputTokens: Number(process.env.AI_MAX_OUTPUT_TOKENS) || 700,
    geminiApiKey: process.env.GEMINI_API_KEY || "",
    openaiApiKey: process.env.OPENAI_API_KEY || "",
  },
  admin: {
    enabled: adminEnabled,
    jwtSecret: adminJwtSecret,
    jwtIssuer: process.env.ADMIN_JWT_ISSUER || "hiremate-admin",
    jwtAudience: process.env.ADMIN_JWT_AUDIENCE || "hiremate-admin-portal",
    accessTtlSeconds: intFromEnv("ADMIN_ACCESS_TTL_SECONDS", 10 * 60, {
      min: 60,
      max: 3600,
    }),
    refreshTtlSeconds: intFromEnv("ADMIN_REFRESH_TTL_SECONDS", 7 * 24 * 3600, {
      min: 300,
    }),
    sessionMaxSeconds: intFromEnv("ADMIN_SESSION_MAX_SECONDS", 14 * 24 * 3600, {
      min: 300,
    }),
    mfaChallengeTtlSeconds: 5 * 60,
    mfaIssuer: process.env.ADMIN_MFA_ISSUER || "HireMate Admin",
    // Encrypts TOTP secrets at rest. Falls back to a key derived from ADMIN_JWT_SECRET.
    mfaEncryptionKey: process.env.ADMIN_MFA_ENCRYPTION_KEY || "",
    bcryptCost: intFromEnv("ADMIN_BCRYPT_COST", 12, { min: 4, max: 15 }),
    maxFailedLogins: 5,
    lockoutMinutes: 15,
    loginRateLimitMax: intFromEnv(
      "ADMIN_LOGIN_RATE_LIMIT_MAX",
      isProduction ? 10 : 100,
    ),
    mfaRateLimitMax: intFromEnv(
      "ADMIN_MFA_RATE_LIMIT_MAX",
      isProduction ? 10 : 100,
    ),
    cookies: {
      access: "hm_admin_at",
      refresh: "hm_admin_rt",
      sameSite: adminSameSite,
      secure: isProduction || adminSameSite === "none",
      domain: process.env.ADMIN_COOKIE_DOMAIN || undefined,
    },
  },
  scheduler: {
    // Background jobs (scheduled announcements, telemetry retention). Never runs in tests.
    enabled: process.env.SCHEDULER_ENABLED !== "false",
    announcementIntervalMs: intFromEnv(
      "SCHEDULER_ANNOUNCEMENT_INTERVAL_MS",
      60_000,
      { min: 1000 },
    ),
    cleanupIntervalMs: intFromEnv(
      "SCHEDULER_CLEANUP_INTERVAL_MS",
      6 * 3600_000,
      { min: 60_000 },
    ),
  },
  // Outgoing email (password reset). Leave SMTP_HOST empty in development to print the link instead.
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.MAIL_FROM || process.env.SMTP_USER || "",
  },
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID,
    authToken: process.env.TWILIO_AUTH_TOKEN,
    phoneNumber: process.env.TWILIO_PHONE_NUMBER,
  },
  razorpay: {
    keyId: (process.env.RAZORPAY_KEY_ID || "").trim(),
    keySecret: (process.env.RAZORPAY_KEY_SECRET || "").trim(),
    webhookSecret: (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim(),
  },
};
