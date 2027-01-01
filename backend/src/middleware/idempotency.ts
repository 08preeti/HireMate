import crypto from "node:crypto";
import mongoose from "mongoose";
import type { Request, Response, NextFunction } from "express";
import IdempotencyKey from "../models/IdempotencyKey.js";
import { cacheGet, cacheSet, cacheDel } from "../utils/cache.js";

const TTL_MS = 24 * 60 * 60 * 1000;
const KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

interface StoredResponse {
  requestHash: string;
  state: "processing" | "completed";
  responseStatus: number;
  responseBody: unknown;
}

export function hashRequestPayload(body: unknown): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(body ?? {}))
    .digest("hex");
}

function scopeFor(req: Request): string {
  const auth = (req as any).auth;
  const actor = auth?.id ? `${auth.role || "user"}:${auth.id}` : req.ip || "anon";
  return `${actor}:${req.method}:${req.baseUrl}${req.path}`;
}

export function idempotency(options: { ttlMs?: number } = {}) {
  const ttlMs = options.ttlMs ?? TTL_MS;

  return async (req: Request, res: Response, next: NextFunction) => {
    const rawKey = req.headers["idempotency-key"];
    if (!rawKey) return next();
    const key = String(rawKey).trim();
    if (!KEY_RE.test(key)) {
      return res.status(400).json({
        message: "Invalid Idempotency-Key header (8-128 chars: letters, digits, . _ : -)",
      });
    }

    const scope = scopeFor(req);
    const cacheKey = `idem:${scope}:${key}`;
    const requestHash = hashRequestPayload(req.body);
    const dbReady = mongoose.connection.readyState === 1;

    // 1. Check cache fast path
    const cached = await cacheGet<StoredResponse>(cacheKey);
    if (cached) {
      if (cached.requestHash !== requestHash) {
        return res.status(409).json({
          message: "Idempotency-Key was already used with a different request payload.",
        });
      }
      if (cached.state === "processing") {
        return res.status(409).json({
          message: "A request with this Idempotency-Key is already in progress.",
        });
      }
      res.setHeader("Idempotency-Replayed", "true");
      return res.status(cached.responseStatus).json(cached.responseBody);
    }

    // 2. Claim key atomically in MongoDB when connected
    let dbDocId: unknown = null;
    if (dbReady) {
      try {
        const created: any = await (IdempotencyKey as any).create({
          key,
          scope,
          requestHash,
          state: "processing",
          expiresAt: new Date(Date.now() + ttlMs),
        });
        dbDocId = created._id;
      } catch (err: any) {
        if (err?.code === 11000) {
          const existing: any = await (IdempotencyKey as any)
            .findOne({ key, scope })
            .lean();
          if (existing) {
            if (existing.requestHash !== requestHash) {
              return res.status(409).json({
                message: "Idempotency-Key was already used with a different request payload.",
              });
            }
            if (existing.state === "completed") {
              res.setHeader("Idempotency-Replayed", "true");
              return res.status(existing.responseStatus).json(existing.responseBody);
            }
            return res.status(409).json({
              message: "A request with this Idempotency-Key is already in progress.",
            });
          }
        }
        return next(err);
      }
    }

    await cacheSet(
      cacheKey,
      { requestHash, state: "processing", responseStatus: 0, responseBody: null },
      60_000,
    );

    const origJson = res.json.bind(res);
    let saved = false;
    res.json = ((body: unknown) => {
      if (!saved) {
        saved = true;
        const status = res.statusCode || 200;
        if (status >= 200 && status < 500) {
          const entry: StoredResponse = {
            requestHash,
            state: "completed",
            responseStatus: status,
            responseBody: body,
          };
          void cacheSet(cacheKey, entry, ttlMs);
          if (dbReady && dbDocId) {
            void (IdempotencyKey as any)
              .updateOne(
                { _id: dbDocId },
                { $set: { state: "completed", responseStatus: status, responseBody: body } },
              )
              .catch(() => {});
          }
        } else {
          // 5xx responses release the key so the client can safely retry.
          void cacheDel(cacheKey);
          if (dbReady && dbDocId) {
            void (IdempotencyKey as any).deleteOne({ _id: dbDocId }).catch(() => {});
          }
        }
      }
      return origJson(body);
    }) as any;

    res.on("close", () => {
      if (!saved && !res.writableEnded) {
        void cacheDel(cacheKey);
        if (dbReady && dbDocId) {
          void (IdempotencyKey as any).deleteOne({ _id: dbDocId }).catch(() => {});
        }
      }
    });

    return next();
  };
}
