import {
  LOCATION_SHARING_STATUSES,
  STALE_AFTER_MS,
} from "../constants/locationRules.js";

export const isEligibleForSharing = (application) =>
  !!application &&
  application.isCompleted !== true &&
  LOCATION_SHARING_STATUSES.includes(application.status);

export function sharingStateOf(application) {
  if (!isEligibleForSharing(application)) return "ended";
  return application.locationConsent === true ? "active" : "not_enabled";
}

export const isStale = (updatedAt, now = Date.now()) =>
  !updatedAt || now - new Date(updatedAt).getTime() > STALE_AFTER_MS;

export function visibleLocation(application) {
  if (sharingStateOf(application) !== "active") return null;
  const point = application.liveLocation;
  if (!point || typeof point.lat !== "number" || typeof point.lng !== "number")
    return null;
  const start =
    point.start &&
    typeof point.start.lat === "number" &&
    typeof point.start.lng === "number"
      ? { lat: point.start.lat, lng: point.start.lng }
      : null;
  return {
    lat: point.lat,
    lng: point.lng,
    accuracy: point.accuracy ?? null,
    updatedAt: point.updatedAt,
    ...(start && { start }),
  };
}
