import Application from "../models/Application.js";
import Worker from "../models/Worker.js";
import { listEmployerJobs } from "./employerJobService.js";
import { getEmployerAccount } from "./employerApprovalService.js";

export async function getDashboard(employerId) {
  const [{ jobs, summary }, account] = await Promise.all([
    listEmployerJobs(employerId),
    getEmployerAccount(employerId),
  ]);
  return {
    account,
    totalJobs: summary.totalJobs,
    totalApplications: summary.totalApplications,
    jobs,
    stats: summary,
  };
}

export async function listWorkers() {
  const workers = await Worker.find({
    name: { $exists: true, $nin: [null, ""] },
  })
    .select("name skills location gender rating totalReviews createdAt")
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();

  const busyIds = new Set(
    (
      await Application.find({
        worker: { $in: workers.map((w) => w._id) },
        status: { $in: ["on_the_way", "arrived"] },
        isCompleted: { $ne: true },
      }).distinct("worker")
    ).map(String),
  );

  return {
    total: workers.length,
    workers: workers.map((w) => ({ ...w, busy: busyIds.has(String(w._id)) })),
  };
}
