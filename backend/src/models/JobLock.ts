import mongoose from "mongoose";

/**
 * One document per background job (`name` is unique). An instance owns a job
 * while `lockedUntil` is in the future; the lease is taken with a single atomic
 * findOneAndUpdate, so only one instance can run a job at a time.
 */
const jobLockSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, maxlength: 80 },
    lockedBy: { type: String, default: "" },
    lockedUntil: { type: Date, default: null },
    lastRunAt: Date,
    lastError: { type: String, default: "", maxlength: 300 },
  },
  { timestamps: true },
);

export default (mongoose.models.JobLock as mongoose.Model<any>) || mongoose.model("JobLock", jobLockSchema);
