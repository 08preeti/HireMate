"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FiCompass, FiSend, FiX } from "react-icons/fi";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { AdminApiError } from "@/services/adminApi";
import { portalBadgesApi, portalDashboardApi } from "@/services/adminPortalApi";
import { isAdminPublicRoute } from "@/lib/adminRoute";
import { cn } from "@/lib/cn";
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
import type { PortalBadges, PortalDashboard } from "@/types/adminPortal";

interface ChatLink {
  label: string;
  href: string;
}

interface Reply {
  text: string;
  bullets?: string[];
  links?: ChatLink[];
  navigateTo?: string;
}

interface ChatMessage extends Reply {
  id: string;
  role: "assistant" | "user";
}

const DASHBOARD_TTL_MS = 60_000;
const fmt = (value: number): string =>
  new Intl.NumberFormat("en-IN").format(value);
const plural = (n: number, one: string, many = `${one}s`): string =>
  `${fmt(n)} ${n === 1 ? one : many}`;
const link = (page: AdminPage): ChatLink => ({
  label: page.label,
  href: page.href,
});
const pageByKey = (key: string): AdminPage =>
  ADMIN_PAGES.find((p) => p.key === key) ?? ADMIN_PAGES[0];

const SIGNED_OUT_CHIPS = [
  "I can't sign in",
  "I lost my authenticator",
  "What can you help with?",
];

function chipsFor(admin: AdminUser | null, pathname: string): string[] {
  if (!admin) return SIGNED_OUT_CHIPS;
  const allowed = accessiblePages(admin).map((p) => p.key);
  const here = pageForPath(pathname)?.key;
  const chips: string[] = [];
  const add = (key: string | null, text: string) => {
    if (
      chips.length < 4 &&
      !chips.includes(text) &&
      (key === null || allowed.includes(key))
    )
      chips.push(text);
  };

  if (here === "reports") add("reports", "How do I work through a report?");
  if (here === "workers") add("workers", "How do I suspend an account?");
  if (here === "employers") add("employers", "How do I approve an employer?");
  if (here === "jobs") add("jobs", "How do I moderate a job?");
  if (here === "settings")
    add("settings", "How do I turn on maintenance mode?");
  if (here === "analytics") add("analytics", "How do I export data?");
  if (here === "audit") add("audit", "How do I find who changed something?");
  if (here === "admins") add("admins", "How do I add a staff admin?");

  add(null, "What needs my attention?");
  add("dashboard", "Platform snapshot");
  add("dashboard", "Recent signups");
  add(null, "What can I access?");
  return chips;
}

export default function AdminAssistant() {
  const { admin, status } = useAdminAuth();
  const pathname = usePathname() ?? "";
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const adminId = admin?.id ?? null;
  const signedIn = status === "authenticated" && !!admin;
  // Visible on the login/recover screens (signed-out help only) and on every signed-in admin page.
  const visible =
    signedIn || (status === "unauthenticated" && isAdminPublicRoute(pathname));

  const mode = signedIn ? "admin" : "guest";
  const sessionRef = useRef(0);
  const dashboardCache = useRef<{
    adminId: string;
    at: number;
    data: PortalDashboard;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(0);
  useEffect(() => {
    sessionRef.current += 1;
    dashboardCache.current = null;
    setMessages([]);
    setInput("");
    setBusy(false);
    setOpen(false);
  }, [adminId, mode]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const getDashboard = useCallback(async (): Promise<PortalDashboard> => {
    const cached = dashboardCache.current;
    if (
      cached &&
      cached.adminId === adminId &&
      Date.now() - cached.at < DASHBOARD_TTL_MS
    )
      return cached.data;
    const response = await portalDashboardApi.overview(30);
    if (adminId)
      dashboardCache.current = { adminId, at: Date.now(), data: response.data };
    return response.data;
  }, [adminId]);

  const getBadges = useCallback(
    async (): Promise<PortalBadges> => (await portalBadgesApi.get()).data ?? {},
    [],
  );

  const can = useCallback(
    (key: string): boolean => {
      const page = ADMIN_PAGES.find((p) => p.key === key);
      return !!page && canOpenPage(admin, page);
    },
    [admin],
  );

  const noAccess = useCallback(
    (page: AdminPage): Reply => ({
      text: page.superOnly
        ? `${page.label} is available to the Super Admin only.`
        : `Your account doesn't have access to ${page.label}${page.permission ? ` (it needs the ${page.permission} permission)` : ""}. A Super Admin can grant it from Staff admins.`,
    }),
    [],
  );

  const attentionLines = useCallback((badges: PortalBadges) => {
    const lines: string[] = [];
    const links: ChatLink[] = [];
    if (typeof badges.reports === "number") {
      lines.push(
        badges.reports
          ? `${plural(badges.reports, "open report")} (appeals included)`
          : "No open reports",
      );
      if (badges.reports) links.push(link(pageByKey("reports")));
    }
    if (typeof badges.employers === "number") {
      lines.push(
        badges.employers
          ? `${plural(badges.employers, "employer")} not yet verified`
          : "No employers waiting for verification",
      );
      if (badges.employers) links.push(link(pageByKey("employers")));
    }
    if (typeof badges.jobs === "number") {
      lines.push(
        badges.jobs
          ? `${plural(badges.jobs, "job")} waiting for moderation`
          : "No jobs waiting for moderation",
      );
      if (badges.jobs) links.push(link(pageByKey("jobs")));
    }
    const total =
      (badges.reports ?? 0) + (badges.employers ?? 0) + (badges.jobs ?? 0);
    return { lines, links, total, any: lines.length > 0 };
  }, []);

  const buildGreeting = useCallback(async (): Promise<Reply> => {
    if (!admin) return guestReply();
    const first = admin.name.trim().split(/\s+/)[0] || "there";
    const role =
      admin.accountType === "super_admin" ? "Super Admin" : "Staff Admin";
    const here = pageForPath(pathname);
    let line = `${greetingWord(periodOf(new Date()))}, ${first}. I'm the HireMate Admin Assistant. You're signed in as ${role}${here ? ` and viewing ${here.label}` : ""}.`;
    const links: ChatLink[] = [];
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
    } catch {}
    line +=
      " Ask me about the dashboard, workers, employers, jobs, applications, reports, settings or how to do an admin task.";
    return { text: line, bullets, links };
  }, [admin, pathname, attentionLines, getBadges]);

  const answer = useCallback(
    async (intent: AdminIntent): Promise<Reply> => {
      if (mode === "guest") return guestAnswer(intent);

      const unavailable: Reply = {
        text: "I couldn't load live data just now. Please try again in a moment.",
      };
      const guarded = async (
        key: string,
        run: () => Promise<Reply>,
      ): Promise<Reply> => {
        if (!can(key)) return noAccess(pageByKey(key));
        try {
          return await run();
        } catch (err) {
          if (err instanceof AdminApiError && err.status === 403)
            return noAccess(pageByKey(key));
          return unavailable;
        }
      };

      switch (intent.type) {
        case "greeting":
          return buildGreeting();

        case "help": {
          const names = accessiblePages(admin).map((p) => p.label);
          return {
            text: "I'm read-only: I explain, report live numbers and take you to the right screen. I never approve, suspend or change anything for you.",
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
          const isSuper = admin?.accountType === "super_admin";
          return {
            text: isSuper
              ? "You are the Super Admin, so you can open every screen, including Staff admins."
              : `You are a Staff Admin. You can open ${pages.length} screens:`,
            bullets: isSuper ? undefined : pages.map((p) => p.label),
            links: isSuper ? undefined : pages.slice(0, 6).map(link),
          };
        }

        case "permissions":
          return {
            text: "How admin access works:",
            bullets: PERMISSIONS_EXPLAINED,
            links: can("admins") ? [link(pageByKey("admins"))] : undefined,
          };

        case "login_help":
          return {
            text: "You're already signed in. If you need to sort out sign-in for someone else:",
            bullets: LOGIN_HELP,
            links: [link(pageByKey("security"))],
          };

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
          if (pathname === intent.page.href)
            return { text: `You're already on ${intent.page.label}.` };
          return {
            text: `Opening ${intent.page.label}.`,
            navigateTo: intent.page.href,
          };
        }

        case "explain_page": {
          const page = intent.page;
          return {
            text: `${page.label}: ${page.summary}`,
            links: canOpenPage(admin, page) ? [link(page)] : undefined,
            bullets: canOpenPage(admin, page)
              ? undefined
              : [noAccess(page).text],
          };
        }

        case "pending":
          try {
            const attention = attentionLines(await getBadges());
            if (!attention.any) {
              return {
                text: "Your account has no review queues (reports, employer verification or job moderation), so there is nothing to action from here.",
              };
            }
            return {
              text:
                attention.total === 0
                  ? "All clear - every queue you can see is empty."
                  : "Here is what needs your attention:",
              bullets: attention.lines,
              links: attention.links,
            };
          } catch {
            return unavailable;
          }

        case "platform_stats":
          return guarded("dashboard", async () => {
            const { stats } = await getDashboard();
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
            const { stats } = await getDashboard();
            return {
              text: stats.suspendedAccounts
                ? `${plural(stats.suspendedAccounts, "account is", "accounts are")} currently suspended: ${fmt(stats.suspendedWorkers)} worker${stats.suspendedWorkers === 1 ? "" : "s"} and ${fmt(stats.suspendedEmployers)} employer${stats.suspendedEmployers === 1 ? "" : "s"}.`
                : "No accounts are suspended right now.",
              links: [
                can("workers") && link(pageByKey("workers")),
                can("employers") && link(pageByKey("employers")),
              ].filter(Boolean) as ChatLink[],
            };
          });

        case "work_stats":
          return guarded("dashboard", async () => {
            const { stats, workBreakdown } = await getDashboard();
            return {
              text: `${fmt(stats.activeWork)} work ${stats.activeWork === 1 ? "record is" : "records are"} active and ${fmt(stats.completedWork)} completed.`,
              bullets: workBreakdown
                .filter((row) => row.value > 0)
                .map((row) => `${row.name}: ${fmt(row.value)}`),
              links: can("work") ? [link(pageByKey("work"))] : undefined,
            };
          });

        case "growth":
          return guarded("dashboard", async () => {
            const data = await getDashboard();
            const sum = (points: { value: number }[]) =>
              points.reduce((total, p) => total + p.value, 0);
            return {
              text: `New in the last ${data.rangeDays} days:`,
              bullets: [
                plural(sum(data.trends.workers), "new worker"),
                plural(sum(data.trends.employers), "new employer"),
                plural(sum(data.trends.jobs), "new job"),
                plural(sum(data.trends.applications), "new application"),
              ],
              links: can("analytics")
                ? [link(pageByKey("analytics"))]
                : [link(pageByKey("dashboard"))],
            };
          });

        case "categories":
          return guarded("dashboard", async () => {
            const { categories } = await getDashboard();
            if (!categories.length)
              return { text: "There is no job category data yet." };
            return {
              text: "Top job categories:",
              bullets: categories
                .slice(0, 6)
                .map((row) => `${row.name}: ${plural(row.value, "job")}`),
              links: [link(pageByKey("dashboard"))],
            };
          });

        case "locations":
          return guarded("dashboard", async () => {
            const { topLocations } = await getDashboard();
            if (!topLocations.length)
              return { text: "There is no location data yet." };
            return {
              text: "Busiest locations:",
              bullets: topLocations
                .slice(0, 6)
                .map((row) => `${row.name}: ${fmt(row.value)}`),
              links: [link(pageByKey("dashboard"))],
            };
          });

        case "recent":
          return guarded("dashboard", async () => {
            const { recent } = await getDashboard();
            const want = intent.entity;
            const bullets: string[] = [];

            if (want === "any" || want === "workers")
              recent.workers
                .slice(0, 3)
                .forEach((w) =>
                  bullets.push(
                    `Worker: ${w.fullName}${w.city ? `, ${w.city}` : ""}`,
                  ),
                );
            if (want === "any" || want === "employers")
              recent.employers
                .slice(0, 3)
                .forEach((e) =>
                  bullets.push(
                    `Employer: ${e.companyName}${e.verified ? "" : " (not yet verified)"}`,
                  ),
                );
            if (want === "any" || want === "jobs")
              recent.jobs
                .slice(0, 3)
                .forEach((j) =>
                  bullets.push(
                    `Job: ${j.title}${j.location ? ` in ${j.location}` : ""}`,
                  ),
                );
            if (want === "any" || want === "applications")
              recent.applications
                .slice(0, 3)
                .forEach((a) =>
                  bullets.push(
                    `Application: ${a.worker?.fullName ?? "A worker"} for ${a.job?.title ?? "a job"}`,
                  ),
                );
            if (!bullets.length) return { text: "Nothing new to show yet." };
            return {
              text: "Most recent activity:",
              bullets,
              links:
                want === "any"
                  ? [link(pageByKey("dashboard"))]
                  : can(want)
                    ? [link(pageByKey(want))]
                    : undefined,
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
    },
    [
      admin,
      attentionLines,
      buildGreeting,
      can,
      getBadges,
      getDashboard,
      mode,
      noAccess,
      pathname,
    ],
  );

  const push = useCallback((message: Omit<ChatMessage, "id">) => {
    setMessages((prev) => [...prev, { ...message, id: `m${++idRef.current}` }]);
  }, []);

  const ask = useCallback(
    async (raw: string) => {
      const text = raw.trim().slice(0, 300);
      if (!text || busy) return;
      const session = sessionRef.current;
      setInput("");
      push({ role: "user", text });
      setBusy(true);
      try {
        const reply = await answer(detectIntent(text));
        if (session !== sessionRef.current) return;
        push({ role: "assistant", ...reply });
        if (reply.navigateTo) router.push(reply.navigateTo);
      } finally {
        if (session === sessionRef.current) setBusy(false);
      }
    },
    [answer, busy, push, router],
  );

  const greeted = useRef(false);
  useEffect(() => {
    greeted.current = false;
  }, [adminId, mode]);
  useEffect(() => {
    if (!open || greeted.current || messages.length > 0 || !visible) return;
    greeted.current = true;
    const session = sessionRef.current;
    setBusy(true);
    (mode === "admin" ? buildGreeting() : Promise.resolve(guestReply())).then(
      (reply) => {
        if (session !== sessionRef.current) return;
        push({ role: "assistant", ...reply });
        setBusy(false);
      },
    );
  }, [open, messages.length, visible, mode, buildGreeting, push]);

  const chips = useMemo(() => chipsFor(admin, pathname), [admin, pathname]);

  if (!visible) return null;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void ask(input);
  };

  return (
    <>
      {open && (
        <section
          role="dialog"
          aria-label="Admin Assistant"
          className="fixed bottom-20 right-3 z-[45] flex max-h-[min(600px,calc(100vh-7rem))] w-[380px] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white font-app text-slate-900 shadow-soft sm:right-6"
        >
          <header className="flex items-center justify-between gap-3 border-b border-slate-100 bg-navy-900 px-4 py-3 text-white">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
                <FiCompass size={16} />
              </span>
              <div className="min-w-0 leading-tight">
                <div className="truncate text-sm font-semibold">
                  Admin Assistant
                </div>
                <div className="truncate text-[11px] text-slate-300">
                  {admin
                    ? admin.accountType === "super_admin"
                      ? "Super Admin"
                      : "Staff Admin"
                    : "Sign-in help"}{" "}
                  · read-only
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Admin Assistant"
              className="rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <FiX size={16} />
            </button>
          </header>

          <div
            ref={scrollRef}
            className="flex-1 space-y-3 overflow-y-auto bg-slate-50 px-4 py-4"
            aria-live="polite"
          >
            {messages.map((message) =>
              message.role === "user" ? (
                <div key={message.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-600 px-3.5 py-2 text-sm text-white">
                    {message.text}
                  </div>
                </div>
              ) : (
                <div key={message.id} className="flex">
                  <div className="max-w-[92%] space-y-2 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-card">
                    <p className="whitespace-pre-line leading-relaxed">
                      {message.text}
                    </p>
                    {message.bullets && message.bullets.length > 0 && (
                      <ul className="list-disc space-y-1 pl-4 text-[13px] leading-snug text-slate-600">
                        {message.bullets.map((bullet, i) => (
                          <li key={i}>{bullet}</li>
                        ))}
                      </ul>
                    )}
                    {message.links && message.links.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {message.links.map((item) => (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setOpen(false)}
                            className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100"
                          >
                            Open {item.label}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ),
            )}
            {busy && (
              <div className="flex">
                <div
                  className="rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-400 shadow-card"
                  role="status"
                >
                  Checking…
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-1.5 overflow-x-auto border-t border-slate-100 bg-white px-3 py-2">
            {chips.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={busy}
                onClick={() => void ask(chip)}
                className="shrink-0 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700 disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            onSubmit={onSubmit}
            className="flex items-center gap-2 border-t border-slate-100 bg-white p-3"
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              maxLength={300}
              placeholder={
                admin
                  ? "Ask about the platform or an admin task"
                  : "Ask about signing in"
              }
              aria-label="Message the Admin Assistant"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-40"
            >
              <FiSend size={15} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? "Close Admin Assistant" : "Open Admin Assistant"}
        aria-expanded={open}
        className={cn(
          "fixed bottom-4 right-3 z-[45] inline-flex h-12 w-12 items-center justify-center rounded-full bg-navy-900 text-white shadow-lift transition hover:bg-navy-800 sm:bottom-6 sm:right-6",
          open && "ring-2 ring-brand-300",
        )}
      >
        {open ? <FiX size={20} /> : <FiCompass size={20} />}
      </button>
    </>
  );
}

function guestReply(): Reply {
  return {
    text: "Hi, I'm the HireMate Admin Assistant. Sign in to see live platform numbers and get help with admin tasks. Until then I can help you get into your account.",
    bullets: LOGIN_HELP.slice(0, 3),
  };
}

function guestAnswer(intent: AdminIntent): Reply {
  switch (intent.type) {
    case "greeting":
    case "help":
      return guestReply();
    case "login_help":
      return { text: "Getting into the admin portal:", bullets: LOGIN_HELP };
    case "how_to":
      if (intent.topic === "mfa")
        return { text: `${HOW_TO.mfa.title}:`, bullets: HOW_TO.mfa.steps };
      return {
        text: "Please sign in first - I only share admin guidance and platform data with a signed-in admin.",
      };
    case "out_of_scope":
      return {
        text: "That isn't something I handle in the Admin Portal. I can help you sign in to your admin account.",
      };
    default:
      return {
        text: "Please sign in first - I only share admin guidance and platform data with a signed-in admin. I can help with sign-in, two-factor codes and account recovery right now.",
      };
  }
}
