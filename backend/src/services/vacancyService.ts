import mongoose from "mongoose";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import { HttpError } from "../utils/httpError.js";
import { assertJobApproved } from "../utils/jobModeration.js";

export const RESERVING_STATUSES = [
  "accepted",
  "confirmed",
  "on_the_way",
  "arrived",
  "completed",
];

const vacanciesOf = (job) =>
  Number.isInteger(job.vacancies) && job.vacancies > 0 ? job.vacancies : 1;

export const hasFreeVacancy = {
  $lt: [{ $ifNull: ["$filledPositions", 0] }, { $ifNull: ["$vacancies", 1] }],
};

export async function ensureCounter(jobId, session?: any) {
  const legacy = await Job.exists({
    _id: jobId,
    $or: [
      { filledPositions: { $exists: false } },
      { vacancies: { $exists: false } },
    ],
  }).session(session);
  if (!legacy) return;

  const needsCounter = await Job.exists({
    _id: jobId,
    filledPositions: { $exists: false },
  }).session(session);
  if (needsCounter) {
    const held = await Application.countDocuments({
      job: jobId,
      status: { $in: RESERVING_STATUSES },
    }).session(session);
    await Job.updateOne(
      { _id: jobId, filledPositions: { $exists: false } },
      { $set: { filledPositions: held } },
      { session },
    );
  }
  await Job.updateOne(
    { _id: jobId, vacancies: { $exists: false } },
    { $set: { vacancies: 1 } },
    { session },
  );
}

let transactionsOk; // undefined = not checked yet

async function transactionsSupported() {
  if (process.env.VACANCY_TRANSACTIONS === "off") return false;
  if (transactionsOk !== undefined) return transactionsOk;
  try {
    const info = await mongoose.connection.db.admin().command({ hello: 1 });
    transactionsOk = !!(info.setName || info.msg === "isdbgrid");
  } catch {
    transactionsOk = false;
  }
  return transactionsOk;
}

const isTransactionUnsupported = (err) =>
  err?.code === 20 ||
  /Transaction numbers are only allowed|replica set member or mongos/i.test(
    err?.message || "",
  );

export async function runAtomic(work) {
  if (await transactionsSupported()) {
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        result = await work(session, () => {});
      });
      return result;
    } catch (err) {
      if (!isTransactionUnsupported(err)) throw err;
      transactionsOk = false;
    } finally {
      await session.endSession();
    }
  }

  const undo = [];
  try {
    return await work(null, (fn) => undo.push(fn));
  } catch (err) {
    for (const fn of undo.reverse()) {
      try {
        await fn();
      } catch (undoErr) {
        console.error(
          "⚠️ Vacancy compensation failed — run reconcileVacancies(jobId):",
          undoErr,
        );
      }
    }
    throw err;
  }
}

export async function healJobStatus(jobId, session = null) {
  const res = await Job.updateOne(
    { _id: jobId, status: "filled", $expr: hasFreeVacancy },
    { $set: { status: "active" } },
    { session },
  );
  return res.modifiedCount > 0;
}

export async function fillIfFull(jobId, session = null) {
  const res = await Job.updateOne(
    { _id: jobId, status: "active", $expr: { $not: [hasFreeVacancy] } },
    { $set: { status: "filled" } },
    { session },
  );
  return res.modifiedCount > 0;
}

export function withVacancyCounts(job) {
  if (!job) return job;
  const plain =
    typeof job.toObject === "function" ? job.toObject() : { ...job };
  const total = vacanciesOf(plain);
  const filled = Math.min(
    Number.isInteger(plain.filledPositions) ? plain.filledPositions : 0,
    total,
  );
  return {
    ...plain,
    vacancies: total,
    filledPositions: filled,
    availablePositions: Math.max(0, total - filled),
  };
}

export async function withVacancyCountsFor(jobs) {
  const plains = jobs.map((job) =>
    typeof job.toObject === "function" ? job.toObject() : { ...job },
  );
  // Legacy jobs carry no counter: count all of them in ONE query instead of one query each.
  const missing = plains.filter((p) => !Number.isInteger(p.filledPositions));
  if (missing.length) {
    const ids = [...new Set<string>(missing.map((p) => String(p._id)))].map(
      (id: string) => new mongoose.Types.ObjectId(id),
    );
    const rows = await Application.aggregate([
      { $match: { job: { $in: ids }, status: { $in: RESERVING_STATUSES } } },
      { $group: { _id: "$job", n: { $sum: 1 } } },
    ]);
    const held = new Map(rows.map((r) => [String(r._id), r.n]));
    for (const p of missing) p.filledPositions = held.get(String(p._id)) || 0;
  }
  return plains.map(withVacancyCounts);
}

export function assertJobOpen(job) {
  assertJobApproved(job); // moderation first: a hidden job is "not available", whatever its lifecycle
  if (job.status !== "active") {
    throw new HttpError(
      409,
      job.status === "filled"
        ? "All vacancies for this job are filled"
        : "This job is no longer accepting applications",
    );
  }
  const filled = Number.isInteger(job.filledPositions)
    ? job.filledPositions
    : 0;
  if (filled >= vacanciesOf(job))
    throw new HttpError(409, "All vacancies for this job are filled");
}

export async function reserveVacancy(jobId, session = null) {
  await ensureCounter(jobId, session);
  await healJobStatus(jobId, session);
  const job = await Job.findOneAndUpdate(
    { _id: jobId, status: "active", $expr: hasFreeVacancy },
    [
      {
        $set: {
          filledPositions: { $add: [{ $ifNull: ["$filledPositions", 0] }, 1] },
        },
      },
      {
        $set: {
          status: {
            $cond: [
              { $gte: ["$filledPositions", { $ifNull: ["$vacancies", 1] }] },
              "filled",
              "$status",
            ],
          },
        },
      },
    ],
    { new: true, session, updatePipeline: true },
  );
  if (!job) {
    const current = await Job.findById(jobId).select("status").session(session);
    if (!current) throw new HttpError(404, "Job not found");
    throw new HttpError(
      409,
      current.status === "active" || current.status === "filled"
        ? "All vacancies for this job are already filled"
        : "This job is closed, so applications cannot be accepted",
    );
  }
  return job;
}

export async function releaseVacancy(jobId, session = null) {
  await ensureCounter(jobId, session);
  return Job.findOneAndUpdate(
    { _id: jobId, filledPositions: { $gt: 0 } },
    [
      { $set: { filledPositions: { $subtract: ["$filledPositions", 1] } } },
      {
        $set: {
          status: {
            $cond: [
              {
                $and: [
                  { $eq: ["$status", "filled"] },
                  { $lt: ["$filledPositions", { $ifNull: ["$vacancies", 1] }] },
                ],
              },
              "active",
              "$status",
            ],
          },
        },
      },
    ],
    { new: true, session, updatePipeline: true },
  );
}

export async function reconcileVacancies(jobId) {
  const held = await Application.countDocuments({
    job: jobId,
    status: { $in: RESERVING_STATUSES },
  });
  await Job.updateOne({ _id: jobId }, { $set: { filledPositions: held } });
  await Job.updateOne(
    {
      _id: jobId,
      status: "active",
      $expr: { $gte: ["$filledPositions", { $ifNull: ["$vacancies", 1] }] },
    },
    { $set: { status: "filled" } },
  );
  await healJobStatus(jobId);
}

export const isValidId = (id) => mongoose.isValidObjectId(id);
