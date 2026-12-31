import mongoose from "mongoose";
import Job from "../models/Job.js";
import { notifyMatchingWorkers } from "./notificationService.js";
import { registerJobHandler } from "./jobQueue.js";

export const JOB_TYPES = {
  NOTIFY_MATCHING_WORKERS: "notifications.job_match",
} as const;

let registered = false;

export function registerBackgroundJobHandlers() {
  if (registered) return;
  registered = true;

  registerJobHandler(JOB_TYPES.NOTIFY_MATCHING_WORKERS, async (payload) => {
    const job =
      payload?.jobId && mongoose.connection.readyState === 1
        ? await Job.findById(payload.jobId).lean()
        : payload?.job;
    if (!job) return;
    await notifyMatchingWorkers(job);
  });
}
