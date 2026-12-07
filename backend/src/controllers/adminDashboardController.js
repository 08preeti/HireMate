import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import { sendError } from "../utils/httpError.js";
import { getDashboardOverview } from "../services/adminDashboardService.js";

// Read-only platform totals for the dashboard shell.
export async function summary(req, res) {
  try {
    const [workers, employers, jobs, applications] = await Promise.all([
      Worker.estimatedDocumentCount(),
      Employer.estimatedDocumentCount(),
      Job.estimatedDocumentCount(),
      Application.estimatedDocumentCount(),
    ]);
    res.json({ totals: { workers, employers, jobs, applications }, generatedAt: new Date() });
  } catch (err) {
    sendError(res, err, "Could not load the dashboard summary");
  }
}

// Full dashboard payload: totals, work counts and the most recent records.
export async function overview(req, res) {
  try {
    res.json(await getDashboardOverview());
  } catch (err) {
    sendError(res, err, "Could not load the dashboard");
  }
}
