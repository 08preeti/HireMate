// Everything written to the audit trail passes through here, so a secret can never be stored even if a
// caller passes one by mistake. Pure functions, no database access.

const REDACTED = "[redacted]";
const MAX_DEPTH = 6;
const MAX_KEYS = 100;
const MAX_ITEMS = 100;
const MAX_STRING = 2000;

// Keys whose *name* says "secret". Matching is on the key only, case-insensitive.
const SENSITIVE_KEY =
  /pass(word|wd|code|phrase)|secret|token|authori[sz]ation|cookie|api[-_]?key|private[-_]?key|credential|csrf|hash|salt|recovery|otp|totp|session[-_]?id/i;

// Policy settings that merely *mention* a sensitive word but hold no secret.
const SAFE_KEYS = new Set([
  "passwordMinLength",
  "enforceMfaForAdmins",
  "maxLoginAttemptsPer15Minutes",
]);

const JWT = /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/;
const BCRYPT = /^\$2[aby]\$\d{2}\$/;
const BEARER = /^Bearer\s+\S+/i;

export const isSensitiveKey = (key) =>
  !SAFE_KEYS.has(key) && SENSITIVE_KEY.test(String(key));

const isSecretString = (value) =>
  JWT.test(value) || BCRYPT.test(value) || BEARER.test(value);

const isPlainObject = (value) =>
  Object.prototype.toString.call(value) === "[object Object]";

// Mongo rejects keys that start with "$" or contain "."
const safeKey = (key) =>
  String(key).replace(/^\$+/, "_").replace(/\./g, "_").slice(0, 80);

/**
 * Returns a JSON-safe deep copy with sensitive keys and secret-looking values replaced by "[redacted]".
 * Dates become ISO strings, ObjectIds strings; depth, key counts and string length are capped.
 */
export function redactSensitive(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string")
    return isSecretString(value)
      ? REDACTED
      : value.length > MAX_STRING
        ? `${value.slice(0, MAX_STRING)}…`
        : value;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "bigint") return String(value);
  if (typeof value === "function" || typeof value === "symbol")
    return undefined;
  if (value instanceof Date)
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (Buffer.isBuffer(value)) return "[binary]";
  if (typeof value.toHexString === "function") return value.toHexString(); // ObjectId
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (Array.isArray(value))
    return value
      .slice(0, MAX_ITEMS)
      .map((item) => redactSensitive(item, depth + 1));
  if (typeof value.toObject === "function")
    return redactSensitive(value.toObject(), depth);
  if (!isPlainObject(value)) return String(value).slice(0, MAX_STRING);

  const out = {};
  for (const key of Object.keys(value).slice(0, MAX_KEYS)) {
    const cleaned = isSensitiveKey(key)
      ? REDACTED
      : redactSensitive(value[key], depth + 1);
    if (cleaned !== undefined) out[safeKey(key)] = cleaned; // drop functions / undefined
  }
  return out;
}

// Bookkeeping fields that are not meaningful "changes".
const IGNORED_DIFF_KEYS = new Set([
  "_id",
  "__v",
  "id",
  "createdAt",
  "updatedAt",
  "updatedBy",
  "key",
]);

const sameValue = (a, b) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Compares two plain snapshots and returns only what changed:
 *   { before: { security: { sessionHours: 168 } }, after: { security: { sessionHours: 24 } } }
 * Nested objects are walked; arrays and scalars are compared as a whole. The result is redacted.
 */
export function diffForAudit(beforeSnapshot, afterSnapshot) {
  const walk = (a, b) => {
    const before = {};
    const after = {};
    for (const key of new Set([
      ...Object.keys(a || {}),
      ...Object.keys(b || {}),
    ])) {
      if (IGNORED_DIFF_KEYS.has(key)) continue;
      const left = a?.[key];
      const right = b?.[key];
      if (isPlainObject(left) && isPlainObject(right)) {
        const nested = walk(left, right);
        if (
          Object.keys(nested.before).length ||
          Object.keys(nested.after).length
        ) {
          before[key] = nested.before;
          after[key] = nested.after;
        }
      } else if (!sameValue(left, right)) {
        before[key] = left ?? null;
        after[key] = right ?? null;
      }
    }
    return { before, after };
  };
  const result = walk(beforeSnapshot, afterSnapshot);
  return {
    before: redactSensitive(result.before),
    after: redactSensitive(result.after),
  };
}

/** JSON round-trip of a mongoose document / plain object into a comparable snapshot. */
export const snapshot = (doc) =>
  JSON.parse(JSON.stringify(doc?.toObject ? doc.toObject() : (doc ?? {})));
