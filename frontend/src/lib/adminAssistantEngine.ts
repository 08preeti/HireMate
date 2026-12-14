// Admin role behaviour for the ONE shared JARVIS (components/assistant + context/AssistantContext).
//
// AssistantContext picks this "brain" instead of /api/assistant when the route is /admin/*. It reads
// identity only from AdminAuthContext (passed in as `admin`), never from the Worker / Employer
// AuthContext, and every number it reports comes from the admin's own permission-checked API calls.
//
// Read-only by design: it explains, reports live numbers and navigates. Approving, suspending or
// editing always stays an explicit click on the real admin screen, so JARVIS never prepares a
// confirmation card for an admin.
import { AdminApiError } from "@/services/adminApi";
import { portalBadgesApi, portalDashboardApi } from "@/services/adminPortalApi";
import {
  ADMIN_PAGES,
  HOW_TO,
  LOGIN_HELP,
  PERMISSIONS_EXPLAINED,
  accessiblePages,
  canOpenPage,
  detectIntent,
  greetingWord,
  pageForPath,
  periodOf,
  type AdminIntent,
  type AdminPage,
} from "@/lib/adminAssistantKnowledge";
import type { AdminUser } from "@/types/admin";
import type { AssistantLink } from "@/types/assistant";
import type { PortalBadges, PortalDashboard } from "@/types/adminPortal";

export interface AdminReply {
  text: string;
  bullets?: string[];
  links?: AssistantLink[];
  navigateTo?: string;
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
}

async function getDashboard(admin: AdminUser): Promise<PortalDashboard> {
  if (dashboardCache && dashboardCache.adminId === admin.id && Date.now() - dashboardCache.at < DASHBOARD_TTL_MS) {
    return dashboardCache.data;
  }
  const response = await portalDashboardApi.overview(30);
  dashboardCache = { adminId: admin.id, at: Date.now(), data: response.data };
  return response.data;
}

const getBadges = async (): Promise<PortalBadges> => (await portalBadgesApi.get()).data ?? {};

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

  switch (intent.type) {
    case "greeting":
      return greetAdmin(ctx);

    case "help": {
      const names = accessiblePages(admin).map((p) => p.label);
      return {
        text: "I'm read-only in the Admin Portal: I explain, report live numbers and take you to the right screen. I never approve, suspend or change anything for you.",
        bullets: [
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
        return {
          text: stats.suspendedAccounts
            ? `${plural(stats.suspendedAccounts, "account is", "accounts are")} currently suspended: ${fmt(stats.suspendedWorkers)} worker${stats.suspendedWorkers === 1 ? "" : "s"} and ${fmt(stats.suspendedEmployers)} employer${stats.suspendedEmployers === 1 ? "" : "s"}.`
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
  action?: { type: string; route: string };
}

export function toAssistantResponse(reply: AdminReply): AdminAssistantResponse {
  const bullets = reply.bullets?.length ? `\n${reply.bullets.map((b) => `• ${b}`).join("\n")}` : "";
  return {
    reply: `${reply.text}${bullets}`,
    spokenReply: reply.text,
    links: reply.links,
    action: reply.navigateTo ? { type: "navigate", route: reply.navigateTo } : undefined,
  };
}
