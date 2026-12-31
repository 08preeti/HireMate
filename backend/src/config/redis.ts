import { Redis } from "ioredis";

let client: Redis | null = null;
let subscriber: Redis | null = null;
let disabledLogged = false;
const handlers = new Map<string, Set<(message: string) => void>>();
const subscribedChannels = new Set<string>();

export const isRedisConfigured = () => Boolean(process.env.REDIS_URL?.trim());

function logErrorOnce(label: string, err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  if (!disabledLogged) {
    disabledLogged = true;
    console.warn(`[redis] ${label}: ${msg} (falling back to local memory)`);
  }
}

export function getRedisClient(): Redis | null {
  const url = process.env.REDIS_URL?.trim();
  if (!url || process.env.NODE_ENV === "test") return null;
  if (!client) {
    client = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy: (times) => Math.min(times * 500, 10_000),
    });
    client.on("error", (err) => logErrorOnce("client error", err));
    client.on("ready", () => {
      disabledLogged = false;
    });
    void client.connect().catch((err) => logErrorOnce("connect failed", err));
  }
  return client.status === "ready" ? client : null;
}

export function getRedisSubscriber(): Redis | null {
  const url = process.env.REDIS_URL?.trim();
  if (!url || process.env.NODE_ENV === "test") return null;
  if (!subscriber) {
    subscriber = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy: (times) => Math.min(times * 500, 10_000),
    });
    subscriber.on("error", (err) => logErrorOnce("subscriber error", err));
    subscriber.on("message", (channel, message) => {
      const fns = handlers.get(channel);
      if (!fns) return;
      for (const fn of fns) {
        try {
          fn(message);
        } catch (err) {
          console.error("[redis] subscriber handler error:", err);
        }
      }
    });
    void subscriber.connect().catch((err) => logErrorOnce("sub connect failed", err));
  }
  return subscriber;
}

export async function publishEvent(channel: string, payload: unknown): Promise<boolean> {
  const r = getRedisClient();
  if (!r) return false;
  try {
    await r.publish(channel, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function subscribeEvent(channel: string, fn: (message: string) => void): () => void {
  const sub = getRedisSubscriber();
  let set = handlers.get(channel);
  if (!set) {
    set = new Set();
    handlers.set(channel, set);
  }
  set.add(fn);
  if (sub && !subscribedChannels.has(channel)) {
    subscribedChannels.add(channel);
    void sub.subscribe(channel).catch(() => {
      subscribedChannels.delete(channel);
    });
  }
  return () => {
    const s = handlers.get(channel);
    if (!s) return;
    s.delete(fn);
    if (!s.size) handlers.delete(channel);
  };
}

export async function pingRedis(): Promise<{ configured: boolean; ok: boolean }> {
  if (!isRedisConfigured()) return { configured: false, ok: false };
  const r = getRedisClient();
  if (!r) return { configured: true, ok: false };
  try {
    const pong = await r.ping();
    return { configured: true, ok: pong === "PONG" };
  } catch {
    return { configured: true, ok: false };
  }
}

export async function closeRedis(): Promise<void> {
  const tasks: Promise<unknown>[] = [];
  if (client) {
    const c = client;
    client = null;
    tasks.push(c.quit().catch(() => c.disconnect()));
  }
  if (subscriber) {
    const s = subscriber;
    subscriber = null;
    subscribedChannels.clear();
    handlers.clear();
    tasks.push(s.quit().catch(() => s.disconnect()));
  }
  await Promise.all(tasks);
}
