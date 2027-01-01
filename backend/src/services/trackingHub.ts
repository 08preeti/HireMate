import { publishEvent, subscribeEvent } from "../config/redis.js";

const REDIS_CHANNEL = "hm:tracking";
let emitter: ((room: string, event: string, payload: unknown) => void) | null = null;
let subscribed = false;

export const trackingRoom = (applicationId) => `tracking:${applicationId}`;

export function setTrackingEmitter(fn) {
  emitter = fn;
  if (fn && !subscribed) {
    subscribed = true;
    subscribeEvent(REDIS_CHANNEL, (raw) => {
      try {
        const { room, event, payload } = JSON.parse(raw);
        if (room && event && emitter) emitter(room, event, payload);
      } catch {
        // ignore malformed messages
      }
    });
  }
}

function publish(applicationId, event, payload) {
  const room = trackingRoom(applicationId);
  if (emitter) {
    try {
      emitter(room, event, payload);
    } catch (err: any) {
      console.error("[tracking] could not publish:", err.message);
    }
  }
  void publishEvent(REDIS_CHANNEL, { room, event, payload });
}

export const publishLocation = (
  applicationId,
  location,
  serverTime = new Date(),
) =>
  publish(applicationId, "tracking:location", {
    applicationId: String(applicationId),
    location,
    serverTime: new Date(serverTime).toISOString(),
  });

export const publishChanged = (applicationId) =>
  publish(applicationId, "tracking:changed", {
    applicationId: String(applicationId),
  });
