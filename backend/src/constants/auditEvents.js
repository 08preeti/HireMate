// Audit event types and the read/export events recorded by the Admin portal.
//   action  – something was changed (the default; every pre-existing log entry)
//   view    – an administrator read sensitive data (detail pages, dashboards, the audit log itself)
//   export  – data left the system as a download
// Keeping views and exports as their own types lets the audit viewer filter out read noise.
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

// Repeated reads of the same thing inside this window are logged once (dashboards refresh, people
// page through the audit log). The first access in each window is always recorded.
export const VIEW_DEDUPE_MS = Object.freeze({
  detail: 60_000,
  overview: 5 * 60_000,
});
