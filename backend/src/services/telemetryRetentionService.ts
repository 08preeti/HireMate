import JarvisEvent from "../models/JarvisEvent.js";
import Setting from "../models/Setting.js";

export const DEFAULT_RETENTION_DAYS = 90;
const MIN_DAYS = 30;
const MAX_DAYS = 730;
const DAY_MS = 24 * 60 * 60 * 1000;
const DELETE_BATCH = 5000;

/**
 * Retention comes from Setting.jarvis.analyticsRetentionDays, which an admin can
 * change at any time. A TTL index is fixed when the index is built, so it cannot
 * follow that setting; a periodic cleanup can.
 */
export async function getJarvisRetentionDays() {
  try {
    const settings = await (Setting as any).findOne({ key: "platform" }).select("jarvis.analyticsRetentionDays").lean();
    const days = Number(settings?.jarvis?.analyticsRetentionDays);
    if (Number.isInteger(days) && days >= MIN_DAYS && days <= MAX_DAYS) return days;
  } catch (err) {
    console.error("[retention] could not read settings, using default:", err.message);
  }
  return DEFAULT_RETENTION_DAYS;
}

/** Deletes JarvisEvent rows older than the retention window, in batches. */
export async function purgeExpiredJarvisEvents({ now = new Date() } = {}) {
  const retentionDays = await getJarvisRetentionDays();
  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS);
  let deleted = 0;
  for (;;) {
    const batch = await (JarvisEvent as any).find({ occurredAt: { $lt: cutoff } })
      .select("_id")
      .limit(DELETE_BATCH)
      .lean();
    if (!batch.length) break;
    const result = await JarvisEvent.deleteMany({ _id: { $in: batch.map((row) => row._id) } });
    deleted += result.deletedCount ?? 0;
    if (batch.length < DELETE_BATCH) break;
  }
  return { deleted, retentionDays, cutoff };
}
