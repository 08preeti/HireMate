import { randomUUID } from "node:crypto";
import { env } from "../config/env.js";
import JobLock from "../models/JobLock.js";
import { processDueAnnouncements } from "./adminPortalAnnouncementService.js";
import { purgeExpiredJarvisEvents } from "./telemetryRetentionService.js";
import { processExpiredSuspensions, processOverdueReportAlerts } from "./adminPortalReportService.js";
import { expireAllOverdueWorkerCredits } from "./workerCreditService.js";
import { expireOverdueEmployerSubscriptions } from "./employerSubscriptionService.js";
import { expireFeaturedJobs } from "./featuredJobService.js";

export const INSTANCE_ID = `${process.pid}-${randomUUID().slice(0, 8)}`;

/** Background jobs never start under the test runner or when explicitly turned off. */
export function isSchedulerDisabled() {
  return (
    env.nodeEnv === "test" ||
    process.env.NODE_ENV === "test" ||
    Boolean(process.env.NODE_TEST_CONTEXT) ||
    !env.scheduler.enabled
  );
}

let indexReady;

/**
 * Takes a time-limited lease on `name`. One atomic upsert: it only matches when
 * nobody holds the lease (or it expired). If another instance holds it, the upsert
 * collides with the unique `name` index (E11000) and we report "not acquired".
 */
export async function acquireLock(name, ttlMs, owner = INSTANCE_ID) {
  indexReady ??= JobLock.init().catch((err) => {
    indexReady = undefined;
    throw err;
  });
  await indexReady; // the unique index must exist or two upserts could both insert
  const now = new Date();
  try {
    const lock = await (JobLock as any).findOneAndUpdate(
      { name, $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] },
      { $set: { lockedBy: owner, lockedUntil: new Date(now.getTime() + ttlMs) } },
      { upsert: true, new: true },
    );
    return lock?.lockedBy === owner;
  } catch (err) {
    if (err?.code === 11000) return false;
    throw err;
  }
}

export async function releaseLock(name, { owner = INSTANCE_ID, error = "" } = {}) {
  await (JobLock as any).updateOne(
    { name, lockedBy: owner },
    { $set: { lockedUntil: new Date(), lastRunAt: new Date(), lastError: String(error).slice(0, 300) } },
  );
}

const dbLock = { acquire: acquireLock, release: releaseLock };

export function defaultJobs() {
  return [
    {
      name: "announcements.publish-due",
      intervalMs: env.scheduler.announcementIntervalMs,
      lockTtlMs: 5 * 60_000,
      run: async () => {
        const { published, failed } = await processDueAnnouncements();
        if (published || failed) console.log(`[scheduler] announcements: published=${published} failed=${failed}`);
      },
    },
    {
      name: "jarvis.purge-expired-events",
      intervalMs: env.scheduler.cleanupIntervalMs,
      lockTtlMs: 10 * 60_000,
      run: async () => {
        const { deleted, retentionDays } = await purgeExpiredJarvisEvents();
        if (deleted) console.log(`[scheduler] jarvis retention: deleted ${deleted} events older than ${retentionDays} days`);
      },
    },
    {
      name: "reports.overdue-alerts",
      intervalMs: 15 * 60_000,
      lockTtlMs: 5 * 60_000,
      run: async () => {
        const { alerted } = await processOverdueReportAlerts();
        if (alerted) console.log(`[scheduler] overdue reports: alerted ${alerted}`);
      },
    },
    {
      name: "accounts.restore-expired-suspensions",
      intervalMs: 15 * 60_000,
      lockTtlMs: 5 * 60_000,
      run: async () => {
        const { restored } = await processExpiredSuspensions();
        if (restored) console.log(`[scheduler] expired suspensions restored=${restored}`);
      },
    },
    {
      name: "monetization.expire-credits",
      intervalMs: 15 * 60_000,
      lockTtlMs: 5 * 60_000,
      run: async () => {
        const { processed } = await expireAllOverdueWorkerCredits();
        if (processed) console.log(`[scheduler] expired worker credit accounts=${processed}`);
      },
    },
    {
      name: "monetization.expire-subscriptions",
      intervalMs: 15 * 60_000,
      lockTtlMs: 5 * 60_000,
      run: async () => {
        const { downgraded } = await expireOverdueEmployerSubscriptions();
        if (downgraded) console.log(`[scheduler] expired employer subscriptions downgraded=${downgraded}`);
      },
    },
    {
      name: "monetization.expire-featured-jobs",
      intervalMs: 10 * 60_000,
      lockTtlMs: 5 * 60_000,
      run: async () => {
        const { clearedJobs } = await expireFeaturedJobs();
        if (clearedJobs) console.log(`[scheduler] expired featured jobs cleared=${clearedJobs}`);
      },
    },
  ];
}

/**
 * Builds a scheduler. `runJob` never throws: a failing job is logged and retried
 * on the next tick, so background work can never take the server down.
 */
export function createScheduler({
  jobs = defaultJobs(),
  lock = dbLock,
  owner = INSTANCE_ID,
  initialDelayMs = 5000,
  log = console,
} = {}) {
  const running = new Set(); // in-process guard against overlapping runs of one job
  const inFlight = new Set();
  const timers = [];
  let stopped = false;

  async function runJob(job) {
    if (stopped || running.has(job.name)) return "skipped";
    running.add(job.name);
    let acquired = false;
    let error = "";
    try {
      acquired = await lock.acquire(job.name, job.lockTtlMs, owner);
      if (!acquired) return "locked";
      await job.run();
      return "ok";
    } catch (err) {
      error = err?.message || String(err);
      log.error(`[scheduler] ${job.name} failed:`, error);
      return "failed";
    } finally {
      try {
        if (acquired) await lock.release(job.name, { owner, error });
      } catch (err) {
        log.error(`[scheduler] ${job.name} lock release failed:`, err?.message);
      }
      running.delete(job.name);
    }
  }

  const track = (job) => {
    const p = runJob(job).finally(() => inFlight.delete(p));
    inFlight.add(p);
    return p;
  };

  return {
    runJob,
    start() {
      for (const job of jobs) {
        timers.push(setInterval(() => track(job), job.intervalMs).unref());
        timers.push(setTimeout(() => track(job), initialDelayMs).unref());
      }
      log.log(`[scheduler] started (${jobs.map((j) => j.name).join(", ")}) as ${owner}`);
    },
    /** Stops new runs and waits for jobs already running. */
    async stop() {
      stopped = true;
      timers.forEach((t) => {
        clearInterval(t);
        clearTimeout(t);
      });
      await Promise.allSettled([...inFlight]);
    },
  };
}

/** Called from server.js only. Returns null when disabled (tests, SCHEDULER_ENABLED=false). */
export function startScheduler(options?: any) {
  if (isSchedulerDisabled()) return null;
  try {
    const scheduler = createScheduler(options);
    scheduler.start();
    return scheduler;
  } catch (err) {
    console.error("[scheduler] could not start, continuing without it:", err.message);
    return null;
  }
}
