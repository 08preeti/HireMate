import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";

/**
 * One JSON log line per API request, plus in-memory latency samples for p95.
 * Logs the route PATTERN (/my-jobs/:phone), never the raw URL, so phone numbers, names and ids stay
 * out of the logs. Samples are per server process and reset on restart.
 */
const SAMPLES = 500;
const SLOW_MS = 1000;
const routes = new Map<
  string,
  { count: number; errors: number; ms: number[] }
>();

export function record(key: string, ms: number, status: number) {
  let row = routes.get(key);
  if (!row) routes.set(key, (row = { count: 0, errors: 0, ms: [] }));
  row.ms[row.count % SAMPLES] = ms;
  row.count += 1;
  if (status >= 500) row.errors += 1;
}

export function latencySnapshot() {
  return [...routes]
    .map(([route, row]) => {
      const sorted = [...row.ms].sort((a, b) => a - b);
      const at = (p: number) =>
        sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)];
      return {
        route,
        count: row.count,
        errors: row.errors,
        p50: at(0.5),
        p95: at(0.95),
      };
    })
    .sort((a, b) => b.p95 - a.p95);
}

export function prometheusMetrics(): string {
  const lines = [
    "# HELP hiremate_http_requests_total Total HTTP requests handled by route pattern",
    "# TYPE hiremate_http_requests_total counter",
    "# HELP hiremate_http_errors_total Total 5xx HTTP responses by route pattern",
    "# TYPE hiremate_http_errors_total counter",
    "# HELP hiremate_http_latency_ms HTTP request latency percentiles in milliseconds",
    "# TYPE hiremate_http_latency_ms gauge",
  ];
  for (const row of latencySnapshot()) {
    const label = row.route.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    lines.push(`hiremate_http_requests_total{route="${label}"} ${row.count}`);
    lines.push(`hiremate_http_errors_total{route="${label}"} ${row.errors}`);
    lines.push(`hiremate_http_latency_ms{route="${label}",quantile="0.5"} ${row.p50 ?? 0}`);
    lines.push(`hiremate_http_latency_ms{route="${label}",quantile="0.95"} ${row.p95 ?? 0}`);
  }
  return `${lines.join("\n")}\n`;
}

const QUIET_HEALTH_ROUTES = new Set([
  "/api/health",
  "/api/health/live",
  "/api/health/ready",
]);

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const started = process.hrtime.bigint();
  const given = String(req.headers["x-request-id"] || "");
  const requestId = /^[\w-]{8,64}$/.test(given) ? given : crypto.randomUUID();
  res.setHeader("X-Request-Id", requestId);

  res.on("finish", () => {
    // Long-lived streams would distort the latency figures.
    if (
      String(res.getHeader("content-type") || "").startsWith(
        "text/event-stream",
      )
    )
      return;
    const ms = Math.round(Number(process.hrtime.bigint() - started) / 1e5) / 10;
    const route = req.route
      ? `${req.baseUrl}${String(req.route.path)}`
      : "unmatched";
    record(`${req.method} ${route}`, ms, res.statusCode);
    if (process.env.NODE_ENV === "test") return;
    // Skip noisy routine health checks unless they fail or run slow.
    if (
      QUIET_HEALTH_ROUTES.has(route) &&
      res.statusCode < 400 &&
      ms < SLOW_MS
    )
      return;
    const level =
      res.statusCode >= 500 ? "error" : ms >= SLOW_MS ? "warn" : "info";
    const traceId = (req as any).trace?.traceId;
    console.log(
      JSON.stringify({
        time: new Date().toISOString(),
        level,
        requestId,
        ...(traceId && { traceId }),
        method: req.method,
        route,
        status: res.statusCode,
        ms,
      }),
    );
  });
  next();
}
