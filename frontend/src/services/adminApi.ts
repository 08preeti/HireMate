// The ONLY place that talks HTTP to the Admin API (/api/admin/...).
//
// Admin sessions are HttpOnly cookies set by the server: JavaScript can never read the
// access or refresh token, and nothing is written to localStorage / sessionStorage.
// The only secret held here is the per-session CSRF token, kept in memory and re-issued
// on every refresh (so a page reload simply refreshes the session to get a new one).
import { API_URL } from "@/config/env";
import type {
  AdminActivityItem,
  AdminApplicationDetail,
  AdminApplicationList,
  AdminApplicationQuery,
  AdminChallengePayload,
  AdminDashboardOverview,
  AdminDashboardSummary,
  AdminEmployerDetail,
  AdminEmployerList,
  AdminEmployerQuery,
  AdminJobDetail,
  AdminJobFilterOptions,
  AdminJobList,
  AdminJobQuery,
  AdminLoginResponse,
  AdminMfaSetupBegin,
  AdminSessionInfo,
  AdminSessionPayload,
  AdminWorkerDetail,
  AdminWorkerList,
  AdminWorkerQuery,
} from "@/types/admin";

export class AdminApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
  }
}

const REQUEST_TIMEOUT_MS = 45_000;
const REQUESTED_WITH = "hiremate-admin";

let csrfToken: string | null = null;
let refreshInFlight: Promise<AdminSessionPayload> | null = null;
let onSessionLost: (() => void) | null = null;

/** AdminAuthContext registers this so an unrecoverable 401 signs the admin out of the UI. */
export function setAdminSessionLostHandler(handler: (() => void) | null): void {
  onSessionLost = handler;
}

// Endpoints that handle their own auth: a 401 there must NOT trigger a silent refresh.
const NO_AUTO_REFRESH = [
  "/auth/login",
  "/auth/mfa/verify",
  "/auth/mfa/setup",
  "/auth/refresh",
  "/auth/logout",
  "/auth/recover",
];

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (method !== "GET") {
    headers["X-Requested-With"] = REQUESTED_WITH;
    if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(`${API_URL}/api/admin${path}`, {
      method,
      headers,
      credentials: "include",
      cache: "no-store",
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function parse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { message?: string } & Record<string, unknown>;
  if (!res.ok) throw new AdminApiError(data.message || `Request failed (${res.status})`, res.status);
  return data as T;
}

/** Rotates the refresh cookie and returns a fresh session. Concurrent callers share one request. */
export function refreshAdminSession(): Promise<AdminSessionPayload> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const data = await parse<AdminSessionPayload>(await send("POST", "/auth/refresh"));
      csrfToken = data.csrfToken;
      return data;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const first = await send(method, path, body);
  if (first.status !== 401 || NO_AUTO_REFRESH.some((p) => path.startsWith(p))) return parse<T>(first);

  // Access token expired → refresh once, then retry the original request.
  try {
    await refreshAdminSession();
  } catch {
    csrfToken = null;
    onSessionLost?.();
    return parse<T>(first);
  }
  return parse<T>(await send(method, path, body));
}

function remember<T extends AdminLoginResponse | AdminSessionPayload>(data: T): T {
  if ("csrfToken" in data) csrfToken = data.csrfToken;
  return data;
}

/** Request against the hybrid Admin portal namespace (/api/admin/portal/...). */
export function adminPortalRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  return request<T>(method, `/portal${path}`, body);
}

/** CSV download: same cookie/CSRF rules as adminPortalRequest, but returns a Blob. */
export async function adminPortalDownload(path: string): Promise<Blob> {
  const once = () => send("GET", `/portal${path}`);
  let res = await once();
  if (res.status === 401) {
    try {
      await refreshAdminSession();
    } catch {
      csrfToken = null;
      onSessionLost?.();
      throw new AdminApiError("Your session expired. Please sign in again.", 401);
    }
    res = await once();
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new AdminApiError(data.message || `Download failed (${res.status})`, res.status);
  }
  return res.blob();
}

export const adminAuthApi = {
  login: (email: string, password: string) =>
    request<AdminLoginResponse>("POST", "/auth/login", { email, password }).then(remember),

  verifyMfa: (challengeToken: string, input: { code: string } | { recoveryCode: string }) =>
    request<AdminSessionPayload>("POST", "/auth/mfa/verify", { challengeToken, ...input }).then(remember),

  beginMfaSetup: (challengeToken: string) =>
    request<AdminMfaSetupBegin>("POST", "/auth/mfa/setup/begin", { challengeToken }),

  confirmMfaSetup: (challengeToken: string, code: string) =>
    request<AdminSessionPayload>("POST", "/auth/mfa/setup/confirm", { challengeToken, code }).then(remember),

  /** Super Admin password recovery. Needs the single-use token from `npm run admin:recover`. Never signs in. */
  recover: (input: { email: string; token: string; newPassword: string; code?: string; recoveryCode?: string }) =>
    request<{ success: boolean; message: string }>("POST", "/auth/recover", input),

  /** Restores the session after a page load (the refresh cookie is the only thing that survives). */
  restore: () => refreshAdminSession(),

  logout: async () => {
    try {
      await request<{ success: boolean }>("POST", "/auth/logout");
    } finally {
      csrfToken = null;
    }
  },

  sessions: () => request<{ sessions: AdminSessionInfo[] }>("GET", "/auth/sessions"),
  revokeSession: (id: string) => request<{ success: boolean }>("POST", `/auth/sessions/${id}/revoke`, {}),
  revokeOtherSessions: () => request<{ success: boolean; revoked: number }>("POST", "/auth/sessions/revoke-others", {}),
  revokeAllSessions: async () => {
    const out = await request<{ success: boolean; revoked: number }>("POST", "/auth/sessions/revoke-all", {});
    csrfToken = null;
    return out;
  },
  activity: () => request<{ activity: AdminActivityItem[] }>("GET", "/auth/activity"),
  regenerateRecoveryCodes: (code: string) =>
    request<{ recoveryCodes: string[] }>("POST", "/auth/mfa/recovery-codes/regenerate", { code }),
};

export const adminDashboardApi = {
  summary: () => request<AdminDashboardSummary>("GET", "/dashboard/summary"),
  overview: () => request<AdminDashboardOverview>("GET", "/dashboard/overview"),
};

function toQueryString(
  query: AdminWorkerQuery | AdminEmployerQuery | AdminJobQuery | AdminApplicationQuery,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export const adminWorkersApi = {
  list: (query: AdminWorkerQuery = {}) => request<AdminWorkerList>("GET", `/workers${toQueryString(query)}`),
  get: (id: string) => request<AdminWorkerDetail>("GET", `/workers/${encodeURIComponent(id)}`),
};

export const adminEmployersApi = {
  list: (query: AdminEmployerQuery = {}) => request<AdminEmployerList>("GET", `/employers${toQueryString(query)}`),
  get: (id: string) => request<AdminEmployerDetail>("GET", `/employers/${encodeURIComponent(id)}`),
};

export const adminJobsApi = {
  list: (query: AdminJobQuery = {}) => request<AdminJobList>("GET", `/jobs${toQueryString(query)}`),
  filters: () => request<AdminJobFilterOptions>("GET", "/jobs/filters"),
  get: (id: string) => request<AdminJobDetail>("GET", `/jobs/${encodeURIComponent(id)}`),
};

// Read-only: there is deliberately no accept / reject / cancel / update call here.
export const adminApplicationsApi = {
  list: (query: AdminApplicationQuery = {}) =>
    request<AdminApplicationList>("GET", `/applications${toQueryString(query)}`),
  get: (id: string) => request<AdminApplicationDetail>("GET", `/applications/${encodeURIComponent(id)}`),
};

export type { AdminChallengePayload };
