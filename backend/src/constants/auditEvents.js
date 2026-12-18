export const AUDIT_TYPES = Object.freeze({
  ACTION: "action",
  VIEW: "view",
  EXPORT: "export",
});
export const AUDIT_TYPE_LIST = Object.freeze(Object.values(AUDIT_TYPES));

export const AUDIT_EVENTS = Object.freeze({
  WORKER_VIEWED: {
    action: "worker.viewed",
    module: "workers",
    type: AUDIT_TYPES.VIEW,
  },
  EMPLOYER_VIEWED: {
    action: "employer.viewed",
    module: "employers",
    type: AUDIT_TYPES.VIEW,
  },
  APPLICATION_VIEWED: {
    action: "application.viewed",
    module: "applications",
    type: AUDIT_TYPES.VIEW,
  },
  DASHBOARD_VIEWED: {
    action: "dashboard.viewed",
    module: "dashboard",
    type: AUDIT_TYPES.VIEW,
  },
  ANALYTICS_VIEWED: {
    action: "analytics.viewed",
    module: "analytics",
    type: AUDIT_TYPES.VIEW,
  },
  JARVIS_VIEWED: {
    action: "jarvis.viewed",
    module: "jarvis",
    type: AUDIT_TYPES.VIEW,
  },
  AUDIT_VIEWED: {
    action: "audit.viewed",
    module: "audit",
    type: AUDIT_TYPES.VIEW,
  },
  AUDIT_RECORD_VIEWED: {
    action: "audit.record_viewed",
    module: "audit",
    type: AUDIT_TYPES.VIEW,
  },
  ANALYTICS_EXPORTED: {
    action: "analytics.exported",
    module: "analytics",
    type: AUDIT_TYPES.EXPORT,
  },
});
export const VIEW_DEDUPE_MS = Object.freeze({
  detail: 60_000,
  overview: 5 * 60_000,
});
