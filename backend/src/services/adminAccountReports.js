import Report from "../models/Report.js";

/**
 * Reports filed against a worker or employer (for a job report: against the job's owner).
 * Shown on the admin profile pages so a reviewer sees an account's report history at a glance.
 * Kept in its own file so the worker / employer services can use it without import cycles.
 */
export async function reportsAgainstAccount(type, id, limit = 10) {
  const filter = {
    type: { $ne: "appeal" },
    $or: [
      { targetAccountType: type, targetAccountId: id },
      // Reports saved before targetAccount existed: the subject itself is this account.
      { targetAccountId: { $exists: false }, subjectType: type, subjectId: id },
    ],
  };
  const [rows, total, open] = await Promise.all([
    Report.find(filter)
      .sort({ submittedAt: -1, _id: -1 })
      .limit(limit)
      .select("reference status category subjectType subjectLabel submittedAt priority")
      .lean(),
    Report.countDocuments(filter),
    Report.countDocuments({ ...filter, status: { $in: ["open", "under_review"] } }),
  ]);
  return {
    total,
    open,
    items: rows.map((r) => ({
      id: String(r._id),
      reference: r.reference,
      status: r.status,
      category: r.category,
      subjectType: r.subjectType,
      subjectLabel: r.subjectLabel || "",
      priority: r.priority,
      submittedAt: r.submittedAt,
    })),
  };
}
