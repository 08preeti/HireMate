// Knowledge + intent matching for the Admin Assistant.
//
// Everything here is pure (no React, no network) so it is easy to test. The assistant explains,
// navigates and reports live numbers. The only change it can PREPARE is suspending or reactivating
// a worker / employer account, and that always waits for the admin to press Confirm on a card.
import type { AdminUser } from "@/types/admin";

export interface AdminPage {
  key: string;
  href: string;
  label: string;
  /** Permission the server requires for this screen. Super Admin holds every permission. */
  permission?: string;
  superOnly?: boolean;
  /** What the page is for - used when the admin asks "what is X / where do I ...". */
  summary: string;
  /** Words that point at this page. Lower-case. */
  keywords: string[];
}

export const ADMIN_PAGES: AdminPage[] = [
  {
    key: "dashboard",
    href: "/admin/dashboard",
    label: "Dashboard",
    permission: "dashboard.view",
    summary:
      "Platform overview: totals for workers, employers, jobs and applications, active and completed work, growth trends, top categories and locations, and recent activity.",
    keywords: ["dashboard", "overview", "home", "summary", "stats", "statistics", "numbers", "kpi"],
  },
  {
    key: "workers",
    href: "/admin/workers",
    label: "Workers",
    permission: "users.view",
    summary:
      "Search and filter worker accounts, open a worker's profile, verification status and history, and approve or suspend accounts (needs users.manage).",
    keywords: ["worker", "workers", "labour", "labor", "candidate", "candidates"],
  },
  {
    key: "employers",
    href: "/admin/employers",
    label: "Employers",
    permission: "users.view",
    summary:
      "Review employer accounts, approve new employers waiting for verification, and suspend accounts that break the rules (needs users.manage).",
    keywords: ["employer", "employers", "company", "companies", "contractor", "recruiter", "recruiters"],
  },
  {
    key: "jobs",
    href: "/admin/jobs",
    label: "Jobs",
    permission: "jobs.view",
    summary:
      "All job postings with their moderation state. Jobs waiting for review can be approved or taken down (needs jobs.manage).",
    keywords: ["job", "jobs", "posting", "postings", "vacancy", "vacancies", "moderation"],
  },
  {
    key: "applications",
    href: "/admin/applications",
    label: "Applications",
    permission: "applications.view",
    summary:
      "Read-only view of every application and its status timeline. Admins cannot accept or reject applications - that belongs to employers.",
    keywords: ["application", "applications", "applied", "applicant", "applicants"],
  },
  {
    key: "work",
    href: "/admin/work",
    label: "Work",
    permission: "work.view",
    summary: "Active and completed work records: who is working where, progress and completion status.",
    keywords: ["work", "active work", "completed work", "ongoing", "attendance", "completion"],
  },
  {
    key: "reports",
    href: "/admin/reports",
    label: "Reports",
    permission: "reports.manage",
    summary:
      "Trust & Safety queue. Review reports filed against workers, employers, jobs and applications, see evidence, strikes and past actions, then decide.",
    keywords: ["report", "reports", "complaint", "complaints", "abuse", "fraud", "flag", "flagged", "strike", "strikes", "safety", "moderate"],
  },
  {
    key: "audit",
    href: "/admin/audit-logs",
    label: "Audit logs",
    permission: "audit.view",
    summary: "Tamper-evident record of admin actions: who did what, when, and to which record.",
    keywords: ["audit", "log", "logs", "history", "trail", "activity log", "who changed"],
  },
  {
    key: "announcements",
    href: "/admin/announcements",
    label: "Announcements",
    permission: "announcements.manage",
    summary: "Draft, schedule and publish announcements for workers, employers or everyone, and archive them later.",
    keywords: ["announcement", "announcements", "broadcast", "notice", "notify all", "message users"],
  },
  {
    key: "jarvis",
    href: "/admin/jarvis",
    label: "JARVIS analytics",
    permission: "jarvis.view",
    summary:
      "Privacy-safe usage telemetry for the Worker/Employer JARVIS assistant: intents, languages, success rate, response times and failures. No message text is stored.",
    keywords: ["jarvis", "assistant analytics", "voice", "telemetry", "ai usage"],
  },
  {
    key: "analytics",
    href: "/admin/analytics",
    label: "Analytics",
    permission: "analytics.view",
    summary: "Time-range analytics for signups, jobs and applications, with CSV export for each series.",
    keywords: ["analytics", "trend", "trends", "growth", "chart", "charts", "export", "csv", "insights"],
  },
  {
    key: "settings",
    href: "/admin/settings",
    label: "Platform settings",
    permission: "settings.manage",
    summary:
      "Platform identity and maintenance mode, job categories, languages, notifications, moderation defaults, JARVIS availability and voice, and admin security policy.",
    keywords: ["setting", "settings", "maintenance", "category", "categories", "language", "languages", "configure", "configuration", "platform"],
  },
  {
    key: "admins",
    href: "/admin/admins",
    label: "Staff admins",
    permission: "admins.manage",
    superOnly: true,
    summary:
      "Super Admin only. Create staff admin accounts, choose their permissions (or a Moderator / Admin preset) and disable accounts.",
    keywords: ["staff", "staff admin", "staff admins", "permission", "permissions", "role", "roles", "create admin", "add admin", "team"],
  },
  {
    key: "security",
    href: "/admin/security",
    label: "Security",
    summary:
      "Your sessions and sign-in activity, revoke other devices, and regenerate two-factor recovery codes.",
    keywords: ["security", "session", "sessions", "mfa", "2fa", "two factor", "two-factor", "recovery code", "recovery codes", "devices", "sign in activity"],
  },
  {
    key: "account",
    href: "/admin/account",
    label: "My account",
    summary: "Your admin profile and password.",
    keywords: ["account", "profile", "password", "my account", "change password"],
  },
];

export function canOpenPage(admin: AdminUser | null, page: AdminPage): boolean {
  if (!admin) return false;
  if (page.superOnly && admin.accountType !== "super_admin") return false;
  if (!page.permission) return true;
  return admin.accountType === "super_admin" || admin.permissions.includes(page.permission);
}

/** Suspend / reactivate needs users.manage (the Super Admin holds every permission). */
export function canManageUsers(admin: AdminUser | null): boolean {
  if (!admin) return false;
  return admin.accountType === "super_admin" || admin.permissions.includes("users.manage");
}

export function accessiblePages(admin: AdminUser | null): AdminPage[] {
  return ADMIN_PAGES.filter((page) => canOpenPage(admin, page));
}

/** Which admin screen a pathname belongs to (longest href wins; "/admin/workers/123" -> workers). */
export function pageForPath(pathname: string | null | undefined): AdminPage | null {
  if (!pathname) return null;
  let best: AdminPage | null = null;
  for (const page of ADMIN_PAGES) {
    if (pathname === page.href || pathname.startsWith(`${page.href}/`)) {
      if (!best || page.href.length > best.href.length) best = page;
    }
  }
  return best;
}

export type Period = "morning" | "afternoon" | "evening" | "night";

export function periodOf(date: Date): Period {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

export function greetingWord(period: Period): string {
  if (period === "morning") return "Good morning";
  if (period === "afternoon") return "Good afternoon";
  if (period === "evening") return "Good evening";
  return "Hello";
}

// ── Intents ────────────────────────────────────────────────────────────────

export type AdminIntent =
  | { type: "greeting" }
  | { type: "help" }
  | { type: "platform_stats" }
  | { type: "workers_count" }
  | { type: "employers_count" }
  | { type: "users_count" }
  | { type: "jobs_count"; filter: "active" | "inactive" | "all" }
  | { type: "applications_count"; filter: "pending" | "all" }
  | { type: "jobs_list"; filter: "active" | "inactive" | "all" }
  | { type: "job_employers" }
  | { type: "job_detail"; ordinal?: number }
  | { type: "pending" }
  | { type: "suspended" }
  | { type: "account_action"; request: AccountActionRequest }
  | { type: "work_stats" }
  | { type: "growth" }
  | { type: "categories" }
  | { type: "locations" }
  | { type: "recent"; entity: "workers" | "employers" | "jobs" | "applications" | "users" | "any" }
  | { type: "navigate"; page: AdminPage }
  | { type: "explain_page"; page: AdminPage }
  | { type: "permissions" }
  | { type: "my_access" }
  | { type: "login_help" }
  | { type: "how_to"; topic: HowToTopic }
  | { type: "out_of_scope" }
  | { type: "unknown" };

export interface AccountActionRequest {
  action: "suspend" | "reactivate";
  /** "any" when the admin did not say worker or employer (or said the ambiguous word "employee"). */
  entity: "worker" | "employer" | "any";
  /** Name as typed, lower-cased. Empty when the admin used a pronoun ("activate him") or gave no name. */
  name: string;
  /** The admin pointed back at the account from the last turn ("him", "her", "again"). */
  pronoun: boolean;
  reason: string;
}

export type HowToTopic =
  | "approve_employer"
  | "suspend_account"
  | "handle_report"
  | "moderate_job"
  | "export_data"
  | "maintenance_mode"
  | "add_staff"
  | "mfa"
  | "announce"
  | "audit";

const norm = (text: string): string =>
  text
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\b(ktne|ktni|ktna)\b/g, "kitne")
    .replace(/\b(dikao|dikha|dikhaoo)\b/g, "dikhao")
    .replace(/\b(btao|btaiye|bataiye)\b/g, "batao")
    .replace(/\b(sare)\b/g, "saare")
    .replace(/\b(employeer|emplyer|employers?)\b/g, (m) => (m.endsWith("s") ? "employers" : "employer"))
    .replace(/\b(workrs|workers?)\b/g, (m) => (m.endsWith("s") ? "workers" : "worker"))
    .replace(/\b(apllications|applicatons|aplications)\b/g, "applications")
    .replace(/\b(detals|dtails)\b/g, "details")
    .replace(/\s+/g, " ")
    .trim();

const hasAny = (text: string, words: string[]): boolean => words.some((w) => text.includes(w));
const hasWord = (text: string, word: string): boolean =>
  new RegExp(`(^|\\s)${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(text);

// Things that belong to the Worker / Employer assistant, not to an admin.
const WORKER_EMPLOYER_ONLY = [
  "jobs near me",
  "apply for",
  "apply to",
  "my applications",
  "my experience",
  "mera experience",
  "update my profile",
  "post a job",
  "help me post",
  "compare candidate",
  "review applicants",
  "weather",
  "find me a job",
  "find work",
];

function bestPageMatch(text: string): AdminPage | null {
  let best: { page: AdminPage; score: number } | null = null;
  for (const page of ADMIN_PAGES) {
    let score = 0;
    for (const keyword of page.keywords) {
      if (keyword.includes(" ") ? text.includes(keyword) : hasWord(text, keyword)) {
        score = Math.max(score, keyword.length + (keyword.includes(" ") ? 4 : 0));
      }
    }
    if (hasWord(text, page.label.toLowerCase())) {
      score = Math.max(score, page.label.length + 6);
    }
    if (score > 0 && (!best || score > best.score)) best = { page, score };
  }
  return best?.page ?? null;
}


// ── Suspend / reactivate requests ───────────────────────────────────────────

const SUSPEND_VERB = /^(susp\w*|ban|banned|block|blocked|deactivate\w*|disable\w*)$/;
const REACTIVATE_VERB = /^(reactivate\w*|unsuspend\w*|unban\w*|unblock\w*|restore\w*|enable\w*|activate\w*|activat\w*|active)$/;
const PAST_TENSE = /(ed)$/;
const DESIRE = ["want to", "wants to", "wanna", "need to", "please", "pls", "can you", "could you", "would you", "should", "lets", "let us", "go ahead", "kindly"];
const REASON_MARKERS = [" because ", " reason is ", " reason ", " due to ", " as he ", " as she ", " as they ", " for violating ", " for "];
const NAME_FILLER = new Set([
  "i", "we", "me", "my", "want", "wants", "wanna", "need", "to", "please", "pls", "kindly", "can", "could", "would", "you", "should", "lets", "let", "us", "go", "ahead",
  "now", "so", "then", "just", "and", "the", "a", "an", "this", "that", "of", "is", "be", "account", "accounts", "profile", "id", "user", "again", "back", "jarvis", "ok", "okay", "also",
]);
const PRONOUNS = new Set(["him", "her", "them", "it", "he", "she", "they", "his", "hers", "their"]);
const STAT_WORDS = new Set(["work", "works", "job", "jobs", "application", "applications", "status", "count", "stats", "total", "today", "list", "all", "report", "reports", "pending", "listing", "workers", "employers", "everyone", "everybody", "maintenance", "mode", "setting", "settings", "mfa", "2fa", "announcement", "announcements", "voice", "dashboard", "feature", "features", "category", "categories"]);
const QUESTION_START = /^(how|what|who|whom|which|why|when|where|list|show|count|tell|explain)\b/;

/**
 * Reads "suspend Saurabh", "so activate sham", "i want to active him", "ban employer Raj because he posted fake jobs".
 * Returns null for anything that is not a request to change one account (status questions, how-to, stats).
 */
export function parseAccountAction(rawText: string): AccountActionRequest | null {
  const text = norm(rawText);
  if (!text || QUESTION_START.test(text)) return null;
  const tokens = text.split(" ");

  // The LAST verb wins: "i suspended sham now i want to active him" is a reactivate request.
  let verbIndex = -1;
  let action: AccountActionRequest["action"] | null = null;
  tokens.forEach((token, index) => {
    if (SUSPEND_VERB.test(token)) {
      verbIndex = index;
      action = "suspend";
    } else if (REACTIVATE_VERB.test(token)) {
      verbIndex = index;
      action = "reactivate";
    }
  });
  if (verbIndex < 0 || !action) return null;

  // A bare past tense ("sham was suspended") is a statement, not an order.
  const verb = tokens[verbIndex];
  const asksNow = DESIRE.some((d) => text.includes(d));
  if (PAST_TENSE.test(verb) && !asksNow) return null;

  const before = tokens.slice(0, verbIndex).join(" ");
  const after = tokens.slice(verbIndex + 1).join(" ");

  // Split the part after the verb into the account and an optional reason.
  let subject = ` ${after} `;
  let reason = "";
  for (const marker of REASON_MARKERS) {
    const at = subject.indexOf(marker);
    if (at >= 0) {
      reason = subject.slice(at + marker.length).trim();
      subject = subject.slice(0, at + 1);
      break;
    }
  }
  const explicit = text.match(/\breason[:\s]+(.+)$/);
  if (!reason && explicit) reason = explicit[1].trim();

  const readSubject = (part: string) => {
    let entity: AccountActionRequest["entity"] = "any";
    let pronoun = false;
    const kept: string[] = [];
    for (const word of part.split(" ").filter(Boolean)) {
      if (["worker", "workers", "labour", "labor", "labourer", "laborer"].includes(word)) entity = "worker";
      else if (["employer", "employers", "company", "contractor", "recruiter"].includes(word)) entity = "employer";
      else if (word === "employee" || SUSPEND_VERB.test(word) || REACTIVATE_VERB.test(word)) continue;
      else if (PRONOUNS.has(word)) pronoun = true;
      else if (!NAME_FILLER.has(word)) kept.push(word);
    }
    return { entity, pronoun, name: kept.join(" ") };
  };

  let picked = readSubject(subject);
  if (!picked.name && before) {
    // "i suspended sham now i want to activate him": the name came earlier in the same message.
    const fromBefore = readSubject(` ${before} `);
    if (fromBefore.name) picked = { ...fromBefore, pronoun: false, entity: picked.entity !== "any" ? picked.entity : fromBefore.entity };
  }
  // "active work", "suspend all jobs", "enable reports" and similar are not accounts.
  const nameTokens = picked.name.split(" ").filter(Boolean);
  if (nameTokens.length && nameTokens.some((t) => STAT_WORDS.has(t))) return null;
  // The bare adjective "active" only counts as an order when something clearly follows or JARVIS was asked.
  if (verb === "active" && !picked.name && !picked.pronoun) return null;

  return { action, entity: picked.entity, name: picked.name, pronoun: picked.pronoun, reason };
}

export function detectIntent(rawText: string): AdminIntent {
  const text = norm(rawText);
  if (!text) return { type: "unknown" };

  if (hasAny(text, WORKER_EMPLOYER_ONLY)) return { type: "out_of_scope" };

  if (/^(hi|hello|hey|namaste|good (morning|afternoon|evening))\b/.test(text) && text.split(" ").length <= 4) {
    return { type: "greeting" };
  }
  if (/^(help|capabilities|commands|menu)\b/.test(text) || hasAny(text, ["what can you do", "what can you help", "help with"])) {
    return { type: "help" };
  }

  // Sign-in problems (also the only thing answerable before login).
  if (
    hasAny(text, ["cant log in", "cannot log in", "unable to log in", "unable to sign in", "locked out", "account locked", "forgot password", "forgot my password", "reset password", "lost my", "lost phone", "authenticator", "login help", "sign in help", "cant sign in", "cannot sign in", "cant login", "cannot login"])
  ) {
    return { type: "login_help" };
  }

  // How-to guides.
  if (hasAny(text, ["how do i", "how to", "how can i", "steps to", "guide me"]) || text.startsWith("how ")) {
    if (hasAny(text, ["approve"]) && hasAny(text, ["employer", "company", "contractor"])) return { type: "how_to", topic: "approve_employer" };
    if ((hasAny(text, ["suspend", "disable"]) || hasWord(text, "ban") || hasWord(text, "block")) && !hasAny(text, ["staff admin"]))
      return { type: "how_to", topic: "suspend_account" };
    if (hasAny(text, ["report", "complaint", "strike"])) return { type: "how_to", topic: "handle_report" };
    if (hasAny(text, ["moderate", "approve"]) && hasAny(text, ["job", "posting"])) return { type: "how_to", topic: "moderate_job" };
    if (hasAny(text, ["export", "csv", "download"])) return { type: "how_to", topic: "export_data" };
    if (hasAny(text, ["maintenance"])) return { type: "how_to", topic: "maintenance_mode" };
    if (hasAny(text, ["staff", "add admin", "create admin", "new admin"])) return { type: "how_to", topic: "add_staff" };
    if (hasAny(text, ["mfa", "2fa", "two factor", "recovery code", "authenticator"])) return { type: "how_to", topic: "mfa" };
    if (hasAny(text, ["announce", "broadcast"])) return { type: "how_to", topic: "announce" };
    if (hasAny(text, ["audit", "who changed"])) return { type: "how_to", topic: "audit" };
  }

  const accountRequest = parseAccountAction(rawText);
  if (accountRequest) return { type: "account_action", request: accountRequest };

  if (hasAny(text, ["my access", "my permissions", "what can i access", "what can i do", "what am i allowed", "my role"])) {
    return { type: "my_access" };
  }
  if (hasAny(text, ["permission", "permissions", "super admin", "staff admin", "preset", "moderator"]) && hasAny(text, ["what", "explain", "difference", "mean", "work"])) {
    return { type: "permissions" };
  }

  // Specific Admin metric & job monitoring queries (English + Hindi/Hinglish)
  if (
    /(?:^|\b)(?:kitne|kitni|how many|total|count\s+of)\s+(?:registered\s+)?workers?\b|\bworkers?\s+(?:kitne|kitni|registered|count)\b/.test(text) &&
    !hasAny(text, ["recent", "latest", "newest", "new worker"])
  ) {
    return { type: "workers_count" };
  }
  if (
    /(?:^|\b)(?:kitne|kitni|how many|total|count\s+of)\s+(?:registered\s+)?employers?\b|\bemployers?\s+(?:kitne|kitni|registered|count)\b/.test(text) &&
    !hasAny(text, ["recent", "latest", "newest", "new employer"])
  ) {
    return { type: "employers_count" };
  }
  if (
    /(?:^|\b)(?:kitne|kitni|how many|total|count\s+of)\s+(?:registered\s+)?users?\b|\bregistered\s+users?\s+(?:kitne|kitni|count)\b/.test(text) &&
    !hasAny(text, ["recent", "latest", "newest"])
  ) {
    return { type: "users_count" };
  }
  if (
    /(?:(?:kitne|kitni|how many|total)\s+(?:active|inactive)?\s*jobs?|(?:active|inactive)\s+jobs?\s+(?:kitne|kitni|count)|total\s+jobs?\s+kitne)/.test(text) &&
    !hasAny(text, ["recent", "latest", "newest", "overview", "snapshot"])
  ) {
    const filter = hasWord(text, "inactive") ? "inactive" : hasWord(text, "active") ? "active" : "all";
    return { type: "jobs_count", filter };
  }
  if (
    /(?:(?:kitni|kitne|how many|total)\s+(?:pending\s+)?applications?|pending\s+applications?\s+(?:kitni|kitne|count))/.test(text)
  ) {
    const filter = hasWord(text, "pending") ? "pending" : "all";
    return { type: "applications_count", filter };
  }
  if (
    /(?:(?:kis|which|kaun|kaunse)\s+employers?\b.*(?:post|posted)|employers?\s+posted\s+(?:these|the)\s+jobs?)/.test(text)
  ) {
    return { type: "job_employers" };
  }
  if (
    /(?:(?:is|this|that|first|second|third|pehli|doosri)\s+job\s*(?:ki|ke)?\s*details?|job\s+(?:ki\s+)?details?\s*(?:dikhao|batao|show)?)/.test(text)
  ) {
    const ordinal = /\b(first|1st|pehli)\b/.test(text)
      ? 0
      : /\b(second|2nd|doosri|dusri)\b/.test(text)
        ? 1
        : /\b(third|3rd|teesri)\b/.test(text)
          ? 2
          : undefined;
    return { type: "job_detail", ordinal };
  }
  if (
    !hasAny(text, ["recent", "latest", "newest", "overview", "snapshot", "how to", "moderate"]) &&
    (
      /(?:saare|all|sirf|only|show|dikhao|batao|list|view)\s+(?:inactive\s+|active\s+)?jobs?\b/.test(text) ||
      /(?:inactive|active)\s+jobs?\s*(?:dikhao|batao|show|list)/.test(text)
    )
  ) {
    const filter = hasWord(text, "inactive") ? "inactive" : hasWord(text, "active") ? "active" : "all";
    return { type: "jobs_list", filter };
  }

  // Live data questions.
  if (hasAny(text, ["pending", "waiting", "needs review", "need review", "to review", "backlog", "queue", "todo", "to do", "attention", "urgent"])) {
    return { type: "pending" };
  }
  if (hasAny(text, ["suspended", "suspension", "banned", "blocked accounts"])) return { type: "suspended" };
  if (hasAny(text, ["active work", "completed work", "work in progress", "ongoing work", "work stats", "completion rate"])) {
    return { type: "work_stats" };
  }
  if (hasAny(text, ["top categor", "popular categor", "categories", "category breakdown", "most posted"])) {
    return { type: "categories" };
  }
  if (hasAny(text, ["top location", "locations", "which city", "which area", "where are", "top areas"])) {
    return { type: "locations" };
  }
  if (hasAny(text, ["recent", "latest", "newest", "just joined"])) {
    if (hasAny(text, ["user", "users"])) return { type: "recent", entity: "users" };
    if (hasAny(text, ["worker"])) return { type: "recent", entity: "workers" };
    if (hasAny(text, ["employer", "compan"])) return { type: "recent", entity: "employers" };
    if (hasAny(text, ["job"])) return { type: "recent", entity: "jobs" };
    if (hasAny(text, ["application"])) return { type: "recent", entity: "applications" };
    return { type: "recent", entity: "any" };
  }
  if (
    hasAny(text, ["growth", "trend", "this week", "last 7", "last 30", "signups", "sign ups", "sign-ups", "registrations", "new users", "new workers", "new employers", "new jobs", "new applications"])
  ) {
    return { type: "growth" };
  }
  if (
    hasWord(text, "count") ||
    hasAny(text, ["how many", "total", "statistics", "stats", "numbers", "snapshot", "platform health", "summary", "overview", "status of the platform", "platform status", "overall status", "platform overview"])
  ) {
    return { type: "platform_stats" };
  }

  // Navigation vs. explanation of a page.
  const page = bestPageMatch(text);
  if (page) {
    if (hasAny(text, ["open", "go to", "take me", "show me", "show", "navigate", "visit", "bring me", "jump to", "switch to"])) {
      return { type: "navigate", page };
    }
    if (hasAny(text, ["what is", "what's", "what does", "explain", "tell me about", "about", "used for", "purpose", "where can i", "where do i", "where to"])) {
      return { type: "explain_page", page };
    }
    // A bare page name ("reports") is most likely a request to go there.
    if (text.split(" ").length <= 3) return { type: "navigate", page };
    return { type: "explain_page", page };
  }

  return { type: "unknown" };
}

// ── Static answers ─────────────────────────────────────────────────────────

export const HOW_TO: Record<HowToTopic, { title: string; steps: string[]; pageKey: string; needs: string }> = {
  approve_employer: {
    title: "Approve an employer",
    pageKey: "employers",
    needs: "users.manage",
    steps: [
      "Open Employers and filter to the ones waiting for verification (status Pending).",
      "Open the employer to review their company details and verification documents.",
      "Approve to verify the company, or reject with a reason.",
      "For many accounts at once, tick them in the list and use the bulk Approve action.",
    ],
  },
  suspend_account: {
    title: "Suspend a worker or employer",
    pageKey: "workers",
    needs: "users.manage",
    steps: [
      "Open the account from Workers or Employers.",
      "Choose Suspend and enter a clear reason (at least 5 characters). It is recorded in the audit log.",
      "A suspended user is signed out on their next request and sees the account-suspended notice.",
      "An employer that is still pending approval cannot be suspended - reject it instead.",
      "If the suspension comes from a complaint, handle it from Reports so strikes and history stay consistent.",
    ],
  },
  handle_report: {
    title: "Work through a report",
    pageKey: "reports",
    needs: "reports.manage",
    steps: [
      "Open Reports and pick the oldest pending item.",
      "Read the evidence, the reported account's strike history and past actions.",
      "Take the action that matches the suggested step on the strike ladder, or dismiss with a reason.",
      "Every decision is recorded in the audit log.",
    ],
  },
  moderate_job: {
    title: "Moderate a job posting",
    pageKey: "jobs",
    needs: "jobs.manage",
    steps: [
      "Open Jobs and filter to postings waiting for review.",
      "Open the job and check the title, wage, location, photos and description.",
      "Moderate it with a decision and a reason - the reason is stored with the job and in the audit log.",
    ],
  },
  export_data: {
    title: "Export data to CSV",
    pageKey: "analytics",
    needs: "users.export, jobs.export or analytics.view",
    steps: [
      "Exports respect your current filters: set the filters on Workers, Employers or Jobs first, then use Export.",
      "Exporting personal data needs the separate users.export permission - viewing a list is not enough.",
      "Analytics also offers CSV downloads for signups, jobs and applications over a date range.",
    ],
  },
  maintenance_mode: {
    title: "Turn maintenance mode on or off",
    pageKey: "settings",
    needs: "settings.manage",
    steps: [
      "Open Platform settings and find maintenance in the Platform section.",
      "Set the message users will see, switch it on and save.",
      "While it is on, the user-facing JARVIS assistant is switched off as well. This admin portal keeps working.",
    ],
  },
  add_staff: {
    title: "Add a staff admin",
    pageKey: "admins",
    needs: "Super Admin",
    steps: [
      "Open Staff admins (Super Admin only).",
      "Create the account and pick a preset (Moderator or Admin) or tick individual permissions.",
      "Give them only what they need. Granting admins.manage to a staff admin is never enough to manage staff - that stays with the Super Admin.",
    ],
  },
  mfa: {
    title: "Two-factor authentication and recovery codes",
    pageKey: "security",
    needs: "your own account",
    steps: [
      "Admin sign-in uses an authenticator app. If two-factor is not set up yet, the first sign-in walks you through it.",
      "Save the recovery codes shown at setup - each one can be used only once.",
      "Open Security to regenerate recovery codes (you will need a current authenticator code).",
    ],
  },
  announce: {
    title: "Publish an announcement",
    pageKey: "announcements",
    needs: "announcements.manage",
    steps: [
      "Open Announcements and create a new one.",
      "Choose the audience (workers, employers or all) and write the message.",
      "Save it as a draft, publish it now or schedule it, and archive it when it is no longer relevant.",
    ],
  },
  audit: {
    title: "Find who changed something",
    pageKey: "audit",
    needs: "audit.view",
    steps: [
      "Open Audit logs.",
      "Filter by action, type or date range.",
      "Open an entry to see the target record and the details that were recorded.",
    ],
  },
};

export const PERMISSIONS_EXPLAINED = [
  "Super Admin holds every permission and is the only account that can manage staff admins.",
  "Staff Admins only get what the Super Admin grants. The Moderator preset is reports only; the Admin preset adds user and job management.",
  "Viewing and managing are separate: users.view lets you see accounts, users.manage lets you approve or suspend them, users.export lets you download personal data.",
  "Applications and Work are view-only for every admin.",
];

export const LOGIN_HELP = [
  "Sign in with your admin email and password, then enter the code from your authenticator app.",
  "Lost your phone? Use one of your saved recovery codes instead of the authenticator code.",
  "Too many failed attempts lock the account for a limited time and it unlocks by itself afterwards. To unlock it sooner, run the admin:unlock script on the server.",
  "Forgot the Super Admin password? Run the admin:recover script on the server to get a single-use token, then open the Recover page. A staff admin's password is reset by the Super Admin.",
  "Worker and Employer accounts cannot sign in here - the admin portal has its own separate accounts.",
];