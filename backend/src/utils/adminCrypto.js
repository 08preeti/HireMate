import crypto from "node:crypto";
import { env } from "../config/env.js";

// ── hashing / tokens ─────────────────────────────────────────────────────────
export const sha256 = (value) =>
  crypto.createHash("sha256").update(String(value)).digest("hex");

export const randomToken = (bytes = 32) =>
  crypto.randomBytes(bytes).toString("base64url");

/** Constant-time comparison of two hex digests of the same length. */
export function safeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length || a.length === 0 || a.length % 2 !== 0) return false;
  const ba = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb);
}

function safeEqualString(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ── encryption of TOTP secrets at rest (AES-256-GCM) ─────────────────────────
function mfaKey() {
  const material =
    env.admin.mfaEncryptionKey || `${env.admin.jwtSecret}:admin-mfa-secret-encryption`;
  return crypto.createHash("sha256").update(material).digest();
}

export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", mfaKey(), iv);
  const ct = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv, tag, ct].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function decryptSecret(payload) {
  const [version, iv, tag, ct] = String(payload || "").split(".");
  if (version !== "v1" || !iv || !tag || !ct) throw new Error("Malformed encrypted secret");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    mfaKey(),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ct, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

// ── base32 (RFC 4648) ────────────────────────────────────────────────────────
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str) {
  const clean = String(str).replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error("Invalid base32 character");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

// ── TOTP (RFC 6238: HMAC-SHA1, 6 digits, 30 s) ───────────────────────────────
export const TOTP_PERIOD_SECONDS = 30;

export const generateTotpSecret = () => base32Encode(crypto.randomBytes(20));

export function totpAt(secretBase32, step, digits = 6) {
  const key = base32Decode(secretBase32);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = crypto.createHmac("sha1", key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      (hmac[offset + 1] << 16) |
      (hmac[offset + 2] << 8) |
      hmac[offset + 3]) %
    10 ** digits;
  return String(code).padStart(digits, "0");
}

export const totpStep = (now = Date.now()) =>
  Math.floor(now / 1000 / TOTP_PERIOD_SECONDS);

/**
 * Returns the matching time step, or null. Steps at or before `lastUsedStep` are
 * rejected so a code (even a valid, just-used one) can never be replayed.
 */
export function verifyTotp(secretBase32, token, { now = Date.now(), window = 1, lastUsedStep = 0 } = {}) {
  if (typeof token !== "string" || !/^\d{6}$/.test(token)) return null;
  const current = totpStep(now);
  for (let drift = -window; drift <= window; drift += 1) {
    const step = current + drift;
    if (step <= lastUsedStep) continue;
    if (safeEqualString(totpAt(secretBase32, step), token)) return step;
  }
  return null;
}

export function buildOtpAuthUri({ secret, email, issuer }) {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(email)}`;
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${TOTP_PERIOD_SECONDS}`;
}

// ── recovery codes ───────────────────────────────────────────────────────────
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
export const RECOVERY_CODE_COUNT = 10;

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT) {
  return Array.from({ length: count }, () => {
    const chars = Array.from(
      { length: 10 },
      () => RECOVERY_ALPHABET[crypto.randomInt(RECOVERY_ALPHABET.length)],
    ).join("");
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });
}

export const normalizeRecoveryCode = (code) =>
  String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export const isRecoveryCodeShape = (code) =>
  typeof code === "string" && normalizeRecoveryCode(code).length === 10;
