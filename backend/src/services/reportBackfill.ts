import Report from "../models/Report.js";
import Job from "../models/Job.js";
import { dueAtFor } from "../utils/reportRules.js";

/**
 * Reports filed before the "reported account" link existed have no targetAccountType/Id, so they
 * never showed up under "Reports about me" or on the admin profile pages. This fills them in:
 *  - a worker / employer report -> that account;
 *  - a job report -> the employer who owns the job.
 * Safe to run on every start: it only touches reports that are still missing the link.
 */
export async function backfillReportTargets() {
  const missing = await (Report as any).find({
    targetAccountId: { $exists: false },
    type: { $ne: "appeal" },
    subjectId: { $exists: true },
  })
    .select("subjectType subjectId")
    .limit(5000)
    .lean();
  if (!missing.length) return 0;

  const jobIds = missing.filter((r) => r.subjectType === "job").map((r) => r.subjectId);
  const jobs = jobIds.length ? await Job.find({ _id: { $in: jobIds } }).select("employer").lean() : [];
  const ownerOfJob = new Map(jobs.map((j) => [String(j._id), j.employer]));

  const ops = [];
  for (const r of missing) {
    let type;
    let id;
    if (r.subjectType === "worker" || r.subjectType === "employer") {
      type = r.subjectType;
      id = r.subjectId;
    } else if (r.subjectType === "job") {
      type = "employer";
      id = ownerOfJob.get(String(r.subjectId));
    }
    if (type && id)
      ops.push({
        updateOne: {
          filter: { _id: r._id, targetAccountId: { $exists: false } },
          update: { $set: { targetAccountType: type, targetAccountId: id } },
        },
      });
  }
  if (!ops.length) return 0;
  const result = await (Report as any).bulkWrite(ops, { ordered: false });
  return result.modifiedCount ?? 0;
}

/**
 * Reports filed before review deadlines existed have no dueAt. This gives every still-open report
 * its deadline (from the day it was filed and its priority), so the "overdue" filter and flag treat
 * old and new reports the same way. Safe to run on every start: it only touches reports without one.
 */
export async function backfillReportDueDates() {
  const missing = await (Report as any).find({
    dueAt: { $exists: false },
    type: { $ne: "appeal" },
    status: { $in: ["open", "under_review"] },
  })
    .select("priority submittedAt createdAt")
    .limit(5000)
    .lean();
  if (!missing.length) return 0;

  const ops = missing.map((r) => ({
    updateOne: {
      filter: { _id: r._id, dueAt: { $exists: false } },
      update: { $set: { dueAt: dueAtFor(r.priority, r.submittedAt || r.createdAt || new Date()) } },
    },
  }));
  const result = await (Report as any).bulkWrite(ops, { ordered: false });
  return result.modifiedCount ?? 0;
}
