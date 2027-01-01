import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import BackgroundJob from "../models/BackgroundJob.js";

export type JobHandler = (payload: any, job: any) => Promise<void>;

const handlers = new Map<string, JobHandler>();
const WORKER_ID = `worker-${process.pid}-${randomUUID().slice(0, 8)}`;
const LEASE_MS = 60_000;
const BASE_BACKOFF_MS = 2_000;

export function registerJobHandler(type: string, handler: JobHandler): void {
  handlers.set(type, handler);
}

export async function enqueueJob(
  type: string,
  payload: unknown,
  opts: { dedupeKey?: string; delayMs?: number; maxAttempts?: number } = {},
): Promise<{ queued: boolean; id?: string }> {
  // Fallback inline execution when DB is disconnected (e.g. unit tests)
  if (mongoose.connection.readyState !== 1) {
    const handler = handlers.get(type);
    if (handler) {
      await handler(payload, { type, payload, attempts: 1 });
      return { queued: false };
    }
    return { queued: false };
  }
  const runAt = new Date(Date.now() + (opts.delayMs ?? 0));
  try {
    const doc: any = await (BackgroundJob as any).create({
      type,
      payload,
      status: "pending",
      maxAttempts: opts.maxAttempts ?? 3,
      runAt,
      ...(opts.dedupeKey ? { dedupeKey: opts.dedupeKey } : {}),
    });
    return { queued: true, id: String(doc._id) };
  } catch (err: any) {
    if (err?.code === 11000) return { queued: false };
    throw err;
  }
}

export function backoffDelayMs(attempts: number): number {
  return BASE_BACKOFF_MS * Math.pow(2, Math.max(0, attempts - 1));
}

export async function claimNextJob(workerId = WORKER_ID): Promise<any | null> {
  if (mongoose.connection.readyState !== 1) return null;
  const now = new Date();
  const types = [...handlers.keys()];
  if (!types.length) return null;
  return (BackgroundJob as any).findOneAndUpdate(
    {
      type: { $in: types },
      $or: [
        { status: "pending", runAt: { $lte: now } },
        { status: "processing", lockedUntil: { $lte: now } },
      ],
    },
    {
      $set: {
        status: "processing",
        lockedBy: workerId,
        lockedUntil: new Date(now.getTime() + LEASE_MS),
      },
      $inc: { attempts: 1 },
    },
    { sort: { runAt: 1, createdAt: 1 }, new: true },
  );
}

export async function processNextJob(workerId = WORKER_ID): Promise<boolean> {
  const job = await claimNextJob(workerId);
  if (!job) return false;
  const handler = handlers.get(job.type);
  if (!handler) {
    await (BackgroundJob as any).updateOne(
      { _id: job._id },
      { $set: { status: "failed", lastError: `No handler for ${job.type}`, lockedBy: null, lockedUntil: null } },
    );
    return true;
  }
  try {
    await handler(job.payload, job);
    await (BackgroundJob as any).updateOne(
      { _id: job._id },
      {
        $set: {
          status: "completed",
          completedAt: new Date(),
          lockedBy: null,
          lockedUntil: null,
          lastError: "",
        },
      },
    );
  } catch (err: any) {
    const msg = String(err?.message || err).slice(0, 500);
    const dead = job.attempts >= job.maxAttempts;
    await (BackgroundJob as any).updateOne(
      { _id: job._id },
      {
        $set: {
          status: dead ? "failed" : "pending",
          lastError: msg,
          lockedBy: null,
          lockedUntil: null,
          ...(!dead && { runAt: new Date(Date.now() + backoffDelayMs(job.attempts)) }),
        },
      },
    );
  }
  return true;
}

export async function queueStats() {
  if (mongoose.connection.readyState !== 1) return { pending: 0, processing: 0, completed: 0, failed: 0 };
  const rows = await (BackgroundJob as any).aggregate([
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  const out = { pending: 0, processing: 0, completed: 0, failed: 0 };
  for (const r of rows) {
    if (r._id in out) out[r._id as keyof typeof out] = r.count;
  }
  return out;
}

export function startJobWorker(opts: { pollMs?: number } = {}) {
  if (
    process.env.NODE_ENV === "test" ||
    Boolean(process.env.NODE_TEST_CONTEXT) ||
    process.env.JOB_QUEUE_ENABLED === "false"
  ) {
    return null;
  }
  const pollMs = opts.pollMs ?? 2_000;
  let stopped = false;
  let running: Promise<void> | null = null;
  const tick = async () => {
    if (stopped || running) return;
    running = (async () => {
      while (!stopped) {
        const worked = await processNextJob().catch(() => false);
        if (!worked) break;
      }
    })().finally(() => {
      running = null;
    });
    await running;
  };
  const timer = setInterval(() => void tick(), pollMs);
  timer.unref();
  void tick();
  return {
    stop: async () => {
      stopped = true;
      clearInterval(timer);
      if (running) await running;
    },
  };
}
