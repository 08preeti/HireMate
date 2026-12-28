import Setting from "../models/Setting.js";
import { HttpError } from "../utils/httpError.js";
import {
  assertSettingsConfirmation,
  requiresSettingsConfirmation,
} from "../utils/adminPortalGuards.js";
import { auditFromRequest } from "./adminAuditService.js";
import { diffForAudit, snapshot } from "../utils/auditSanitizer.js";
import { clearSettingsCache } from "./platformSettings.js";
import {
  cleanupOrphanedCategoryImages,
  getCategoryImageMetaMap,
} from "./categoryImages.js";
import { normalizeCategorySlug } from "../utils/jobCategories.js";
import {
  APPEAL_WINDOW_DAYS,
  MAX_APPEAL_WINDOW_DAYS,
  MAX_DEADLINE_HOURS,
  MIN_APPEAL_WINDOW_DAYS,
  MIN_DEADLINE_HOURS,
  REVIEW_DEADLINE_HOURS,
  SERIAL_REPORTER_DISMISSED_PCT,
  SERIAL_REPORTER_MIN_REPORTS,
} from "../utils/reportRules.js";

const CATEGORY_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_JOB_CATEGORIES = 5000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function getSettingsDocument() {
  let settings = await (Setting as any).findOne({ key: "platform" });
  if (!settings) settings = await (Setting as any).create({ key: "platform" });
  return settings;
}

const settingsDto = (settings, imageMap = new Map()) => {
  const plain = settings.toObject();
  const jobCategories = Array.isArray(plain.jobCategories)
    ? plain.jobCategories.map((cat) => {
        const meta = imageMap.get(normalizeCategorySlug(cat.slug || cat.name));
        return {
          name: cat.name,
          slug: cat.slug,
          type: cat.type || "",
          active: cat.active !== false,
          imageUrl: meta?.imageUrl || null,
          imageVersion: meta?.version ?? null,
        };
      })
    : [];
  return {
    ...plain,
    jobCategories,
    moderation: {
      ...plain.moderation,
      appealWindowDays:
        plain.moderation?.appealWindowDays ?? APPEAL_WINDOW_DAYS,
      serialReporterMinReports:
        plain.moderation?.serialReporterMinReports ??
        SERIAL_REPORTER_MIN_REPORTS,
      serialReporterDismissedPct:
        plain.moderation?.serialReporterDismissedPct ??
        SERIAL_REPORTER_DISMISSED_PCT,
      reportDeadlineHours: {
        ...REVIEW_DEADLINE_HOURS,
        ...(plain.moderation?.reportDeadlineHours || {}),
      },
    },
    id: String(settings._id),
  };
};

export async function getSettings() {
  const [settings, imageMap] = await Promise.all([
    getSettingsDocument(),
    getCategoryImageMetaMap(),
  ]);
  return settingsDto(settings, imageMap);
}

function assertBoolean(value, label) {
  if (value !== undefined && typeof value !== "boolean")
    throw new HttpError(400, `${label} must be true or false`);
}

function assertString(
  value,
  label,
  { min = 1, max = 200, allowEmpty = false } = {},
) {
  if (value === undefined) return undefined;
  if (typeof value !== "string")
    throw new HttpError(400, `${label} must be text`);
  const trimmed = value.trim();
  if (!allowEmpty && trimmed.length < min)
    throw new HttpError(400, `${label} must be at least ${min} characters`);
  if (trimmed.length > max)
    throw new HttpError(400, `${label} must be ${max} characters or fewer`);
  return trimmed;
}

export async function updateSettings(req) {
  const payload = req.body || {};
  const settings = await getSettingsDocument();

  const sensitive = requiresSettingsConfirmation(payload);
  assertSettingsConfirmation(payload);

  const beforeSnapshot = snapshot(settings);

  if (payload.platform !== undefined) {
    if (typeof payload.platform !== "object" || payload.platform === null)
      throw new HttpError(400, "Platform settings must be an object");
    const p = payload.platform;
    if (p.name !== undefined) {
      const name = assertString(p.name, "Platform name", { min: 2, max: 80 });
      settings.platform.name = name;
    }
    if (p.supportEmail !== undefined) {
      const email = assertString(p.supportEmail, "Support email", {
        max: 200,
        allowEmpty: true,
      });
      if (email && !EMAIL.test(email))
        throw new HttpError(400, "Enter a valid support email address");
      settings.platform.supportEmail = email;
    }
    if (p.timezone !== undefined)
      settings.platform.timezone = assertString(p.timezone, "Timezone", {
        min: 2,
        max: 80,
      });
    assertBoolean(p.maintenanceMode, "Maintenance mode");
    if (p.maintenanceMode !== undefined)
      settings.platform.maintenanceMode = p.maintenanceMode;
    if (p.maintenanceMessage !== undefined)
      settings.platform.maintenanceMessage = assertString(
        p.maintenanceMessage,
        "Maintenance message",
        {
          max: 500,
          allowEmpty: true,
        },
      );
  }

  if (payload.jobCategories !== undefined) {
    if (
      !Array.isArray(payload.jobCategories) ||
      payload.jobCategories.length > MAX_JOB_CATEGORIES
    )
      throw new HttpError(
        400,
        `Job categories must be a list of up to ${MAX_JOB_CATEGORIES} items`,
      );
    const seen = new Set();
    settings.jobCategories = payload.jobCategories.map((item) => {
      const name = assertString(item?.name, "Category name", {
        min: 2,
        max: 80,
      });
      const slug = assertString(item?.slug, "Category slug", {
        min: 2,
        max: 100,
      });
      if (!CATEGORY_SLUG.test(slug))
        throw new HttpError(
          400,
          "Category slugs may contain lowercase letters, numbers and dashes only",
        );
      if (seen.has(slug))
        throw new HttpError(400, "Category slugs must be unique");
      seen.add(slug);
      const type =
        item?.type === undefined || item?.type === null || item?.type === ""
          ? ""
          : assertString(item.type, "Category type", { min: 2, max: 60 });
      return { name, slug, type, active: item?.active !== false };
    });
  }

  if (payload.languages !== undefined) {
    if (
      !Array.isArray(payload.languages) ||
      payload.languages.length < 1 ||
      payload.languages.length > 20
    )
      throw new HttpError(400, "Choose between 1 and 20 languages");
    settings.languages = payload.languages.map((language) =>
      assertString(language, "Language", { min: 2, max: 40 }),
    );
  }

  if (payload.notifications !== undefined) {
    for (const key of [
      "emailEnabled",
      "smsEnabled",
      "announcementDigest",
      "moderationAlerts",
    ]) {
      assertBoolean(payload.notifications[key], `notifications.${key}`);
      if (payload.notifications[key] !== undefined)
        settings.notifications[key] = payload.notifications[key];
    }
  }

  if (payload.moderation !== undefined) {
    for (const key of [
      "autoApproveJobs",
      "requireReasonForSuspension",
      "requireApprovalForNewEmployers",
    ]) {
      assertBoolean(payload.moderation[key], `moderation.${key}`);
      if (payload.moderation[key] !== undefined)
        settings.moderation[key] = payload.moderation[key];
    }
    if (payload.moderation.defaultReportPriority !== undefined) {
      if (
        !["low", "medium", "high", "critical"].includes(
          payload.moderation.defaultReportPriority,
        )
      )
        throw new HttpError(400, "Choose a valid default report priority");
      settings.moderation.defaultReportPriority =
        payload.moderation.defaultReportPriority;
    }
    if (payload.moderation.reportDeadlineHours !== undefined) {
      const raw = payload.moderation.reportDeadlineHours;
      if (typeof raw !== "object" || raw === null || Array.isArray(raw))
        throw new HttpError(400, "Report deadline hours must be an object");
      const current = {
        ...REVIEW_DEADLINE_HOURS,
        ...(settings.moderation.reportDeadlineHours?.toObject?.() ||
          settings.moderation.reportDeadlineHours ||
          {}),
      };
      for (const priority of Object.keys(REVIEW_DEADLINE_HOURS)) {
        if (raw[priority] !== undefined) {
          const hours = Number(raw[priority]);
          if (
            !Number.isInteger(hours) ||
            hours < MIN_DEADLINE_HOURS ||
            hours > MAX_DEADLINE_HOURS
          )
            throw new HttpError(
              400,
              `Deadline hours for ${priority} must be an integer between ${MIN_DEADLINE_HOURS} and ${MAX_DEADLINE_HOURS}`,
            );
          current[priority] = hours;
        }
      }
      settings.moderation.reportDeadlineHours = current;
    }
    if (payload.moderation.appealWindowDays !== undefined) {
      const days = Number(payload.moderation.appealWindowDays);
      if (
        !Number.isInteger(days) ||
        days < MIN_APPEAL_WINDOW_DAYS ||
        days > MAX_APPEAL_WINDOW_DAYS
      )
        throw new HttpError(
          400,
          `Appeal window must be an integer between ${MIN_APPEAL_WINDOW_DAYS} and ${MAX_APPEAL_WINDOW_DAYS} days`,
        );
      settings.moderation.appealWindowDays = days;
    }
    if (payload.moderation.serialReporterMinReports !== undefined) {
      const n = Number(payload.moderation.serialReporterMinReports);
      if (!Number.isInteger(n) || n < 1 || n > 100)
        throw new HttpError(
          400,
          "Serial reporter minimum reports must be an integer between 1 and 100",
        );
      settings.moderation.serialReporterMinReports = n;
    }
    if (payload.moderation.serialReporterDismissedPct !== undefined) {
      const pct = Number(payload.moderation.serialReporterDismissedPct);
      if (!Number.isInteger(pct) || pct < 1 || pct > 100)
        throw new HttpError(
          400,
          "Serial reporter dismissed threshold must be an integer between 1 and 100",
        );
      settings.moderation.serialReporterDismissedPct = pct;
    }
  }

  if (payload.jarvis !== undefined) {
    if (payload.jarvis.allowConversationReview === true)
      throw new HttpError(
        400,
        "Conversation-content review is intentionally unavailable in this portal.",
      );
    assertBoolean(payload.jarvis.enabled, "jarvis.enabled");
    assertBoolean(payload.jarvis.voiceEnabled, "jarvis.voiceEnabled");
    if (payload.jarvis.enabled !== undefined)
      settings.jarvis.enabled = payload.jarvis.enabled;
    if (payload.jarvis.voiceEnabled !== undefined)
      settings.jarvis.voiceEnabled = payload.jarvis.voiceEnabled;
    if (payload.jarvis.languages !== undefined) {
      if (
        !Array.isArray(payload.jarvis.languages) ||
        payload.jarvis.languages.length < 1 ||
        payload.jarvis.languages.length > 10
      )
        throw new HttpError(400, "Choose between 1 and 10 JARVIS languages");
      settings.jarvis.languages = payload.jarvis.languages.map((language) =>
        assertString(language, "JARVIS language", { min: 2, max: 40 }),
      );
    }
    if (payload.jarvis.analyticsRetentionDays !== undefined) {
      const days = Number(payload.jarvis.analyticsRetentionDays);
      if (!Number.isInteger(days) || days < 30 || days > 730)
        throw new HttpError(
          400,
          "Telemetry retention must be between 30 and 730 days",
        );
      settings.jarvis.analyticsRetentionDays = days;
    }
  }

  if (payload.security !== undefined) {
    const s = payload.security;
    if (s.sessionHours !== undefined) {
      const hours = Number(s.sessionHours);
      if (!Number.isInteger(hours) || hours < 1 || hours > 336)
        throw new HttpError(
          400,
          "Session length must be between 1 and 336 hours",
        );
      settings.security.sessionHours = hours;
    }
    assertBoolean(s.enforceMfaForAdmins, "security.enforceMfaForAdmins");
    if (s.enforceMfaForAdmins !== undefined)
      settings.security.enforceMfaForAdmins = s.enforceMfaForAdmins;
    if (s.passwordMinLength !== undefined) {
      const length = Number(s.passwordMinLength);
      if (!Number.isInteger(length) || length < 12 || length > 72)
        throw new HttpError(
          400,
          "Password minimum length must be between 12 and 72 characters",
        );
      settings.security.passwordMinLength = length;
    }
    if (s.maxLoginAttemptsPer15Minutes !== undefined) {
      const attempts = Number(s.maxLoginAttemptsPer15Minutes);
      if (!Number.isInteger(attempts) || attempts < 5 || attempts > 20)
        throw new HttpError(
          400,
          "Failed sign-in attempts before lockout must be between 5 and 20",
        );
      settings.security.maxLoginAttemptsPer15Minutes = attempts;
    }
  }

  settings.updatedBy = req.admin?._id;
  await settings.save();
  if (payload.jobCategories !== undefined) {
    await cleanupOrphanedCategoryImages(settings.jobCategories);
  }
  clearSettingsCache();
  // Only the fields that actually changed are stored, with secrets redacted.
  const { before, after } = diffForAudit(beforeSnapshot, snapshot(settings));

  await auditFromRequest(req, {
    action: "settings.updated",
    module: "settings",
    targetType: "settings",
    targetId: settings._id,
    targetLabel: "Platform settings",
    details: {
      sections: Object.keys(payload).filter((key) => key !== "confirmation"),
      sensitive,
    },
    before,
    after,
  });

  const imageMap = await getCategoryImageMetaMap();
  return settingsDto(settings, imageMap);
}
