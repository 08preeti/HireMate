import Setting from "../models/Setting.js";

/**
 * Admin Settings → Moderation → "Auto-approve jobs".
 * true (default, also when no settings document exists yet) = new jobs go live
 * immediately, exactly as before. false = new jobs start as "pending" and wait
 * in the admin Jobs pending queue. Errors are not swallowed: if the setting
 * cannot be read, posting fails instead of publishing a job nobody reviewed.
 */
export async function autoApproveJobsEnabled() {
  const settings = await (Setting as any).findOne({ key: "platform" })
    .select("moderation.autoApproveJobs")
    .lean();
  return settings?.moderation?.autoApproveJobs !== false;
}
