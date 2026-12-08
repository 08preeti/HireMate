// One place that knows about "account suspended" on the client.
// api.ts (and the notification stream) PUBLISH a notice; AuthContext signs the
// user out and <SuspensionNotice /> shows the message. No React or "@/" imports,
// so it can be unit-tested with plain `node --test`.

export const ACCOUNT_SUSPENDED = "ACCOUNT_SUSPENDED";

export type SuspensionRole = "worker" | "employer" | null;

export interface SuspensionNotice {
  role: SuspensionRole;
  /** Written by the admin, shown as-is (it is not translated). */
  reason: string;
}

export interface SuspensionBody {
  code?: unknown;
  reason?: unknown;
  role?: unknown;
}

type Listener = (notice: SuspensionNotice, forceLogout: boolean) => void;

const STORAGE_KEY = "hm.suspension";
const listeners = new Set<Listener>();
let memoryNotice: SuspensionNotice | null = null;

/** True for a 403 response body that means "this account is suspended". */
export function isSuspensionBody(body: unknown): body is SuspensionBody {
  return typeof body === "object" && body !== null && (body as SuspensionBody).code === ACCOUNT_SUSPENDED;
}

export function noticeFromBody(body: SuspensionBody): SuspensionNotice {
  const role = body.role === "worker" || body.role === "employer" ? body.role : null;
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  return { role, reason };
}

function persist(notice: SuspensionNotice | null): void {
  memoryNotice = notice;
  try {
    if (typeof sessionStorage === "undefined") return;
    if (notice) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(notice));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage blocked: the in-memory copy still works for this page load
  }
}

/** The notice to show, kept across a reload so the user still sees why they were signed out. */
export function readSuspensionNotice(): SuspensionNotice | null {
  if (memoryNotice) return memoryNotice;
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const notice = noticeFromBody({ code: ACCOUNT_SUSPENDED, ...(parsed as SuspensionBody) });
    memoryNotice = notice;
    return notice;
  } catch {
    return null;
  }
}

export function clearSuspensionNotice(): void {
  persist(null);
}

/**
 * @param forceLogout true when the request carried a signed-in user's token, so that
 * session must end. A blocked LOGIN attempt has no session to end and must not touch another one.
 */
export function publishSuspension(notice: SuspensionNotice, forceLogout: boolean): void {
  persist(notice);
  listeners.forEach((listener) => listener(notice, forceLogout));
}

export function subscribeSuspension(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** For login screens: the suspension dialog already explains it, so skip the duplicate error text. */
export function isSuspendedError(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === ACCOUNT_SUSPENDED;
}
