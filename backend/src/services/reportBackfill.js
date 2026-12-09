import Report from "../models/Report.js";
import Job from "../models/Job.js";

/**
 * Reports filed before the "reported account" link existed have no targetAccountType/Id, so they
 * never showed up under "Reports about me" or on the admin profile pages. This fills them in:
 *  - a worker / employer report -> that account;
 *  - a job report -> the employer who owns the job.
 * Safe to run on every start: it only touches reports that are still missing the link.
 */
export async function backfillReportTargets() {
  const missing = await Report.find({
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
  const result = await Report.bulkWrite(ops, { ordered: false });
  return result.modifiedCount ?? 0;
}
