import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";

export interface TraceContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
}

export interface SpanRecord {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  startTimeUnixNano: string;
  endTimeUnixNano: string;
  statusCode: number;
  attributes: Record<string, string | number | boolean>;
}

const TRACEPARENT_RE = /^00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/;
const MAX_PENDING_SPANS = 200;
const pendingSpans: SpanRecord[] = [];
let flushTimer: NodeJS.Timeout | null = null;

export function parseTraceparent(header?: string | null): TraceContext | null {
  if (!header) return null;
  const m = TRACEPARENT_RE.exec(header.trim().toLowerCase());
  if (!m) return null;
  return {
    traceId: m[1],
    parentSpanId: m[2],
    spanId: crypto.randomBytes(8).toString("hex"),
  };
}

export function createTraceContext(incoming?: string | null): TraceContext {
  return (
    parseTraceparent(incoming) ?? {
      traceId: crypto.randomBytes(16).toString("hex"),
      spanId: crypto.randomBytes(8).toString("hex"),
    }
  );
}

export function formatTraceparent(ctx: TraceContext): string {
  return `00-${ctx.traceId}-${ctx.spanId}-01`;
}

function nowUnixNano(): string {
  return (BigInt(Date.now()) * 1_000_000n).toString();
}

export async function flushSpans(): Promise<void> {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (!endpoint || !pendingSpans.length || process.env.NODE_ENV === "test") {
    if (!endpoint) pendingSpans.length = 0;
    return;
  }
  const batch = pendingSpans.splice(0, pendingSpans.length);
  const url = endpoint.endsWith("/v1/traces")
    ? endpoint
    : `${endpoint.replace(/\/$/, "")}/v1/traces`;
  const payload = {
    resourceSpans: [
      {
        resource: {
          attributes: [
            {
              key: "service.name",
              value: { stringValue: process.env.OTEL_SERVICE_NAME || "hiremate-backend" },
            },
          ],
        },
        scopeSpans: [
          {
            scope: { name: "hiremate-tracer", version: "1.0.0" },
            spans: batch.map((s) => ({
              traceId: s.traceId,
              spanId: s.spanId,
              ...(s.parentSpanId && { parentSpanId: s.parentSpanId }),
              name: s.name,
              kind: 2,
              startTimeUnixNano: s.startTimeUnixNano,
              endTimeUnixNano: s.endTimeUnixNano,
              attributes: Object.entries(s.attributes).map(([key, v]) => ({
                key,
                value:
                  typeof v === "number"
                    ? { doubleValue: v }
                    : typeof v === "boolean"
                      ? { boolValue: v }
                      : { stringValue: v },
              })),
              status: { code: s.statusCode >= 500 ? 2 : 1 },
            })),
          },
        ],
      },
    ],
  };
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // Telemetry export must never disrupt API traffic.
  }
}

export function recordSpan(span: SpanRecord): void {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim()) return;
  if (pendingSpans.length >= MAX_PENDING_SPANS) pendingSpans.shift();
  pendingSpans.push(span);
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flushSpans();
    }, 5_000);
    flushTimer.unref();
  }
}

export async function withSpan<T>(
  name: string,
  fn: (ctx: TraceContext) => Promise<T>,
  parent?: TraceContext,
  attributes: Record<string, string | number | boolean> = {},
): Promise<T> {
  const ctx: TraceContext = {
    traceId: parent?.traceId ?? crypto.randomBytes(16).toString("hex"),
    spanId: crypto.randomBytes(8).toString("hex"),
    ...(parent?.spanId && { parentSpanId: parent.spanId }),
  };
  const start = nowUnixNano();
  let statusCode = 200;
  try {
    return await fn(ctx);
  } catch (err) {
    statusCode = 500;
    throw err;
  } finally {
    recordSpan({
      traceId: ctx.traceId,
      spanId: ctx.spanId,
      parentSpanId: ctx.parentSpanId,
      name,
      startTimeUnixNano: start,
      endTimeUnixNano: nowUnixNano(),
      statusCode,
      attributes,
    });
  }
}

export function traceMiddleware(req: Request, res: Response, next: NextFunction) {
  const ctx = createTraceContext(req.headers.traceparent as string | undefined);
  (req as any).trace = ctx;
  res.setHeader("X-Trace-Id", ctx.traceId);
  res.setHeader("traceparent", formatTraceparent(ctx));
  const start = nowUnixNano();
  res.on("finish", () => {
    const route = req.route ? `${req.baseUrl}${String(req.route.path)}` : "unmatched";
    recordSpan({
      traceId: ctx.traceId,
      spanId: ctx.spanId,
      parentSpanId: ctx.parentSpanId,
      name: `${req.method} ${route}`,
      startTimeUnixNano: start,
      endTimeUnixNano: nowUnixNano(),
      statusCode: res.statusCode,
      attributes: {
        "http.method": req.method,
        "http.route": route,
        "http.status_code": res.statusCode,
      },
    });
  });
  next();
}
