import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";

process.env.NODE_ENV = "test";
process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/unused"; // never connected
process.env.JWT_SECRET ||= "performance-test-secret-performance-test";

const { default: app } = await import("../src/app.js");
const { env } = await import("../src/config/env.js");

function call(
  port: number,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: string,
) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders }>(
    (resolve, reject) => {
      const req = http.request(
        { host: "127.0.0.1", port, method, path, headers },
        (res) => {
          res.resume();
          res.on("end", () =>
            resolve({ status: res.statusCode!, headers: res.headers }),
          );
        },
      );
      req.on("error", reject);
      req.end(body);
    },
  );
}

test("HTTP layer: preflight caching, compression scope and large-body gating", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const port = (server.address() as any).port;
  const origin = env.corsOrigins[0];
  const json = { "content-type": "application/json" };
  const big = JSON.stringify({ x: "a".repeat(200_000) });

  const preflight = await call(port, "OPTIONS", "/api/jobs", {
    origin,
    "access-control-request-method": "GET",
  });
  assert.equal(preflight.headers["access-control-max-age"], "600");

  const small = await call(port, "GET", "/api/health", {
    "accept-encoding": "gzip",
  });
  assert.equal(
    small.headers["content-encoding"],
    undefined,
    "tiny responses stay uncompressed",
  );

  const anonymous = await call(port, "POST", "/api/reports", json, big);
  assert.equal(anonymous.status, 413);
  const forged = jwt.sign({ id: "x" }, "not-the-server-secret");
  const bad = await call(
    port,
    "POST",
    "/api/reports",
    { ...json, authorization: `Bearer ${forged}` },
    big,
  );
  assert.equal(bad.status, 413);

  // An expired but genuine token is still parsed, so the client gets 401 and signs out as before.
  const expired = jwt.sign({ id: "x", role: "worker", exp: 1 }, env.jwtSecret);
  const old = await call(
    port,
    "POST",
    "/api/reports",
    { ...json, authorization: `Bearer ${expired}` },
    big,
  );
  assert.equal(old.status, 401);
});
