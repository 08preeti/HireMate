/**
 * True for "/admin" and everything beneath it ("/admin/login", "/admin/workers/123", ...).
 * Segment-aware on purpose: "/administrator" or "/adminish" are NOT admin routes.
 */
export function isAdminRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

/** The sign-in / recovery screens: no admin session exists yet, so no platform data may be shown. */
export function isAdminPublicRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return (
    pathname === "/admin/login" ||
    pathname.startsWith("/admin/login/") ||
    pathname === "/admin/recover" ||
    pathname.startsWith("/admin/recover/")
  );
}

// ── JARVIS role detection ───────────────────────────────────────────────────

export type JarvisRole = "worker" | "employer" | "admin";

export interface JarvisRoleInput {
  pathname: string | null | undefined;
  /** From AdminAuthContext; null when no admin provider is mounted. */
  admin: { status: "loading" | "authenticated" | "unauthenticated"; id: string | null } | null;
  /** From the Worker / Employer AuthContext. */
  site: { authenticated: boolean; role: string | null; userId: string };
}

export interface JarvisRoleResolution {
  role: JarvisRole | null;
  /** Admin role on the sign-in / recovery screens: signed-out help only, no platform data. */
  adminGuest: boolean;
  /** Identifies whose conversation this is; a change must wipe the session. */
  identityKey: string | null;
}

/**
 * The ONE place that decides which role the shared JARVIS serves.
 *  - /admin/* is always the Admin role and only ever follows AdminAuthContext. A Worker / Employer
 *    session left in the browser is ignored there (and the Admin role is never used outside /admin).
 *  - Everywhere else it is the signed-in Worker / Employer.
 *  - null = JARVIS is not shown (signed out, or the admin session is still loading).
 */
export function resolveJarvisRole({ pathname, admin, site }: JarvisRoleInput): JarvisRoleResolution {
  if (isAdminRoute(pathname)) {
    if (admin?.status === "authenticated" && admin.id) {
      return { role: "admin", adminGuest: false, identityKey: `admin:${admin.id}` };
    }
    if (admin?.status === "unauthenticated" && isAdminPublicRoute(pathname)) {
      return { role: "admin", adminGuest: true, identityKey: "admin:guest" };
    }
    return { role: null, adminGuest: false, identityKey: null };
  }
  if (site.authenticated && (site.role === "worker" || site.role === "employer")) {
    return { role: site.role, adminGuest: false, identityKey: `${site.role}:${site.userId}` };
  }
  return { role: null, adminGuest: false, identityKey: null };
}
