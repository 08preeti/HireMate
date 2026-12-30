import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import zlib from "node:zlib";
import http from "node:http";
import compression from "compression";
import {
  requestLogger,
  latencySnapshot,
  record,
} from "../src/middleware/requestLogger.js";

test("p95 is computed per route", () => {
  for (let i = 1; i <= 100; i++) record("GET /p95", i, i === 100 ? 500 : 200);
  const row = latencySnapshot().find((r) => r.route === "GET /p95")!;
  assert.deepEqual([row.count, row.errors, row.p50, row.p95], [100, 1, 50, 95]);
});

test("logs the route pattern, echoes a safe request id and serves Brotli", async (t) => {
  const app = express();
  app.use(requestLogger, compression());
  app.get("/people/:phone", (_req, res) => res.json({ x: "a".repeat(5000) }));
  const server = app.listen(0);
  t.after(() => server.close());
  const res = await new Promise<{
    headers: http.IncomingHttpHeaders;
    body: Buffer;
  }>((resolve) => {
    const chunks: Buffer[] = [];
    http.get(
      {
        port: (server.address() as any).port,
        path: "/people/9000000000",
        headers: { "accept-encoding": "gzip, br", "x-request-id": "bad id!" },
      },
      (r) =>
        r
          .on("data", (d) => chunks.push(d))
          .on("end", () =>
            resolve({ headers: r.headers, body: Buffer.concat(chunks) }),
          ),
    );
  });
  assert.equal(res.headers["content-encoding"], "br");
  assert.ok(JSON.parse(zlib.brotliDecompressSync(res.body).toString()).x);
  assert.match(String(res.headers["x-request-id"]), /^[\w-]{36}$/);
  const routes = latencySnapshot().map((r) => r.route);
  assert.ok(routes.includes("GET /people/:phone"));
  assert.ok(!routes.join().includes("9000000000"));
});
