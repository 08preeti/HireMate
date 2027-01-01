import test from "node:test";
import assert from "node:assert/strict";
import { CircuitBreaker, CircuitOpenError } from "../src/utils/circuitBreaker.js";
import {
  cacheGet,
  cacheSet,
  cacheDel,
  cacheDelPrefix,
  cacheGetOrSet,
  clearLocalCache,
} from "../src/utils/cache.js";
import {
  parseTraceparent,
  createTraceContext,
  formatTraceparent,
} from "../src/config/telemetry.js";
import { idempotency } from "../src/middleware/idempotency.js";
import { backoffDelayMs, enqueueJob, registerJobHandler } from "../src/services/jobQueue.js";
import { HybridRateLimitStore } from "../src/middleware/redisRateLimitStore.js";
import { prometheusMetrics, record } from "../src/middleware/requestLogger.js";

test("CircuitBreaker opens on threshold, short-circuits, half-opens and recovers", async () => {
  const cb = new CircuitBreaker("test-svc", {
    failureThreshold: 2,
    resetTimeoutMs: 40,
    successThreshold: 2,
  });
  assert.equal(cb.getState(), "closed");

  await assert.rejects(() => cb.exec(() => Promise.reject(new Error("boom"))));
  assert.equal(cb.getState(), "closed");

  await assert.rejects(() => cb.exec(() => Promise.reject(new Error("boom"))));
  assert.equal(cb.getState(), "open");

  await assert.rejects(
    () => cb.exec(() => Promise.resolve("ok")),
    (err) => err instanceof CircuitOpenError,
  );

  await new Promise((r) => setTimeout(r, 55));
  assert.equal(cb.getState(), "half_open");

  assert.equal(await cb.exec(() => Promise.resolve("ok1")), "ok1");
  assert.equal(cb.getState(), "half_open");
  assert.equal(await cb.exec(() => Promise.resolve("ok2")), "ok2");
  assert.equal(cb.getState(), "closed");
});

test("cache supports get/set/del/prefix/getOrSet and TTL expiry", async () => {
  clearLocalCache();
  await cacheSet("k:1", { a: 1 }, 5_000);
  await cacheSet("k:2", { b: 2 }, 5_000);
  await cacheSet("other:1", { c: 3 }, 5_000);
  assert.deepEqual(await cacheGet("k:1"), { a: 1 });

  await cacheDel("k:1");
  assert.equal(await cacheGet("k:1"), undefined);

  await cacheDelPrefix("k:");
  assert.equal(await cacheGet("k:2"), undefined);
  assert.deepEqual(await cacheGet("other:1"), { c: 3 });

  let calls = 0;
  const v1 = await cacheGetOrSet("loader:1", 5_000, async () => ++calls);
  const v2 = await cacheGetOrSet("loader:1", 5_000, async () => ++calls);
  assert.equal(v1, 1);
  assert.equal(v2, 1);
  assert.equal(calls, 1);

  await cacheSet("short", "x", 25);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(await cacheGet("short"), undefined);
  clearLocalCache();
});

test("telemetry parses and formats W3C traceparent headers", () => {
  const ctx = createTraceContext();
  const header = formatTraceparent(ctx);
  const child = parseTraceparent(header);
  assert.ok(child);
  assert.equal(child.traceId, ctx.traceId);
  assert.equal(child.parentSpanId, ctx.spanId);
  assert.notEqual(child.spanId, ctx.spanId);
  assert.equal(parseTraceparent("bad-header"), null);
});

function fakeRes() {
  const headers: Record<string, string> = {};
  const listeners = new Map<string, () => void>();
  const res: any = {
    statusCode: 200,
    body: undefined,
    writableEnded: false,
    setHeader(k: string, v: string) {
      headers[k] = v;
    },
    getHeader(k: string) {
      return headers[k];
    },
    status(c: number) {
      res.statusCode = c;
      return res;
    },
    json(b: unknown) {
      res.body = b;
      res.writableEnded = true;
      return res;
    },
    on(ev: string, fn: () => void) {
      listeners.set(ev, fn);
    },
    headers,
  };
  return res;
}

test("idempotency middleware replays responses and rejects payload mismatch", async () => {
  clearLocalCache();
  const mw = idempotency({ ttlMs: 5_000 });

  // Invalid key
  const badRes = fakeRes();
  await mw(
    { headers: { "idempotency-key": "x" }, method: "POST", baseUrl: "/api", path: "/jobs", body: {}, ip: "1.1.1.1" } as any,
    badRes,
    () => {},
  );
  assert.equal(badRes.statusCode, 400);

  // First request completes and caches
  const req1: any = {
    headers: { "idempotency-key": "key-12345678" },
    method: "POST",
    baseUrl: "/api",
    path: "/jobs",
    body: { title: "Mason" },
    auth: { role: "employer", id: "e1" },
  };
  const res1 = fakeRes();
  await mw(req1, res1, () => {
    res1.status(201).json({ id: "job-1" });
  });
  assert.equal(res1.statusCode, 201);

  // Replay returns identical response with Idempotency-Replayed: true
  const res2 = fakeRes();
  let nextCalled = false;
  await mw(req1, res2, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(res2.statusCode, 201);
  assert.deepEqual(res2.body, { id: "job-1" });
  assert.equal(res2.headers["Idempotency-Replayed"], "true");

  // Same key with different body returns 409
  const res3 = fakeRes();
  await mw({ ...req1, body: { title: "Plumber" } } as any, res3, () => {});
  assert.equal(res3.statusCode, 409);

  // 5xx releases key so retries proceed
  const reqErr: any = {
    headers: { "idempotency-key": "key-err-12345" },
    method: "POST",
    baseUrl: "/api",
    path: "/jobs",
    body: { title: "Retry" },
    auth: { role: "employer", id: "e2" },
  };
  const resErr = fakeRes();
  await mw(reqErr, resErr, () => {
    resErr.status(503).json({ message: "temp error" });
  });
  let retryNext = false;
  const resRetry = fakeRes();
  await mw(reqErr, resRetry, () => {
    retryNext = true;
    resRetry.status(201).json({ ok: true });
  });
  assert.equal(retryNext, true);
  assert.equal(resRetry.statusCode, 201);
  clearLocalCache();
});

test("jobQueue uses exponential backoff and runs inline when DB disconnected", async () => {
  assert.equal(backoffDelayMs(1), 2000);
  assert.equal(backoffDelayMs(2), 4000);
  assert.equal(backoffDelayMs(3), 8000);

  let received: unknown = null;
  registerJobHandler("test.echo", async (payload) => {
    received = payload;
  });
  const result = await enqueueJob("test.echo", { hello: "world" });
  assert.equal(result.queued, false);
  assert.deepEqual(received, { hello: "world" });
});

test("HybridRateLimitStore counts hits and resets keys", async () => {
  const store = new HybridRateLimitStore("test-rl:");
  store.init({ windowMs: 1_000 } as any);
  const r1 = await store.increment("u1");
  const r2 = await store.increment("u1");
  assert.equal(r1.totalHits, 1);
  assert.equal(r2.totalHits, 2);
  await store.decrement("u1");
  const r3 = await store.increment("u1");
  assert.equal(r3.totalHits, 2);
  await store.resetKey("u1");
  const r4 = await store.increment("u1");
  assert.equal(r4.totalHits, 1);
});

test("prometheusMetrics emits valid counter and p95 gauge lines", () => {
  record("GET /api/test-prom", 12, 200);
  record("GET /api/test-prom", 45, 500);
  const out = prometheusMetrics();
  assert.match(out, /# TYPE hiremate_http_requests_total counter/);
  assert.match(out, /hiremate_http_latency_ms\{route="GET \/api\/test-prom",quantile="0\.95"\} 45/);
  assert.match(out, /hiremate_http_errors_total\{route="GET \/api\/test-prom"\} 1/);
});
