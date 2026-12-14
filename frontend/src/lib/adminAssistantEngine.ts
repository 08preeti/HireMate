// Admin role behaviour for the ONE shared JARVIS (components/assistant + context/AssistantContext).
//
// AssistantContext picks this "brain" instead of /api/assistant when the route is /admin/*. It reads
// identity only from AdminAuthContext (passed in as `admin`), never from the Worker / Employer
// AuthContext, and every number it reports comes from the admin's own permission-checked API calls.
//
// It explains, reports live numbers and navigates. The one change it can prepare is suspending or
// reactivating a worker / employer account: JARVIS only shows a confirmation card, and the account
// changes only when the admin presses Confirm (through the same Admin API calls and audit log as the
// Workers / Employers screens). Approving, rejecting and everything else stays on the real admin screens.
import { AdminApiError } from "@/services/adminApi";
import { portalBadgesApi, portalDashboardApi, portalEmployersApi, portalWorkersApi } from "@/services/adminPortalApi";
import {
  ADMIN_PAGES,
  HOW_TO,
  LOGIN_HELP,
  PERMISSIONS_EXPLAINED,
  accessiblePages,
  canManageUsers,
  canOpenPage,
  detectIntent,
  greetingWord,
  pageForPath,
  periodOf,
  type AccountActionRequest,
  type AdminIntent,
  type AdminPage,
} from "@/lib/adminAssistantKnowledge";
import type { AdminUser } from "@/types/admin";
import type { AssistantLink } from "@/types/assistant";
import type { PortalBadges, PortalDashboard, PortalEmployerSummary, PortalWorkerSummary } from "@/types/adminPortal";

/** A card the admin must confirm. Same shape the shared JARVIS HUD already renders for Worker / Employer. */
export interface AdminConfirmation {
  requiresConfirmation: true;
  action: "admin_suspend_account" | "admin_reactivate_account";
  title: string;
  summary: string;
  details: { kind: AccountKind; id: string; name: string; reason: string; adminId: string; preparedAt: number };
  safetyWarning: string | null;
}

export interface AdminReply {
  text: string;
  bullets?: string[];
  links?: AssistantLink[];
  navigateTo?: string;
  confirmation?: AdminConfirmation;
  /** Typing "cancel" also closes a card that is waiting for Confirm. */
  cancelsConfirmation?: boolean;
}

export interface AdminEngineContext {
  /** The signed-in admin, or null on the sign-in / recovery screens (signed-out help only). */
  admin: AdminUser | null;
  pathname: string;
}

const DASHBOARD_TTL_MS = 60_000;
const fmt = (value: number): string => new Intl.NumberFormat("en-IN").format(value);
const plural = (n: number, one: string, many = `${one}s`): string => `${fmt(n)} ${n === 1 ? one : many}`;
const link = (page: AdminPage): AssistantLink => ({ label: page.label, href: page.href });
const pageByKey = (key: string): AdminPage => ADMIN_PAGES.find((p) => p.key === key) ?? ADMIN_PAGES[0];

// ── Live-data cache (per admin; wiped on sign-out / a different admin) ─────────

let dashboardCache: { adminId: string; at: number; data: PortalDashboard } | null = null;

export function resetAdminAssistantCache(): void {
  dashboardCache = null;
  accountDraft = null;
  lastAccount = null;
}

// ── Account actions: who "him" is, and a half-finished request (asked for a reason / which one) ──

type AccountKind = "worker" | "employer";
type AccountAction = AccountActionRequest["action"];

interface AccountRef {
  kind: AccountKind;
  id: string;
  name: string;
  /** Every name the account answers to (company + contact, full name) for exact matching. */
  names: string[];
  place: string;
  status: string;
  suspensionReason: string;
}

interface AccountDraft {
  adminId: string;
  at: number;
  action: AccountAction;
  entity: AccountActionRequest["entity"];
  stage: "pick" | "reason";
  target?: AccountRef;
}

const DRAFT_TTL_MS = 5 * 60_000;
const CONFIRM_TTL_MS = 5 * 60_000;
const CANCEL_WORDS = /^(cancel|stop|never ?mind|nevermind|no|nope|leave it|forget it|dont|do not)\b/;

let accountDraft: AccountDraft | null = null;
let lastAccount: { adminId: string; ref: AccountRef } | null = null;


async function getDashboard(admin: AdminUser): Promise<PortalDashboard> {
  if (dashboardCache && dashboardCache.adminId === admin.id && Date.now() - dashboardCache.at < DASHBOARD_TTL_MS) {
    return dashboardCache.data;
  }
  const response = await portalDashboardApi.overview(30);
  dashboardCache = { adminId: admin.id, at: Date.now(), data: response.data };
  return response.data;
}

const getBadges = async (): Promise<PortalBadges> => (await portalBadgesApi.get()).data ?? {};


// ── Suspend / reactivate: find the account, ask for a reason, prepare the card ─────────────────

const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const placeOf = (city?: string, state?: string): string => [city, state].filter(Boolean).join(", ");

const workerRef = (w: PortalWorkerSummary): AccountRef => ({
  kind: "worker",
  id: w.id,
  name: w.fullName || "Unnamed worker",
  names: [w.fullName].filter(Boolean),
  place: placeOf(w.city, w.state),
  status: w.status,
  suspensionReason: w.suspensionReason || "",
});

const employerRef = (e: PortalEmployerSummary): AccountRef => {
  const company = e.companyName?.trim() || "";
  const contact = e.contactName?.trim() || "";
  const name = company && contact && company.toLowerCase() !== contact.toLowerCase() ? `${company} (${contact})` : company || contact || "Unnamed employer";
  return {
    kind: "employer",
    id: e.id,
    name,
    names: [company, contact].filter(Boolean),
    place: placeOf(e.city, e.state),
    status: e.status,
    suspensionReason: e.suspensionReason || "",
  };
};

const labelOf = (ref: AccountRef): string => `${ref.kind} ${ref.name}`;
const pageLink = (ref: AccountRef, admin: AdminUser): AssistantLink[] | undefined => {
  const page = pageByKey(ref.kind === "worker" ? "workers" : "employers");
  return canOpenPage(admin, page) ? [link(page)] : undefined;
};

/** A list call the admin is not allowed to make just yields nothing; real failures still surface. */
const allowed = async <T,>(run: () => Promise<T[]>): Promise<T[]> => {
  try {
    return await run();
  } catch (err) {
    if (err instanceof AdminApiError && err.status === 403) return [];
    throw err;
  }
};

async function findAccounts(name: string, entity: AccountActionRequest["entity"]): Promise<AccountRef[]> {
  const query = { search: name, page: 1, limit: 8 };
  const [workers, employers] = await Promise.all([
    entity === "employer" ? [] : allowed(async () => (await portalWorkersApi.list(query)).data.map(workerRef)),
    entity === "worker" ? [] : allowed(async () => (await portalEmployersApi.list(query)).data.map(employerRef)),
  ]);
  return [...employers, ...workers];
}

const describeMatch = (ref: AccountRef): string =>
  `${cap(ref.kind)}: ${ref.name}${ref.place ? `, ${ref.place}` : ""} - ${ref.status}`;

function pickAccount(matches: AccountRef[], name: string, action: AccountAction): AccountRef | null {
  const exact = matches.filter((m) => m.names.some((n) => n.toLowerCase() === name));
  if (exact.length === 1) return exact[0];
  const fits = (m: AccountRef) => (action === "suspend" ? m.status !== "suspended" : m.status === "suspended");
  const usable = (exact.length > 1 ? exact : matches).filter(fits);
  if (usable.length === 1) return usable[0];
  if (matches.length === 1) return matches[0];
  return null;
}

function prepareConfirmation(action: AccountAction, ref: AccountRef, reason: string, admin: AdminUser): AdminReply {
  const label = labelOf(ref);
  const where = ref.place ? ` in ${ref.place}` : "";
  const suspend = action === "suspend";
  return {
    text: `Please confirm: ${suspend ? "suspend" : "reactivate"} ${label}. Nothing changes until you press Confirm.`,
    confirmation: {
      requiresConfirmation: true,
      action: suspend ? "admin_suspend_account" : "admin_reactivate_account",
      title: `${suspend ? "Suspend" : "Reactivate"} ${label}`,
      summary: suspend
        ? `Suspend ${label}${where}. Reason: "${reason}". They are signed out on their next request, and this is recorded in the audit log.`
        : `Reactivate ${label}${where}. They can sign in again, and this is recorded in the audit log.`,
      details: { kind: ref.kind, id: ref.id, name: ref.name, reason: suspend ? reason : "", adminId: admin.id, preparedAt: Date.now() },
      safetyWarning: suspend ? "The account is blocked as soon as you confirm." : null,
    },
  };
}

function continueWithAccount(action: AccountAction, ref: AccountRef, reason: string, admin: AdminUser): AdminReply {
  lastAccount = { adminId: admin.id, ref };
  const label = labelOf(ref);
  if (action === "suspend") {
    if (ref.status === "suspended") {
      return {
        text: `${cap(label)} is already suspended${ref.suspensionReason ? ` (reason on record: ${ref.suspensionReason})` : ""}.`,
        links: pageLink(ref, admin),
      };
    }
    if (ref.kind === "employer" && (ref.status === "pending" || ref.status === "rejected")) {
      return {
        text: `${cap(label)} is ${ref.status === "pending" ? "still waiting for approval" : "already rejected"}, so there is no active account to suspend. Approve or reject it from the Employers screen instead.`,
        links: pageLink(ref, admin),
      };
    }
    if (reason.trim().length < 5) {
      accountDraft = { adminId: admin.id, at: Date.now(), action, entity: ref.kind, stage: "reason", target: ref };
      return {
        text: `I can suspend ${label}. What reason should I record? It needs at least 5 characters and goes in the audit log. Say "cancel" to stop.`,
      };
    }
  } else if (ref.status !== "suspended") {
    return { text: `${cap(label)} isn't suspended (current status: ${ref.status}), so there is nothing to reactivate.`, links: pageLink(ref, admin) };
  }
  accountDraft = null;
  return prepareConfirmation(action, ref, reason.trim().slice(0, 1000), admin);
}

async function handleAccountAction(request: AccountActionRequest, admin: AdminUser): Promise<AdminReply> {
  if (!canManageUsers(admin)) {
    return {
      text: "Suspending or reactivating accounts needs the users.manage permission, which your account doesn't have. A Super Admin can grant it from Staff admins.",
    };
  }
  const verb = request.action === "suspend" ? "suspend" : "reactivate";
  accountDraft = null;

  // "activate him": the account from the previous turn, re-read so the status is current.
  if (!request.name) {
    if (!lastAccount || lastAccount.adminId !== admin.id) {
      return { text: `Which account should I ${verb}? Tell me the name, for example "${verb} Sham".` };
    }
    const previous = lastAccount.ref;
    const fresh = (await findAccounts(previous.names[0] || previous.name, previous.kind)).find((m) => m.id === previous.id);
    return continueWithAccount(request.action, fresh ?? previous, request.reason, admin);
  }

  const matches = await findAccounts(request.name, request.entity);
  if (!matches.length) {
    return {
      text: `I couldn't find a worker or employer matching "${request.name}". Check the spelling, or search for them on the Workers or Employers screen.`,
      links: [canOpenPage(admin, pageByKey("employers")) && link(pageByKey("employers")), canOpenPage(admin, pageByKey("workers")) && link(pageByKey("workers"))].filter(Boolean) as AssistantLink[],
    };
  }
  const chosen = pickAccount(matches, request.name, request.action);
  if (!chosen) {
    accountDraft = { adminId: admin.id, at: Date.now(), action: request.action, entity: request.entity, stage: "pick" };
    return {
      text: `${fmt(matches.length)} accounts match "${request.name}". Which one should I ${verb}? Reply with the fuller name.`,
      bullets: matches.slice(0, 5).map(describeMatch),
    };
  }
  return continueWithAccount(request.action, chosen, request.reason, admin);
}

/** Continues a half-finished account request (the reason, or which of several matches). Null = not a continuation. */
async function continueAccountDraft(rawText: string, intent: AdminIntent, admin: AdminUser): Promise<AdminReply | null> {
  if (!accountDraft) return null;
  if (accountDraft.adminId !== admin.id || Date.now() - accountDraft.at > DRAFT_TTL_MS) {
    accountDraft = null;
    return null;
  }
  const draft = accountDraft;
  const plain = rawText.trim().toLowerCase();
  if (CANCEL_WORDS.test(plain)) {
    accountDraft = null;
    return { text: "Okay, cancelled. Nothing was changed.", cancelsConfirmation: true };
  }
  if (intent.type === "account_action") return null;
  if (draft.stage === "reason" && draft.target) {
    if (!canManageUsers(admin)) return null;
    accountDraft = null;
    return continueWithAccount(draft.action, draft.target, rawText.trim().slice(0, 1000), admin);
  }
  if (draft.stage === "pick" && plain.length > 0 && plain.length <= 60) {
    return handleAccountAction({ action: draft.action, entity: draft.entity, name: plain.replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim(), pronoun: false, reason: "" }, admin);
  }
  return null;
}

/**
 * Runs a confirmed card. Called only from the HUD's Confirm button. Re-checks the permission, the admin
 * and the age of the card, then uses the same Admin API calls as the Workers / Employers screens (the
 * server re-checks users.manage, CSRF and writes the audit log).
 */
export async function executeAdminAction(
  admin: AdminUser | null,
  action: string,
  details: Record<string, unknown>,
): Promise<{ message: string; kind: AccountKind; id: string; status: "suspended" | "active" }> {
  if (action !== "admin_suspend_account" && action !== "admin_reactivate_account") throw new Error("I can't run that action.");
  if (!admin || !canManageUsers(admin)) throw new Error("Your account can't suspend or reactivate accounts.");
  if (details.adminId !== admin.id) throw new Error("This request was prepared for a different admin session. Please ask me again.");
  if (Date.now() - Number(details.preparedAt || 0) > CONFIRM_TTL_MS) throw new Error("This confirmation expired. Please ask me again.");
  const kind = details.kind;
  const id = typeof details.id === "string" ? details.id : "";
  const name = typeof details.name === "string" ? details.name : "the account";
  if ((kind !== "worker" && kind !== "employer") || !id) throw new Error("That request was incomplete. Please ask me again.");

  const api = kind === "worker" ? portalWorkersApi : portalEmployersApi;
  if (action === "admin_suspend_account") {
    const reason = typeof details.reason === "string" ? details.reason.trim() : "";
    if (reason.length < 5) throw new Error("A suspension needs a clear reason (at least 5 characters).");
    await api.suspend(id, reason);
  } else {
    await api.reactivate(id);
  }
  const suspended = action === "admin_suspend_account";
  dashboardCache = null;
  if (lastAccount?.ref.id === id) lastAccount = { ...lastAccount, ref: { ...lastAccount.ref, status: suspended ? "suspended" : "active" } };
  return {
    message: `${cap(kind)} ${name} has been ${suspended ? "suspended" : "reactivated"}.`,
    kind,
    id,
    status: suspended ? "suspended" : "active",
  };
}

// ── Role profile pieces: suggestions, permissions ──────────────────────────────

const SIGNED_OUT_CHIPS = ["I can't sign in", "I lost my authenticator", "What can you help with?"];

/** Suggestion chips for the HUD: page-aware and limited to what this admin may open. */
export function adminSuggestions(admin: AdminUser | null, pathname: string): string[] {
  if (!admin) return SIGNED_OUT_CHIPS;
  const allowed = accessiblePages(admin).map((p) => p.key);
  const here = pageForPath(pathname)?.key;
  const chips: string[] = [];
  const add = (key: string | null, text: string) => {
    if (chips.length < 4 && !chips.includes(text) && (key === null || allowed.includes(key))) chips.push(text);
  };

  if (here === "reports") add("reports", "How do I work through a report?");
  if (here === "workers") add("workers", "How do I suspend an account?");
  if (here === "employers") add("employers", "How do I approve an employer?");
  if (here === "jobs") add("jobs", "How do I moderate a job?");
  if (here === "settings") add("settings", "How do I turn on maintenance mode?");
  if (here === "analytics") add("analytics", "How do I export data?");
  if (here === "audit") add("audit", "How do I find who changed something?");
  if (here === "admins") add("admins", "How do I add a staff admin?");

  add(null, "What needs my attention?");
  add("dashboard", "Platform snapshot");
  add("dashboard", "Recent signups");
  add(null, "What can I access?");
  return chips;
}

export function adminRoleLabel(admin: AdminUser | null): string {
  if (!admin) return "Sign-in help";
  return admin.accountType === "super_admin" ? "Super Admin" : "Staff Admin";
}

const noAccess = (page: AdminPage): AdminReply => ({
  text: page.superOnly
    ? `${page.label} is available to the Super Admin only.`
    : `Your account doesn't have access to ${page.label}${page.permission ? ` (it needs the ${page.permission} permission)` : ""}. A Super Admin can grant it from Staff admins.`,
});

function attentionLines(badges: PortalBadges) {
  const lines: string[] = [];
  const links: AssistantLink[] = [];
  if (typeof badges.reports === "number") {
    lines.push(badges.reports ? `${plural(badges.reports, "open report")} (appeals included)` : "No open reports");
    if (badges.reports) links.push(link(pageByKey("reports")));
  }
  if (typeof badges.employers === "number") {
    lines.push(badges.employers ? `${plural(badges.employers, "employer")} not yet verified` : "No employers waiting for verification");
    if (badges.employers) links.push(link(pageByKey("employers")));
  }
  if (typeof badges.jobs === "number") {
    lines.push(badges.jobs ? `${plural(badges.jobs, "job")} waiting for moderation` : "No jobs waiting for moderation");
    if (badges.jobs) links.push(link(pageByKey("jobs")));
  }
  const total = (badges.reports ?? 0) + (badges.employers ?? 0) + (badges.jobs ?? 0);
  return { lines, links, total, any: lines.length > 0 };
}

// ── Greeting ───────────────────────────────────────────────────────────────────

function guestReply(): AdminReply {
  return {
    text: "Hi, I'm JARVIS for the HireMate Admin Portal. Sign in to see live platform numbers and get help with admin tasks. Until then I can help you get into your account.",
    bullets: LOGIN_HELP.slice(0, 3),
  };
}

export async function greetAdmin(ctx: AdminEngineContext): Promise<AdminReply> {
  const { admin } = ctx;
  if (!admin) return guestReply();
  const first = admin.name.trim().split(/\s+/)[0] || "there";
  let line = `${greetingWord(periodOf(new Date()))}, ${first}. I'm JARVIS, your HireMate Admin Assistant. You're signed in as ${adminRoleLabel(admin)}.`;
  const links: AssistantLink[] = [];
  let bullets: string[] | undefined;
  try {
    const attention = attentionLines(await getBadges());
    if (attention.any) {
      if (attention.total === 0) {
        line += " Your review queues are clear.";
      } else {
        line += " Here is what is waiting for you:";
        bullets = attention.lines.filter((l) => !l.startsWith("No "));
        links.push(...attention.links);
      }
    }
  } catch {
    /* the greeting still works without live counts */
  }
  line += " Ask me about the dashboard, workers, employers, jobs, applications, reports, settings or how to do an admin task.";
  return { text: line, bullets, links };
}

// ── Answers ────────────────────────────────────────────────────────────────────

function guestAnswer(intent: AdminIntent): AdminReply {
  switch (intent.type) {
    case "greeting":
    case "help":
      return guestReply();
    case "login_help":
      return { text: "Getting into the admin portal:", bullets: LOGIN_HELP };
    case "how_to":
      if (intent.topic === "mfa") return { text: `${HOW_TO.mfa.title}:`, bullets: HOW_TO.mfa.steps };
      return { text: "Please sign in first - I only share admin guidance and platform data with a signed-in admin." };
    case "out_of_scope":
      return { text: "That isn't something I handle in the Admin Portal. I can help you sign in to your admin account." };
    default:
      return {
        text: "Please sign in first - I only share admin guidance and platform data with a signed-in admin. I can help with sign-in, two-factor codes and account recovery right now.",
      };
  }
}

/** Answers one admin message. Never throws: failures become a short, polite reply. */
export async function respondToAdmin(rawText: string, ctx: AdminEngineContext): Promise<AdminReply> {
  const { admin, pathname } = ctx;
  const intent = detectIntent(rawText.trim().slice(0, 300));
  if (!admin) return guestAnswer(intent);

  const can = (key: string): boolean => {
    const page = ADMIN_PAGES.find((p) => p.key === key);
    return !!page && canOpenPage(admin, page);
  };
  const unavailable: AdminReply = { text: "I couldn't load live data just now. Please try again in a moment." };
  const guarded = async (key: string, run: () => Promise<AdminReply>): Promise<AdminReply> => {
    if (!can(key)) return noAccess(pageByKey(key));
    try {
      return await run();
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 403) return noAccess(pageByKey(key));
      return unavailable;
    }
  };

  try {
    const continued = await continueAccountDraft(rawText, intent, admin);
    if (continued) return continued;
  } catch (err) {
    accountDraft = null;
    if (err instanceof AdminApiError && err.status === 403) return { text: "Your account doesn't have permission to look those accounts up." };
    return unavailable;
  }

  if (intent.type === "unknown" && CANCEL_WORDS.test(rawText.trim().toLowerCase()) && rawText.trim().split(/\s+/).length <= 3) {
    return { text: "Okay. Nothing was changed.", cancelsConfirmation: true };
  }

  switch (intent.type) {
    case "greeting":
      return greetAdmin(ctx);

    case "account_action":
      try {
        return await handleAccountAction(intent.request, admin);
      } catch (err) {
        if (err instanceof AdminApiError && err.status === 403) return { text: "Your account doesn't have permission to look those accounts up." };
        return unavailable;
      }

    case "help": {
      const names = accessiblePages(admin).map((p) => p.label);
      return {
        text: canManageUsers(admin)
          ? "I explain, report live numbers and take you to the right screen. I can also suspend or reactivate a worker or employer, but only after you press Confirm on a card. I never approve, reject or edit anything else."
          : "I'm read-only for your account: I explain, report live numbers and take you to the right screen. Suspending needs the users.manage permission.",
        bullets: [
          ...(canManageUsers(admin) ? ['Account actions: "suspend Saurabh", "reactivate Sham because ..." (you confirm on a card)'] : []),
          "Live numbers: platform snapshot, what needs attention, suspended accounts, work progress, growth, categories, locations, recent signups",
          'Navigation: "open reports", "go to settings"',
          "How-to: approving employers, suspending accounts, handling reports, moderating jobs, exports, maintenance mode, staff admins",
          `You can open: ${names.join(", ")}`,
        ],
      };
    }

    case "my_access": {
      const pages = accessiblePages(admin);
      const isSuper = admin.accountType === "super_admin";
      return {
        text: isSuper
          ? "You are the Super Admin, so you can open every screen, including Staff admins."
          : `You are a Staff Admin. You can open ${pages.length} screens:`,
        bullets: isSuper ? undefined : pages.map((p) => p.label),
        links: isSuper ? undefined : pages.slice(0, 6).map(link),
      };
    }

    case "permissions":
      return { text: "How admin access works:", bullets: PERMISSIONS_EXPLAINED, links: can("admins") ? [link(pageByKey("admins"))] : undefined };

    case "login_help":
      return { text: "You're already signed in. If you need to sort out sign-in for someone else:", bullets: LOGIN_HELP, links: [link(pageByKey("security"))] };

    case "how_to": {
      const guide = HOW_TO[intent.topic];
      const page = pageByKey(guide.pageKey);
      return {
        text: `${guide.title} (needs ${guide.needs}):`,
        bullets: guide.steps,
        links: canOpenPage(admin, page) ? [link(page)] : undefined,
      };
    }

    case "navigate": {
      if (!canOpenPage(admin, intent.page)) return noAccess(intent.page);
      if (pathname === intent.page.href) return { text: `You're already on ${intent.page.label}.` };
      return { text: `Opening ${intent.page.label}.`, navigateTo: intent.page.href };
    }

    case "explain_page": {
      const page = intent.page;
      const open = canOpenPage(admin, page);
      return {
        text: `${page.label}: ${page.summary}`,
        links: open ? [link(page)] : undefined,
        bullets: open ? undefined : [noAccess(page).text],
      };
    }

    case "pending":
      try {
        const attention = attentionLines(await getBadges());
        if (!attention.any) {
          return { text: "Your account has no review queues (reports, employer verification or job moderation), so there is nothing to action from here." };
        }
        return {
          text: attention.total === 0 ? "All clear - every queue you can see is empty." : "Here is what needs your attention:",
          bullets: attention.lines,
          links: attention.links,
        };
      } catch {
        return unavailable;
      }

    case "platform_stats":
      return guarded("dashboard", async () => {
        const { stats } = await getDashboard(admin);
        return {
          text: "Platform snapshot (live):",
          bullets: [
            `${plural(stats.totalWorkers, "worker")} and ${plural(stats.totalEmployers, "employer")}`,
            `${plural(stats.totalJobs, "job")} - ${fmt(stats.activeJobs)} active, ${fmt(stats.pendingJobs)} waiting for moderation`,
            `${plural(stats.totalApplications, "application")} - ${fmt(stats.pendingApplications)} pending with employers`,
            `Work: ${fmt(stats.activeWork)} active, ${fmt(stats.completedWork)} completed`,
            `${plural(stats.suspendedAccounts, "suspended account")}`,
          ],
          links: [link(pageByKey("dashboard"))],
        };
      });

    case "suspended":
      return guarded("dashboard", async () => {
        const { stats } = await getDashboard(admin);
        let bullets: string[] | undefined;
        if (stats.suspendedAccounts) {
          try {
            const query = { status: "suspended", page: 1, limit: 5 };
            const [workers, employers] = await Promise.all([
              can("workers") ? allowed(async () => (await portalWorkersApi.list(query)).data.map(workerRef)) : [],
              can("employers") ? allowed(async () => (await portalEmployersApi.list(query)).data.map(employerRef)) : [],
            ]);
            const rows = [...employers, ...workers].map((r) => `${cap(r.kind)}: ${r.name}${r.place ? `, ${r.place}` : ""}`);
            if (rows.length) bullets = rows;
          } catch {
            /* the counts alone are still a good answer */
          }
        }
        return {
          bullets,
          text: stats.suspendedAccounts
            ? `${plural(stats.suspendedAccounts, "account is", "accounts are")} currently suspended: ${fmt(stats.suspendedWorkers)} worker${stats.suspendedWorkers === 1 ? "" : "s"} and ${fmt(stats.suspendedEmployers)} employer${stats.suspendedEmployers === 1 ? "" : "s"}.${canManageUsers(admin) ? ' Say "reactivate <name>" to restore one.' : ""}`
            : "No accounts are suspended right now.",
          links: [can("workers") && link(pageByKey("workers")), can("employers") && link(pageByKey("employers"))].filter(Boolean) as AssistantLink[],
        };
      });

    case "work_stats":
      return guarded("dashboard", async () => {
        const { stats, workBreakdown } = await getDashboard(admin);
        return {
          text: `${fmt(stats.activeWork)} work ${stats.activeWork === 1 ? "record is" : "records are"} active and ${fmt(stats.completedWork)} completed.`,
          bullets: workBreakdown.filter((row) => row.value > 0).map((row) => `${row.name}: ${fmt(row.value)}`),
          links: can("work") ? [link(pageByKey("work"))] : undefined,
        };
      });

    case "growth":
      return guarded("dashboard", async () => {
        const data = await getDashboard(admin);
        const sum = (points: { value: number }[]) => points.reduce((total, p) => total + p.value, 0);
        return {
          text: `New in the last ${data.rangeDays} days:`,
          bullets: [
            plural(sum(data.trends.workers), "new worker"),
            plural(sum(data.trends.employers), "new employer"),
            plural(sum(data.trends.jobs), "new job"),
            plural(sum(data.trends.applications), "new application"),
          ],
          links: can("analytics") ? [link(pageByKey("analytics"))] : [link(pageByKey("dashboard"))],
        };
      });

    case "categories":
      return guarded("dashboard", async () => {
        const { categories } = await getDashboard(admin);
        if (!categories.length) return { text: "There is no job category data yet." };
        return {
          text: "Top job categories:",
          bullets: categories.slice(0, 6).map((row) => `${row.name}: ${plural(row.value, "job")}`),
          links: [link(pageByKey("dashboard"))],
        };
      });

    case "locations":
      return guarded("dashboard", async () => {
        const { topLocations } = await getDashboard(admin);
        if (!topLocations.length) return { text: "There is no location data yet." };
        return {
          text: "Busiest locations:",
          bullets: topLocations.slice(0, 6).map((row) => `${row.name}: ${fmt(row.value)}`),
          links: [link(pageByKey("dashboard"))],
        };
      });

    case "recent":
      return guarded("dashboard", async () => {
        const { recent } = await getDashboard(admin);
        const want = intent.entity;
        const bullets: string[] = [];
        // Names and titles only - no phone numbers, emails or IDs are repeated in chat.
        if (want === "any" || want === "workers")
          recent.workers.slice(0, 3).forEach((w) => bullets.push(`Worker: ${w.fullName}${w.city ? `, ${w.city}` : ""}`));
        if (want === "any" || want === "employers")
          recent.employers.slice(0, 3).forEach((e) => bullets.push(`Employer: ${e.companyName}${e.verified ? "" : " (not yet verified)"}`));
        if (want === "any" || want === "jobs")
          recent.jobs.slice(0, 3).forEach((j) => bullets.push(`Job: ${j.title}${j.location ? ` in ${j.location}` : ""}`));
        if (want === "any" || want === "applications")
          recent.applications.slice(0, 3).forEach((a) => bullets.push(`Application: ${a.worker?.fullName ?? "A worker"} for ${a.job?.title ?? "a job"}`));
        if (!bullets.length) return { text: "Nothing new to show yet." };
        return {
          text: "Most recent activity:",
          bullets,
          links: want === "any" ? [link(pageByKey("dashboard"))] : can(want) ? [link(pageByKey(want))] : undefined,
        };
      });

    case "out_of_scope":
      return {
        text: "That isn't something I handle in the Admin Portal. I can report live platform numbers, show what needs your attention, explain admin tasks and take you to any screen you have access to.",
      };

    default:
      return {
        text: 'I didn\'t catch that. Try "what needs my attention?", "platform snapshot", "open reports" or "how do I approve an employer?".',
      };
  }
}

// ── Adapter: AdminReply → the shape the shared JARVIS pipeline already handles ──

export interface AdminAssistantResponse {
  /** Full text shown in the HUD (bullets flattened). */
  reply: string;
  /** Short text for voice, so bullet lists are not read out in full. */
  spokenReply: string;
  links?: AssistantLink[];
  action?: { type: string; route?: string } | AdminConfirmation;
}

export function toAssistantResponse(reply: AdminReply): AdminAssistantResponse {
  const bullets = reply.bullets?.length ? `\n${reply.bullets.map((b) => `• ${b}`).join("\n")}` : "";
  return {
    reply: `${reply.text}${bullets}`,
    spokenReply: reply.text,
    links: reply.links,
    action:
      reply.confirmation ??
      (reply.cancelsConfirmation ? { type: "cancel_confirmation" } : reply.navigateTo ? { type: "navigate", route: reply.navigateTo } : undefined),
  };
}