import mongoose from "mongoose";
import { publishEvent, subscribeEvent } from "../config/redis.js";
import CategoryImage from "../models/CategoryImage.js";
import Setting, { DEFAULT_JOB_CATEGORIES } from "../models/Setting.js";
import { HttpError } from "../utils/httpError.js";
import {
  categoryImageUrlFor,
  classifyJobCategory,
  jobCategoryError,
  normalizeCategorySlug,
  resolveJobCategoryMedia,
} from "../utils/jobCategories.js";

// Runtime view of the admin Settings screen (maintenance, job categories, languages, JARVIS).
// Reads are cached in memory for a short TTL; the admin Settings save calls clearSettingsCache().
// Security settings are NOT served from here (see adminSettingsRuntime.js) so they never go stale.

const DEFAULT_TTL_MS = 30_000;
const FAILURE_TTL_MS = 5_000;
export const DEFAULT_MAINTENANCE_MESSAGE =
  "HireMate is under maintenance. Please try again shortly.";
const DEFAULT_LANGUAGES = ["English", "Hindi", "Marathi"];
const LANGUAGE_CODES = { english: "en", hindi: "hi", marathi: "mr" };
const SUPPORTED_CODES = new Set(Object.values(LANGUAGE_CODES));

const ttlMs = () => {
  const n = Number(process.env.SETTINGS_CACHE_TTL_MS);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_TTL_MS;
};

export function languageCodeOf(name) {
  const key = String(name ?? "").trim().toLowerCase();
  if (LANGUAGE_CODES[key]) return LANGUAGE_CODES[key];
  return SUPPORTED_CODES.has(key) ? key : null;
}

/** Turns a raw Setting document (or nothing) into the shape the runtime uses, with safe defaults. */
export function normalizeSettings(raw, categoryImages = raw?.categoryImages) {
  const platform = raw?.platform || {};
  const jarvis = raw?.jarvis || {};
  const categories = Array.isArray(raw?.jobCategories)
    ? raw.jobCategories
    : DEFAULT_JOB_CATEGORIES;
  const imageBySlug = new Map(
    (Array.isArray(categoryImages) ? categoryImages : []).map((img) => [
      normalizeCategorySlug(img.slug),
      img,
    ]),
  );
  const languages =
    Array.isArray(raw?.languages) && raw.languages.length
      ? raw.languages.filter((l) => typeof l === "string" && l.trim())
      : DEFAULT_LANGUAGES;
  const enabled = jarvis.enabled !== false;
  return Object.freeze({
    platform: Object.freeze({
      name: platform.name || "HireMate",
      supportEmail: platform.supportEmail || "",
      maintenanceMode: platform.maintenanceMode === true,
      maintenanceMessage: (platform.maintenanceMessage || "").trim(),
    }),
    jobCategories: Object.freeze(
      categories.map((c) => {
        const slugKey = normalizeCategorySlug(c.slug || c.name);
        const img = imageBySlug.get(slugKey);
        const version = Number.isInteger(img?.version)
          ? img.version
          : Number.isInteger(c.imageVersion)
            ? c.imageVersion
            : null;
        const imageUrl =
          img?.imageUrl ||
          (version ? categoryImageUrlFor(c.slug || slugKey, version) : null) ||
          c.imageUrl ||
          null;
        return Object.freeze({
          name: c.name,
          slug: c.slug,
          type: typeof c.type === "string" ? c.type.trim() : "",
          active: c.active !== false,
          imageUrl,
          imageVersion: version,
        });
      }),
    ),
    languages: Object.freeze(languages.length ? languages : DEFAULT_LANGUAGES),
    jarvis: Object.freeze({
      enabled,
      voiceEnabled: enabled && jarvis.voiceEnabled !== false,
    }),
  });
}

let cache = null; // { value, expiresAt }
let lastGood = null; // survives TTL expiry: used if the database cannot be read
let inflight = null;
let generation = 0;

async function load() {
  // Not connected (startup, or unit tests): never wait on mongoose's buffering.
  if (mongoose.connection.readyState !== 1)
    return { value: lastGood ?? normalizeSettings(null), cacheable: false };
  try {
    const hasLiveDb = Boolean(mongoose.connection.db);
    const [raw, categoryImages] = await Promise.all([
      (Setting as any).findOne({ key: "platform" }).lean(),
      hasLiveDb
        ? (CategoryImage as any).find({}).select("slug version").lean().catch(() => [])
        : Promise.resolve([]),
    ]);
    const value = normalizeSettings(raw, categoryImages);
    lastGood = value;
    return { value, cacheable: true };
  } catch (err) {
    console.warn("Could not read platform settings:", err.message);
    return { value: lastGood ?? normalizeSettings(null), cacheable: false, ttl: FAILURE_TTL_MS };
  }
}

export async function getPlatformSettings() {
  ensureSettingsSubscription();
  if (cache && cache.expiresAt > Date.now()) return cache.value;
  if (inflight) return inflight;
  const started = generation;
  const pending = load()
    .then(({ value, cacheable, ttl }) => {
      if (started === generation && (cacheable || ttl))
        cache = { value, expiresAt: Date.now() + (ttl ?? ttlMs()) };
      return value;
    })
    .finally(() => {
      if (inflight === pending) inflight = null;
    });
  inflight = pending;
  return pending;
}

const SETTINGS_INVALIDATE_CHANNEL = "hm:settings:invalidate";
let settingsSubscribed = false;

function ensureSettingsSubscription() {
  if (settingsSubscribed) return;
  settingsSubscribed = true;
  subscribeEvent(SETTINGS_INVALIDATE_CHANNEL, () => dropLocalSettingsCache());
}

function dropLocalSettingsCache() {
  generation += 1;
  cache = null;
  inflight = null;
}

/** Drop the cached settings so the next read goes to the database (admin Settings save). */
export function clearSettingsCache() {
  dropLocalSettingsCache();
  ensureSettingsSubscription();
  void publishEvent(SETTINGS_INVALIDATE_CHANNEL, { at: Date.now() });
}

/** Test helper: serve `raw` (a Setting-shaped object) from the cache without a database. */
export function primeSettingsCache(raw, { ttl = 60_000 } = {}) {
  generation += 1;
  inflight = null;
  const value = normalizeSettings(raw);
  lastGood = value;
  cache = { value, expiresAt: Date.now() + ttl };
  return value;
}

/** Test helper: forget everything, including the last known good copy. */
export function resetSettingsCacheForTests() {
  clearSettingsCache();
  lastGood = null;
}

export async function getMaintenanceState() {
  const { platform } = await getPlatformSettings();
  return {
    enabled: platform.maintenanceMode,
    message: platform.maintenanceMessage || DEFAULT_MAINTENANCE_MESSAGE,
  };
}

export async function getJobCategories() {
  return (await getPlatformSettings()).jobCategories;
}

export async function getActiveJobCategories() {
  return (await getJobCategories()).filter((c) => c.active);
}

export async function getEnabledLanguages() {
  const { languages } = await getPlatformSettings();
  const codes = [...new Set(languages.map(languageCodeOf).filter(Boolean))];
  // The app only ships en/hi/mr: if none of those is enabled, keep English so the UI is never empty.
  return { names: languages, codes: codes.length ? codes : ["en"] };
}

export async function getJarvisAvailability() {
  return (await getPlatformSettings()).jarvis;
}

export async function getPublicSettings() {
  const settings = await getPlatformSettings();
  const maintenance = await getMaintenanceState();
  const languages = await getEnabledLanguages();
  return {
    platform: { name: settings.platform.name, supportEmail: settings.platform.supportEmail },
    maintenance,
    jobCategories: settings.jobCategories
      .filter((c) => c.active)
      .map(({ name, slug, type, imageUrl, imageVersion }) => ({
        name,
        slug,
        type: type || "",
        imageUrl: imageUrl || null,
        ...(imageVersion ? { imageVersion } : {}),
      })),
    languages: languages.names,
    languageCodes: languages.codes,
    jarvis: { ...settings.jarvis },
  };
}

/** Attaches dynamically resolved `categorySlug` and `categoryImageUrl` onto plain job DTOs. */
export async function attachCategoryMediaToJobs(jobs) {
  if (!Array.isArray(jobs) || !jobs.length) return jobs;
  const categories = await getJobCategories();
  return jobs.map((job) => {
    const plain = typeof job?.toObject === "function" ? job.toObject() : { ...job };
    const media = resolveJobCategoryMedia(categories, plain.category);
    return {
      ...plain,
      categorySlug: media.categorySlug,
      categoryImageUrl: media.categoryImageUrl,
    };
  });
}

export async function attachCategoryMediaToJob(job) {
  if (!job) return job;
  const [enriched] = await attachCategoryMediaToJobs([job]);
  return enriched;
}

function categoryHttpError(state, input) {
  const message = jobCategoryError(state, input);
  return new HttpError(400, message, { field: "category", errors: { category: message } });
}

/**
 * Gate for NEW jobs. Blank stays blank (the field is optional); anything else must be an active
 * category. Returns the canonical category name.
 */
export async function resolveNewJobCategory(input) {
  const { state, category } = classifyJobCategory(await getJobCategories(), input);
  if (state === "empty") return "";
  if (state === "active") return category.name;
  throw categoryHttpError(state, input);
}

/**
 * JARVIS passes free-text trades ("mason"). A disabled category is blocked; a name that is simply not
 * in the list falls back to "Other" (when active) so the assistant keeps working.
 */
export async function resolveAssistantJobCategory(input) {
  const list = await getJobCategories();
  const { state, category } = classifyJobCategory(list, input);
  if (state === "empty") return "";
  if (state === "active") return category.name;
  if (state === "disabled") throw categoryHttpError(state, input);
  const other = classifyJobCategory(list, "other");
  return other.state === "active" ? other.category.name : "";
}
