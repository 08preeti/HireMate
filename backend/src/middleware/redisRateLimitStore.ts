import type { Store, IncrementResponse, Options } from "express-rate-limit";
import { getRedisClient } from "../config/redis.js";

/**
 * Distributed express-rate-limit Store backed by Redis when ready.
 * Falls back cleanly to a bounded in-memory counter map when Redis is unset/unavailable.
 */
export class HybridRateLimitStore implements Store {
  readonly prefix: string;
  private windowMs = 60_000;
  private readonly memory = new Map<string, { totalHits: number; resetTime: number }>();

  constructor(prefix = "rl:") {
    this.prefix = prefix;
  }

  init(options: Options) {
    this.windowMs = options.windowMs;
  }

  async increment(key: string): Promise<IncrementResponse> {
    const redis = getRedisClient();
    const namespaced = `${this.prefix}${key}`;
    if (redis) {
      try {
        const count = await redis.incr(namespaced);
        if (count === 1) await redis.pexpire(namespaced, this.windowMs);
        const ttl = await redis.pttl(namespaced);
        return {
          totalHits: count,
          resetTime: new Date(Date.now() + (ttl > 0 ? ttl : this.windowMs)),
        };
      } catch {
        // fall through to local memory
      }
    }
    const now = Date.now();
    const hit = this.memory.get(namespaced);
    if (!hit || hit.resetTime <= now) {
      if (this.memory.size > 10_000) {
        for (const [k, v] of this.memory) {
          if (v.resetTime <= now) this.memory.delete(k);
        }
      }
      const entry = { totalHits: 1, resetTime: now + this.windowMs };
      this.memory.set(namespaced, entry);
      return { totalHits: 1, resetTime: new Date(entry.resetTime) };
    }
    hit.totalHits += 1;
    return { totalHits: hit.totalHits, resetTime: new Date(hit.resetTime) };
  }

  async decrement(key: string): Promise<void> {
    const redis = getRedisClient();
    const namespaced = `${this.prefix}${key}`;
    if (redis) {
      try {
        await redis.decr(namespaced);
        return;
      } catch {
        // fall through
      }
    }
    const hit = this.memory.get(namespaced);
    if (hit && hit.totalHits > 0) hit.totalHits -= 1;
  }

  async resetKey(key: string): Promise<void> {
    const redis = getRedisClient();
    const namespaced = `${this.prefix}${key}`;
    this.memory.delete(namespaced);
    if (redis) {
      try {
        await redis.del(namespaced);
      } catch {
        // ignore
      }
    }
  }
}
