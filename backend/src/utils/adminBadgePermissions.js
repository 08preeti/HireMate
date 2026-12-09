import { ADMIN_PERMISSIONS, hasAdminPermission } from "../constants/adminRoles.js";

// Which sidebar badge an admin may see. Pure (no database), so the permission rule is unit-tested.
// Each badge needs the same permission that lets the admin open the matching screen: a count is
// never shown for something the admin cannot open.

/** key -> permission required. */
export const BADGE_PERMISSIONS = Object.freeze({
  reports: ADMIN_PERMISSIONS.REPORTS_MANAGE,
  employers: ADMIN_PERMISSIONS.USERS_VIEW,
  jobs: ADMIN_PERMISSIONS.JOBS_VIEW,
});

export const badgeKeysFor = (admin) =>
  Object.entries(BADGE_PERMISSIONS)
    .filter(([, permission]) => hasAdminPermission(admin, permission))
    .map(([key]) => key);
