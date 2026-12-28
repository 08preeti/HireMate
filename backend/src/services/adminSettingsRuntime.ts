import Setting from "../models/Setting.js";
import { env } from "../config/env.js";

// Security-relevant settings are stored by the Super Admin portal and read here
// so they actually affect sign-in behaviour. Defaults preserve the original
// HireMate behaviour when no settings document exists.
const DEFAULTS = Object.freeze({
  sessionHours: Math.max(1, Math.round(env.admin.sessionMaxSeconds / 3600)),
  passwordMinLength: 12,
  maxLoginAttemptsPer15Minutes: env.admin.maxFailedLogins,
  enforceMfaForAdmins: false,
});

export async function getSecurityPolicy() {
  try {
    const settings = await (Setting as any).findOne({ key: "platform" }).lean();
    const stored = settings?.security || {};
    return {
      sessionHours:
        Number.isInteger(stored.sessionHours) && stored.sessionHours >= 1
          ? stored.sessionHours
          : DEFAULTS.sessionHours,
      passwordMinLength:
        Number.isInteger(stored.passwordMinLength) && stored.passwordMinLength >= 12
          ? stored.passwordMinLength
          : DEFAULTS.passwordMinLength,
      maxLoginAttemptsPer15Minutes:
        Number.isInteger(stored.maxLoginAttemptsPer15Minutes) &&
        stored.maxLoginAttemptsPer15Minutes >= 1
          ? stored.maxLoginAttemptsPer15Minutes
          : DEFAULTS.maxLoginAttemptsPer15Minutes,
      enforceMfaForAdmins: stored.enforceMfaForAdmins === true,
    };
  } catch {
    return { ...DEFAULTS };
  }
}
