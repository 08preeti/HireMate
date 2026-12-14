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
