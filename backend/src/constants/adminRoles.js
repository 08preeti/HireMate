// Admin account model constants. Kept separate from constants/roles.js so the
// Worker / Employer role checks can never be satisfied by an Admin value.
export const ADMIN_ACCOUNT_TYPES = Object.freeze({
  SUPER_ADMIN: "super_admin",
  STAFF_ADMIN: "staff_admin",
});

export const ADMIN_STATUS = Object.freeze({
  ACTIVE: "active",
  DISABLED: "disabled",
});

// Permission catalogue. The Super Admin implicitly holds every permission;
// Staff Admins only hold what the Super Admin grants (Phase 2).
export const ADMIN_PERMISSIONS = Object.freeze({
  DASHBOARD_VIEW: "dashboard.view",
  ADMINS_MANAGE: "admins.manage",
  USERS_VIEW: "users.view",
  USERS_MANAGE: "users.manage",
  // Part 8: exporting personal data is a separate, explicit grant (viewing a list is not enough).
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

// Permission presets for creating/editing Staff Admin accounts.
// Still permission-based underneath: no new role system is introduced.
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
    (Array.isArray(admin.permissions) && admin.permissions.includes(permission)));

export const effectivePermissions = (admin) =>
  admin.accountType === ADMIN_ACCOUNT_TYPES.SUPER_ADMIN
    ? [...ALL_ADMIN_PERMISSIONS]
    : [...(admin.permissions || [])];
