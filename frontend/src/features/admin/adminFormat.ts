export const formatDateTime = (iso?: string | null): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

/** "Chrome on Windows" from a User-Agent string (best effort; display only). */
export const describeAgent = (ua?: string): string => {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iOS/.test(ua)
        ? "iOS"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "unknown OS";
  return `${browser} on ${os}`;
};

export const ACTIVITY_LABELS: Record<string, string> = {
  login_success: "Signed in",
  login_failed: "Failed sign-in",
  login_locked: "Account locked",
  login_disabled_account: "Sign-in blocked (disabled)",
  mfa_failed: "Failed verification code",
  mfa_enabled: "MFA enabled",
  recovery_code_used: "Recovery code used",
  recovery_codes_regenerated: "Recovery codes regenerated",
  refresh_token_reuse: "Session revoked (token reuse)",
  logout: "Signed out",
  session_revoked: "Session revoked",
  sessions_revoked_all: "Sessions revoked",
};

export const formatDate = (iso?: string | null): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString(undefined, { dateStyle: "medium" });
};

export const JOB_TYPE_LABELS: Record<string, string> = {
  one_day: "One day",
  multi_day: "Multi-day",
  part_time: "Part time",
  full_time: "Full time",
  contract: "Contract",
};

export const SHIFT_LABELS: Record<string, string> = { day: "Day", night: "Night", half: "Half day" };

export const jobTypeLabel = (value?: string | null): string => (value ? (JOB_TYPE_LABELS[value] ?? value) : "—");

export const formatSalary = (salary?: number | null, unit?: string | null): string =>
  salary === null || salary === undefined ? "—" : `₹${salary.toLocaleString("en-IN")}${unit ? ` / ${unit}` : ""}`;

/** Admin-facing wording for each application timeline event. */
export const TIMELINE_EVENT_LABELS: Record<string, string> = {
  submitted: "Application submitted",
  reviewed: "Reviewed by employer",
  accepted: "Offer made by employer",
  declined: "Declined by employer",
  confirmed: "Confirmed by worker",
  rejected: "Offer rejected by worker",
  withdrawn: "Withdrawn by worker",
  cancelled: "Cancelled",
  on_the_way: "Worker on the way",
  arrived: "Worker arrived",
  completion_requested: "Completion requested",
  completion_rejected: "Completion not approved",
  completed: "Work completed",
};

export const timelineEventLabel = (event: string): string =>
  TIMELINE_EVENT_LABELS[event] ?? event.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export const timelineActorLabel = (by: string): string => (by === "employer" ? "Employer" : "Worker");
