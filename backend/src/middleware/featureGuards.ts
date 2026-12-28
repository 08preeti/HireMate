import { getJarvisAvailability } from "../services/platformSettings.js";

const off = (res, code, message) => res.status(503).json({ code, message });

/** JARVIS switched off in Admin Settings → every assistant endpoint is unavailable. */
export async function requireJarvisEnabled(req, res, next) {
  const { enabled } = await getJarvisAvailability();
  if (enabled) return next();
  return off(res, "JARVIS_DISABLED", "The assistant is currently turned off.");
}

/** JARVIS voice switched off (or JARVIS itself off) → speech endpoints are unavailable. */
export async function requireVoiceEnabled(req, res, next) {
  const { voiceEnabled } = await getJarvisAvailability();
  if (voiceEnabled) return next();
  return off(res, "JARVIS_VOICE_DISABLED", "Assistant voice is currently turned off.");
}
