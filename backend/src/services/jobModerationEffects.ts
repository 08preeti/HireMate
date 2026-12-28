import Application from "../models/Application.js";
import { publishChanged } from "./trackingHub.js";
import { releaseVacancy, runAtomic } from "./vacancyService.js";
import {
  notifyJobModerated,
  notifyJobUnavailable,
  notifyMatchingWorkers,
} from "./notificationService.js";

// What happens AFTER an admin changes a job's moderationStatus.
//
// Job LIFECYCLE (active / filled / closed / completed) is never touched here.
// Decision for workers who already applied when a job becomes rejected or
// suspended:
//   pending    -> declined   (same terminal state as an employer declining it)
//   accepted   -> cancelled  (offer not yet confirmed; its reserved vacancy is released)
//   confirmed / on_the_way / arrived -> LEFT AS IS, worker is notified
//   completed  -> left as is, not notified (finished work and ratings stay)
// Why: a worker who is already committed (maybe travelling) must not lose the
// booking silently or by a script; they are told clearly and can use the
// existing cancel flow. Nothing is revived if the job is later approved again;
// workers can simply apply again.

const REASON = "Job removed by HireMate moderation";
const entry = (event, note) => ({ event, by: "admin", at: new Date(), note });
const HIDING = ["rejected", "suspended"];

async function declinePending(job) {
  const done = [];
  const pending = await Application.find({ job: job._id, status: "pending" })
    .select("_id")
    .lean();
  for (const { _id } of pending) {
    const updated = await Application.findOneAndUpdate(
      { _id, status: "pending" },
      { $set: { status: "declined" }, $push: { timeline: entry("declined", REASON) } },
      { new: true },
    );
    if (updated) done.push(updated);
  }
  return done;
}

async function cancelOffers(job) {
  const done = [];
  const offers = await Application.find({ job: job._id, status: "accepted" })
    .select("_id")
    .lean();
  for (const { _id } of offers) {
    const ended = await runAtomic(async (session) => {
      const updated = await Application.findOneAndUpdate(
        { _id, status: "accepted" },
        {
          $set: {
            status: "cancelled",
            locationConsent: false,
            cancellationReason: REASON,
          },
          $unset: { liveLocation: "", locationConsentAt: "" },
          $push: { timeline: entry("cancelled", REASON) },
        },
        { new: true, session },
      );
      if (!updated) return null;
      await releaseVacancy(job._id, session);
      return updated;
    });
    if (ended) {
      publishChanged(ended._id);
      done.push(ended);
    }
  }
  return done;
}

async function committedWorkers(job) {
  return Application.find({
    job: job._id,
    status: { $in: ["confirmed", "on_the_way", "arrived"] },
  }).lean();
}

/**
 * @param job      the saved job (moderationStatus/Reason/At already updated)
 * @param previous moderationStatus before this change
 * @returns counts for the admin response and the audit trail
 */
export async function applyJobModerationEffects(job, previous) {
  const next = job.moderationStatus;
  const summary = { declined: 0, cancelled: 0, notifiedCommitted: 0 };
  try {
    const goesOffline = HIDING.includes(next);
    // A legacy job with no moderationStatus was already public.
    const wasPublic = !previous || previous === "approved";
    const comesOnline = next === "approved" && !wasPublic;

    if (goesOffline || comesOnline)
      await notifyJobModerated(job, ({ status: next, reason: job.moderationReason || "" } as any));

    if (goesOffline) {
      const declined = await declinePending(job);
      const cancelled = await cancelOffers(job);
      const committed = await committedWorkers(job);
      summary.declined = declined.length;
      summary.cancelled = cancelled.length;
      summary.notifiedCommitted = committed.length;
      await notifyJobUnavailable(job, next, [
        ...declined.map((application) => ({ application, outcome: "declined" })),
        ...cancelled.map((application) => ({ application, outcome: "cancelled" })),
        ...committed.map((application) => ({ application, outcome: "held" })),
      ]);
    }

    // A job held back as "pending" never told matching workers; do it on approval.
    // Not awaited (it scans workers) - same as createJob. Closed/filled jobs are not announced.
    if (comesOnline && job.status === "active") notifyMatchingWorkers(job);
  } catch (err) {
    // The decision is already saved and the job is hidden; never fail the admin's request half-way.
    console.error("[moderation] side effects failed:", err.stack || err.message);
  }
  return summary;
}
