let emitter = null;

export const trackingRoom = (applicationId) => `tracking:${applicationId}`;

export function setTrackingEmitter(fn) {
  emitter = fn;
}

function publish(applicationId, event, payload) {
  if (!emitter) return;
  try {
    emitter(trackingRoom(applicationId), event, payload);
  } catch (err) {
    console.error("[tracking] could not publish:", err.message);
  }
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
