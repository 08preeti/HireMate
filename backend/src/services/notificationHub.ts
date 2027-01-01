import { publishEvent, subscribeEvent } from "../config/redis.js";

const MAX_PER_USER = 4;
const REDIS_CHANNEL = "hm:notifications";

const clients = new Map<string, Set<any>>();
let subscribed = false;

export const hubKey = (role, id) => `${role}:${id}`;

export function formatEvent({ event, data, id }) {
  return `${id ? `id: ${id}\n` : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function deliverLocal(key: string, event: string, data: unknown, id?: string) {
  const set = clients.get(key);
  if (!set) return 0;
  let delivered = 0;
  for (const client of [...set]) {
    try {
      client.send(event, data, id);
      delivered += 1;
    } catch {
      set.delete(client);
    }
  }
  if (!set.size && clients.get(key) === set) clients.delete(key);
  return delivered;
}

function ensureRedisSubscription() {
  if (subscribed) return;
  subscribed = true;
  subscribeEvent(REDIS_CHANNEL, (raw) => {
    try {
      const { key, event, data, id } = JSON.parse(raw);
      if (key && event) deliverLocal(key, event, data, id);
    } catch {
      // ignore malformed messages
    }
  });
}

export function subscribe(key, client) {
  ensureRedisSubscription();
  let set = clients.get(key);
  if (!set) {
    set = new Set();
    clients.set(key, set);
  }
  while (set.size >= MAX_PER_USER) {
    const oldest = set.values().next().value;
    set.delete(oldest);
    oldest.close();
  }
  set.add(client);
  return () => {
    set.delete(client);
    if (!set.size && clients.get(key) === set) clients.delete(key);
  };
}

export const hasSubscribers = (key) => clients.has(key);
export const connectionCount = (key) => clients.get(key)?.size ?? 0;

export function publish(key, event, data, id) {
  const delivered = deliverLocal(key, event, data, id);
  // Fan out to other replicas when Redis pub/sub is connected.
  void publishEvent(REDIS_CHANNEL, { key, event, data, id });
  return delivered;
}
