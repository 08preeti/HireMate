import test from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://localhost:27017/unused";
process.env.JWT_SECRET ||= "test-secret";

const { createScheduler, startScheduler, isSchedulerDisabled } = await import(
  "../src/services/scheduler.js"
);

const silent = { log() {}, error() {} };
const memoryLock = () => {
  const held = new Set();
  return {
    held,
    acquire: async (name) => (held.has(name) ? false : (held.add(name), true)),
    release: async (name) => void held.delete(name),
  };
};

test("scheduler is off under the test runner and never starts timers", () => {
  assert.equal(isSchedulerDisabled(), true);
  assert.equal(startScheduler(), null);
});

test("a failing job is logged, does not throw, and releases its lock", async () => {
  const lock = memoryLock();
  const errors = [];
  const scheduler = createScheduler(({
    lock,
    log: { log() {}, error: (...a) => errors.push(a.join(" ")) },
    jobs: [],
  } as any));
  const result = await scheduler.runJob({
    name: "boom",
    lockTtlMs: 1000,
    run: async () => {
      throw new Error("kaboom");
    },
  });
  assert.equal(result, "failed");
  assert.match(errors[0], /boom failed.*kaboom/);
  assert.equal(lock.held.size, 0);
});

test("a job does not run when another instance holds the lock", async () => {
  const lock = memoryLock();
  lock.held.add("job");
  let ran = false;
  const scheduler = createScheduler(({ lock, log: silent, jobs: [] } as any));
  const result = await scheduler.runJob({ name: "job", lockTtlMs: 1000, run: async () => (ran = true) });
  assert.equal(result, "locked");
  assert.equal(ran, false);
});

test("the same job never overlaps inside one process", async () => {
  const lock = memoryLock();
  let concurrent = 0;
  let maxConcurrent = 0;
  const job = {
    name: "slow",
    lockTtlMs: 1000,
    run: async () => {
      concurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      await new Promise((r) => setTimeout(r, 30));
      concurrent -= 1;
    },
  };
  const scheduler = createScheduler(({ lock, log: silent, jobs: [] } as any));
  const results = await Promise.all([scheduler.runJob(job), scheduler.runJob(job), scheduler.runJob(job)]);
  assert.deepEqual(results.sort(), ["ok", "skipped", "skipped"]);
  assert.equal(maxConcurrent, 1);
});

test("start() runs jobs on a timer and stop() waits for them and halts", async () => {
  const lock = memoryLock();
  let runs = 0;
  const scheduler = createScheduler(({
    lock,
    log: silent,
    initialDelayMs: 5,
    jobs: [{ name: "tick", intervalMs: 20, lockTtlMs: 1000, run: async () => void (runs += 1) }],
  } as any));
  scheduler.start();
  await new Promise((r) => setTimeout(r, 90));
  await scheduler.stop();
  const after = runs;
  assert.ok(after >= 2, `expected several runs, got ${after}`);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(runs, after, "no runs after stop()");
});
