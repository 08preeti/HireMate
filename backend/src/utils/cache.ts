import { getRedisClient } from "../config/redis.js";

interface Entry {
  value: string;
  expiresAt: number;
}

const DEFAULT_MAX_LOCAL = 1000;
const local = new Map<string, Entry>();

function evictExpired() {
  const now = Date.now();
  for (const [k, v] of local) {
    if (v.expiresAt <= now) local.delete(k);
  }
}

function setLocal(key: string, value: string, ttlMs: number, maxEntries = DEFAULT_MAX_LOCAL) {
  if (local.size >= maxEntries) {
    evictExpired();
    if (local.size >= maxEntries) {
      const oldest = local.keys().next().value;
      if (oldest !== undefined) local.delete(oldest);
    }
  }
  local.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export async function cacheGet<T = unknown>(key: string): Promise<T | undefined> {
  const redis = getRedisClient();
  if (redis) {
    try {
      const raw = await redis.get(key);
      if (raw !== null) return JSON.parse(raw) as T;
    } catch {
      // fall through to local memory
    }
  }
  const hit = local.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt <= Date.now()) {
    local.delete(key);
    return undefined;
  }
  try {
    return JSON.parse(hit.value) as T;
  } catch {
    local.delete(key);
    return undefined;
  }
}

export async function cacheSet(key: string, value: unknown, ttlMs: number): Promise<void> {
  if (ttlMs <= 0) return;
  const serialized = JSON.stringify(value);
  setLocal(key, serialized, ttlMs);
  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(key, serialized, "PX", Math.ceil(ttlMs));
    } catch {
      // keep local entry
    }
  }
}

export async function cacheDel(key: string): Promise<void> {
  local.delete(key);
  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.del(key);
    } catch {
      // ignore
    }
  }
}

export async function cacheDelPrefix(prefix: string): Promise<void> {
  for (const k of [...local.keys()]) {
    if (k.startsWith(prefix)) local.delete(k);
  }
  const redis = getRedisClient();
  if (!redis) return;
  try {
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(cursor, "MATCH", `${prefix}*`, "COUNT", 100);
      cursor = next;
      if (keys.length) await redis.del(...keys);
    } while (cursor !== "0");
  } catch {
    // ignore
  }
}

export async function cacheGetOrSet<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
): Promise<T> {
  const cached = await cacheGet<T>(key);
  if (cached !== undefined) return cached;
  const value = await loader();
  await cacheSet(key, value, ttlMs);
  return value;
}

export function clearLocalCache(prefix?: string): void {
  if (!prefix) {
    local.clear();
    return;
  }
  for (const k of [...local.keys()]) {
    if (k.startsWith(prefix)) local.delete(k);
  }
}
