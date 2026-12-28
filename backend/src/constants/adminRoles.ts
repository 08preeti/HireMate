export const ADMIN_ACCOUNT_TYPES = Object.freeze({
  SUPER_ADMIN: "super_admin",
  STAFF_ADMIN: "staff_admin",
});

export const ADMIN_STATUS = Object.freeze({
  ACTIVE: "active",
  DISABLED: "disabled",
});

export const ADMIN_PERMISSIONS = Object.freeze({
  DASHBOARD_VIEW: "dashboard.view",
  ADMINS_MANAGE: "admins.manage",
  USERS_VIEW: "users.view",
  USERS_MANAGE: "users.manage",

  USERS_EXPORT: "users.export",
  JOBS_VIEW: "jobs.view",
  JOBS_MANAGE: "jobs.manage",
  JOBS_EXPORT: "jobs.export",
  APPLICATIONS_VIEW: "applications.view",
  WORK_VIEW: "work.view",
  REPORTS_MANAGE: "reports.manage",
  ANNOUNCEMENTS_MANAGE: "announcements.manage",
  ANALYTICS_VIEW: "analytics.view",
  JARVIS_VIEW: "jarvis.view",
  SETTINGS_MANAGE: "settings.manage",
  AUDIT_VIEW: "audit.view",
});

export const ALL_ADMIN_PERMISSIONS = Object.freeze(
  Object.values(ADMIN_PERMISSIONS),
);
export const ADMIN_ROLE_PRESETS = Object.freeze({
  moderator: Object.freeze([ADMIN_PERMISSIONS.REPORTS_MANAGE]),
  admin: Object.freeze([
    ADMIN_PERMISSIONS.REPORTS_MANAGE,
    ADMIN_PERMISSIONS.USERS_MANAGE,
    ADMIN_PERMISSIONS.JOBS_MANAGE,
  ]),
});

export const resolvePresetPermissions = (preset) => {
  if (!preset || typeof preset !== "string") return null;
  const list = ADMIN_ROLE_PRESETS[preset.toLowerCase()];
  return list ? [...list] : null;
};

export const hasAdminPermission = (admin, permission) =>
  !!admin &&
  admin.status === ADMIN_STATUS.ACTIVE &&
  (admin.accountType === ADMIN_ACCOUNT_TYPES.SUPER_ADMIN ||
    (Array.isArray(admin.permissions) &&
      admin.permissions.includes(permission)));

export const effectivePermissions = (admin) =>
  admin.accountType === ADMIN_ACCOUNT_TYPES.SUPER_ADMIN
    ? [...ALL_ADMIN_PERMISSIONS]
    : [...(admin.permissions || [])];
