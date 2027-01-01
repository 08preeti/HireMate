// The ONLY place that talks HTTP to the Express API.
// It attaches the signed-in user's token and handles expired sessions in one spot.
import { API_URL } from "@/config/env";
import { getToken, readSession } from "@/lib/session";
import { publishVerificationGate } from "@/lib/verificationGate";
import type { ApiErrorBody, VerificationStatus } from "@/types";

/** Thrown for non-2xx responses so callers can read the status and server message. */
export class ApiError extends Error {
  status: number;
  code?: string;
  fieldErrors?: Record<string, string>;
  constructor(
    message: string,
    status: number,
    fieldErrors?: Record<string, string>,
    code?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

const REQUEST_TIMEOUT_MS = 45_000;

type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;

/** AuthProvider registers this so a 401 on a protected call signs the user out everywhere. */
export function setUnauthorizedHandler(
  handler: UnauthorizedHandler | null,
): void {
  onUnauthorized = handler;
}

interface RequestOptions {
  body?: unknown;
  /**
   * `true` sends the signed-in user's token; a string sends that exact token (used once, right after
   * sign-in, before the session is stored). The backend decides whether their ROLE may call the endpoint.
   */
  auth?: boolean | string;
}

async function send<T>(
  method: string,
  path: string,
  { body, auth = false }: RequestOptions = {},
): Promise<T> {
  // Only a request with a body declares a content type: on a public GET the header alone would force
  // the browser to send a CORS preflight first.
  const headers: Record<string, string> =
    body === undefined ? {} : { "Content-Type": "application/json" };
  if (auth) {
    const token = typeof auth === "string" ? auth : getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  // A sleeping backend can take most of a minute to wake; beyond that, fail instead of spinning forever.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  let data: T & ApiErrorBody;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    data = (await res.json().catch(() => ({}))) as T & ApiErrorBody;
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    if (res.status === 401 && auth) onUnauthorized?.();
    const raw = data as {
      code?: string;
      role?: "worker" | "employer";
      verificationStatus?: VerificationStatus;
      accountStatus?: string;
      submitted?: boolean;
      hasDocuments?: boolean;
      rejectionReason?: string;
      notes?: string;
      missingFields?: string[];
    };
    // A suspended account is blocked by the server (code ACCOUNT_SUSPENDED): send it to the appeal screen.
    if (res.status === 403 && auth && raw.code === "ACCOUNT_SUSPENDED") {
      if (
        typeof window !== "undefined" &&
        window.location.pathname !== "/account-suspended"
      )
        window.location.assign("/account-suspended");
    }
    if (
      res.status === 403 &&
      auth &&
      (raw.code === "ACCOUNT_NOT_VERIFIED" ||
        raw.code === "EMPLOYER_NOT_APPROVED")
    ) {
      const role = raw.role || readSession()?.role || "worker";
      const status: VerificationStatus =
        raw.verificationStatus ||
        (raw.accountStatus === "rejected" ? "rejected" : "pending");
      publishVerificationGate({
        role,
        status,
        submitted: Boolean(raw.submitted),
        hasDocuments: Boolean(raw.hasDocuments),
        rejectionReason: raw.rejectionReason,
        notes: raw.notes,
        missingFields: Array.isArray(raw.missingFields)
          ? raw.missingFields
          : [],
      });
    }
    throw new ApiError(
      data.message || data.error || `Request failed (${res.status})`,
      res.status,
      data.errors,
      raw.code,
    );
  }
  return data;
}

/** Identical GETs that are still in flight (keyed by token + path), so two components share one call. */
const pendingGets = new Map<string, Promise<unknown>>();

function request<T>(
  method: string,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  if (method !== "GET") {
    // Anything read before or during a write may be stale: later GETs must go to the server again.
    pendingGets.clear();
    return send<T>(method, path, options).finally(() => pendingGets.clear());
  }
  const token = options.auth
    ? typeof options.auth === "string"
      ? options.auth
      : getToken()
    : "";
  const key = `${token ?? ""} ${path}`;
  const running = pendingGets.get(key) as Promise<T> | undefined;
  // A joining caller gets its own copy, so one screen cannot mutate another screen's data.
  if (running) return running.then((data) => structuredClone(data));
  const started: Promise<T> = send<T>(method, path, options).finally(() => {
    if (pendingGets.get(key) === started) pendingGets.delete(key);
  });
  pendingGets.set(key, started);
  return started;
}

const api = {
  get: <T>(path: string, auth: boolean | string = false) =>
    request<T>("GET", path, { auth }),
  post: <T>(path: string, body: unknown, auth: boolean | string = false) =>
    request<T>("POST", path, { body, auth }),
  put: <T>(path: string, body: unknown, auth: boolean | string = false) =>
    request<T>("PUT", path, { body, auth }),
  patch: <T>(
    path: string,
    body: unknown = {},
    auth: boolean | string = false,
  ) => request<T>("PATCH", path, { body, auth }),
  delete: <T>(path: string, auth: boolean | string = false) =>
    request<T>("DELETE", path, { auth }),
};

export default api;
