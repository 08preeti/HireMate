"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  FiBell,
  FiBriefcase,
  FiCheckCircle,
  FiChevronDown,
  FiClock,
  FiFileText,
  FiFlag,
  FiGift,
  FiGlobe,
  FiHelpCircle,
  FiHome,
  FiLogOut,
  FiMenu,
  FiPlayCircle,
  FiSearch,
  FiSettings,
  FiShield,
  FiUser,
  FiX,
} from "react-icons/fi";
import type { IconType } from "react-icons";
import NotificationBell from "@/components/notifications/NotificationBell";
import { useFocusRecord } from "@/hooks/useFocusRecord";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { useAuth } from "@/context/AuthContext";
import { LANGUAGE_META, useLanguage } from "@/context/LanguageContext";
import { ROLE_SELECT } from "@/config/routes";
import { groupOf } from "@/lib/workerApplications";
import { profileCompletion } from "@/lib/profileCompletion";
import { localizedSkillText } from "@/i18n/jobLabels";
import { getMyJobs } from "@/services/workers";
import type { Language } from "@/types";

type BadgeKey = "applications" | "offers" | "active" | "notifications";

interface NavItem {
  path: string;
  icon: IconType;
  en: string;
  hi: string;
  mr: string;
  badge?: BadgeKey;
}

const NAV_ITEMS: NavItem[] = [
  {
    path: "/worker-dashboard",
    icon: FiHome,
    en: "Dashboard",
    hi: "डैशबोर्ड",
    mr: "डॅशबोर्ड",
  },
  {
    path: "/jobs",
    icon: FiBriefcase,
    en: "Find Jobs",
    hi: "नौकरियां खोजें",
    mr: "नोकऱ्या शोधा",
  },
  {
    path: "/my-applications",
    icon: FiFileText,
    en: "My Applications",
    hi: "मेरे आवेदन",
    mr: "माझे अर्ज",
    badge: "applications",
  },
  {
    path: "/job-offers",
    icon: FiGift,
    en: "Job Offers",
    hi: "जॉब ऑफर",
    mr: "जॉब ऑफर",
    badge: "offers",
  },
  {
    path: "/active-work",
    icon: FiPlayCircle,
    en: "Active Work",
    hi: "सक्रिय काम",
    mr: "सक्रिय कामे",
    badge: "active",
  },
  {
    path: "/work-history",
    icon: FiClock,
    en: "Work History",
    hi: "कार्य इतिहास",
    mr: "कामाचा इतिहास",
  },
  {
    path: "/worker-notifications",
    icon: FiBell,
    en: "Notifications",
    hi: "सूचनाएं",
    mr: "सूचना",
    badge: "notifications",
  },
  {
    path: "/my-reports",
    icon: FiFlag,
    en: "My Reports",
    hi: "मेरी रिपोर्ट",
    mr: "माझ्या तक्रारी",
  },
  {
    path: "/worker-profile",
    icon: FiUser,
    en: "My Profile",
    hi: "मेरी प्रोफ़ाइल",
    mr: "माझी प्रोफाइल",
  },
  {
    path: "/worker-settings",
    icon: FiSettings,
    en: "Settings",
    hi: "सेटिंग्स",
    mr: "सेटिंग्ज",
  },
  {
    path: "/worker-help",
    icon: FiHelpCircle,
    en: "Help & Support",
    hi: "सहायता",
    mr: "मदत व सहाय्य",
  },
];

const TAB_PATHS = [
  "/worker-dashboard",
  "/jobs",
  "/my-applications",
  "/worker-notifications",
];

export default function WorkerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  useFocusRecord();
  const router = useRouter();
  const { worker, logout } = useAuth();
  const { language, setLanguage, enabledLanguages } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!langOpen) return;
    const close = (e: Event) => {
      if (
        e instanceof KeyboardEvent
          ? e.key === "Escape"
          : !langRef.current?.contains(e.target as Node)
      )
        setLangOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [langOpen]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [query, setQuery] = useState("");
  const [counts, setCounts] = useState<Record<BadgeKey, number>>({
    applications: 0,
    offers: 0,
    active: 0,
    notifications: 0,
  });

  const L = (en: string, hi: string, mr: string) =>
    language === "hi" ? hi : language === "mr" ? mr : en;
  const phone = worker?.phone;

  useEffect(() => {
    if (!phone) return;
    getMyJobs(phone)
      .then((apps) => {
        const groups = apps.map(groupOf);
        setCounts((c) => ({
          ...c,
          applications: groups.filter((g) => g === "pending").length,
          offers: groups.filter((g) => g === "offers").length,
          active: groups.filter((g) => g === "confirmed").length,
        }));
      })
      .catch(() => {});
  }, [phone, pathname]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && setDrawerOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    router.push(
      query.trim() ? `/jobs?q=${encodeURIComponent(query.trim())}` : "/jobs",
    );
  };

  const { percent: profilePct } = profileCompletion(worker);
  const profileDone = profilePct === 100;

  const label = (i: NavItem) =>
    language === "hi" ? i.hi : language === "mr" ? i.mr : i.en;
  const isActive = (path: string) =>
    pathname === path || pathname.startsWith(`${path}/`);
  const initial = (worker?.name || "W").trim().charAt(0).toUpperCase();

  const handleLogout = () => {
    setConfirmLogout(false);
    logout();
    router.push(ROLE_SELECT);
  };

  const renderBadge = (item: NavItem, active: boolean) => {
    const n = item.badge ? counts[item.badge] : 0;
    if (!n) return null;
    const urgent = item.badge === "offers" || item.badge === "notifications";
    return (
      <span
        className={`ml-auto min-w-[24px] rounded-full px-2 py-0.5 text-center text-[12px] font-semibold ${urgent ? "bg-[#ef4444] text-white" : active ? "bg-[#9d7147] text-white" : "bg-white text-[#7d5836]"}`}
      >
        {n > 99 ? "99+" : n}
      </span>
    );
  };

  const navList = (
    <ul className="m-0 list-none space-y-1 p-0 lg:space-y-0.5">
      {NAV_ITEMS.map((item) => {
        const active = isActive(item.path);
        const Icon = item.icon;
        return (
          <li key={item.path}>
            <Link
              href={item.path}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14.5px] no-underline transition-colors lg:py-2 ${active ? "bg-[var(--w-sidebar-active-bg)] font-semibold text-[var(--w-sidebar-active-fg)] shadow-sm" : "text-[var(--w-sidebar-text)] hover:bg-[var(--w-sidebar-hover)]"}`}
            >
              <Icon size={19} aria-hidden="true" />
              {label(item)}
              {renderBadge(item, active)}
            </Link>
          </li>
        );
      })}
      <li>
        <button
          type="button"
          onClick={() => setConfirmLogout(true)}
          className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-[14.5px] text-[var(--w-sidebar-text)] opacity-90 transition-colors hover:bg-[var(--w-sidebar-hover)] hover:opacity-100 lg:py-2"
        >
          <FiLogOut size={19} aria-hidden="true" />{" "}
          {L("Logout", "लॉगआउट", "लॉगआउट")}
        </button>
      </li>
    </ul>
  );

  const profileHint = profileDone
    ? L(
        "Ready to get better job matches!",
        "बेहतर नौकरी मैच के लिए तैयार!",
        "चांगल्या नोकरी जुळवणीसाठी तयार!",
      )
    : L(
        "Complete your profile to get better job matches.",
        "बेहतर नौकरी के लिए प्रोफ़ाइल पूरी करें।",
        "चांगल्या नोकऱ्यांसाठी प्रोफाइल पूर्ण करा.",
      );

  const profileCard = (
    <Link
      href="/worker-profile"
      title={profileHint}
      className="block rounded-xl border border-[var(--w-border)] bg-[var(--w-surface)] px-3.5 py-2.5 no-underline transition-colors hover:bg-[var(--w-surface-subtle)]"
    >
      <div
        className={`flex items-center gap-2 text-[13.5px] font-semibold ${profileDone ? "text-[var(--w-success-text)]" : "text-[var(--w-text)]"}`}
      >
        {profileDone ? (
          <FiCheckCircle size={16} aria-hidden="true" />
        ) : (
          <FiUser size={16} aria-hidden="true" />
        )}
        {profileDone
          ? L("Profile Complete", "प्रोफ़ाइल पूरी", "प्रोफाइल पूर्ण")
          : L("Complete Profile", "प्रोफ़ाइल पूरी करें", "प्रोफाइल पूर्ण करा")}
        {!profileDone && <span className="ml-auto">{profilePct}%</span>}
      </div>
      {!profileDone && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--w-track)]">
          <div
            className="h-full rounded-full bg-[var(--w-accent)]"
            style={{ width: `${profilePct}%` }}
          />
        </div>
      )}
    </Link>
  );

  const tabs = TAB_PATHS.map((p) => NAV_ITEMS.find((i) => i.path === p)!);

  return (
    <div className="hm-worker-canvas font-app min-h-screen text-[var(--w-text)]">
      <header className="hm-worker-glass-strong sticky top-0 z-[900] flex h-[68px] items-center justify-between border-b border-[var(--w-border)] pr-4 text-[var(--w-text)] sm:pr-6 lg:pr-6">
        <div className="flex h-full items-center gap-3 pl-4 sm:pl-6 lg:w-[280px] lg:shrink-0 lg:justify-between lg:rounded-br-[24px] lg:border-r lg:border-[var(--w-sidebar-border)] lg:bg-[var(--w-sidebar)] lg:pl-5 lg:pr-4">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label={L("Open menu", "मेनू खोलें", "मेनू उघडा")}
            aria-expanded={drawerOpen}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[var(--w-text-secondary)] hover:bg-[var(--w-surface-subtle)] lg:hidden"
          >
            <FiMenu size={22} aria-hidden="true" />
          </button>
          <Link
            href="/worker-dashboard"
            className="flex items-center gap-2.5 no-underline"
          >
            <span className="flex h-[36px] w-[36px] items-center justify-center rounded-lg bg-[var(--w-accent)] text-[14px] font-extrabold tracking-tight text-white lg:bg-[var(--w-sidebar-brand-bg)] lg:text-[var(--w-sidebar-brand-fg)]">
              HM
            </span>
            <span className="hidden text-[20px] font-bold tracking-tight text-[var(--w-text)] min-[420px]:inline lg:text-white">
              HireMate
            </span>
          </Link>
        </div>

        <form
          onSubmit={submitSearch}
          className="mx-6 hidden max-w-[640px] flex-1 md:block"
        >
          <label className="hm-worker-glass-subtle flex items-center gap-3 rounded-xl px-4 py-2.5 transition-colors focus-within:border-[var(--w-accent)] focus-within:bg-[var(--w-surface)] focus-within:shadow-[0_0_0_3px_rgba(157,113,71,0.18)]">
            <FiSearch
              size={18}
              className="shrink-0 text-[var(--w-text-dim)]"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={L(
                "Search jobs by trade (e.g. Cook, Driver, Electrician), area or skill...",
                "काम, इलाके या हुनर से नौकरी खोजें…",
                "काम, परिसर किंवा कौशल्याने नोकरी शोधा…",
              )}
              aria-label={L("Search jobs", "नौकरी खोजें", "नोकरी शोधा")}
              className="w-full bg-transparent text-[14px] text-[var(--w-text)] outline-none placeholder:text-[var(--w-text-dim)]"
            />
          </label>
        </form>

        <div className="flex items-center gap-2.5 sm:gap-4">
          <div ref={langRef} className="relative">
            <button
              type="button"
              onClick={() => setLangOpen((v) => !v)}
              aria-label={L("Language", "भाषा", "भाषा")}
              aria-expanded={langOpen}
              className="hm-worker-glass-subtle flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-[14px] text-[var(--w-text)] hover:border-[var(--w-accent)]"
            >
              <FiGlobe size={16} aria-hidden="true" />
              {LANGUAGE_META[language].label}
              <FiChevronDown
                size={14}
                className={`transition-transform ${langOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
            {langOpen && (
              <ul className="absolute right-0 top-full z-50 m-0 mt-2 min-w-full w-40 list-none rounded-xl border border-[var(--w-divider)] bg-white p-1.5 shadow-lg">
                {enabledLanguages.map((code: Language) => (
                  <li key={code}>
                    <button
                      type="button"
                      aria-current={code === language}
                      onClick={() => {
                        setLanguage(code);
                        setLangOpen(false);
                      }}
                      className={`w-full cursor-pointer rounded-lg px-3 py-2 text-left text-[14px] ${code === language ? "bg-[var(--w-accent-soft)] font-semibold text-[var(--w-accent-text)]" : "text-[#1f1914] hover:bg-[var(--w-surface-hover)]"}`}
                    >
                      {LANGUAGE_META[code].label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <NotificationBell
            role="worker"
            tone="light"
            themed
            onUnreadChange={(n) =>
              setCounts((c) =>
                c.notifications === n ? c : { ...c, notifications: n },
              )
            }
          />

          <span className="hidden h-8 w-px bg-[var(--w-divider)] sm:block" />

          <div className="relative">
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className="flex cursor-pointer items-center gap-2.5 rounded-full py-1 pl-1 pr-2 hover:bg-[var(--w-surface-subtle)]"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <span className="relative flex h-[40px] w-[40px] items-center justify-center rounded-full border border-[var(--w-accent-soft-border)] bg-[var(--w-accent-soft)] text-[15px] font-bold text-[var(--w-accent-text)]">
                {initial}
                <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[var(--w-header)] bg-[#22c55e]" />
              </span>
              <span className="hidden max-w-[170px] text-left leading-tight sm:block">
                <span className="flex items-center gap-1.5 truncate text-[14px] font-semibold">
                  {worker?.name}
                  <FiChevronDown size={14} aria-hidden="true" />
                </span>
                <span className="block truncate text-[12px] font-medium text-[var(--w-accent-text)]">
                  {worker?.skills
                    ? `${localizedSkillText(worker.skills, language)} • `
                    : ""}
                  {L("Verified Active", "सत्यापित सक्रिय", "सत्यापित सक्रिय")}
                </span>
              </span>
            </button>
            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-[950]"
                  onClick={() => setMenuOpen(false)}
                />
                <div
                  role="menu"
                  className="hm-worker-glass-strong absolute right-0 z-[960] mt-2 w-52 overflow-hidden rounded-xl py-1 text-[var(--w-text)] shadow-xl"
                >
                  <Link
                    href="/worker-profile"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2.5 text-[14px] text-[var(--w-text)] no-underline hover:bg-[var(--w-surface-subtle)]"
                  >
                    <FiUser size={16} />{" "}
                    {L("My Profile", "मेरी प्रोफ़ाइल", "माझी प्रोफाइल")}
                  </Link>
                  <Link
                    href="/worker-settings"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2.5 text-[14px] text-[var(--w-text)] no-underline hover:bg-[var(--w-surface-subtle)]"
                  >
                    <FiSettings size={16} />{" "}
                    {L("Settings", "सेटिंग्स", "सेटिंग्ज")}
                  </Link>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmLogout(true);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left text-[14px] text-[var(--w-danger-text)] hover:bg-[var(--w-danger-bg)]"
                  >
                    <FiLogOut size={16} /> {L("Logout", "लॉगआउट", "लॉगआउट")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="lg:flex">
        <aside className="hidden w-[280px] shrink-0 lg:block">
          <nav
            aria-label={L(
              "Worker navigation",
              "कामगार नेविगेशन",
              "कामगार नेव्हिगेशन",
            )}
            className="hm-worker-glass-sidebar sticky top-[68px] flex h-[calc(100vh-68px)] flex-col px-3.5 py-3 text-white"
          >
            <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-color:rgba(255,255,255,0.45)_transparent] [scrollbar-width:thin]">
              {navList}
            </div>
            <div className="shrink-0 space-y-2 pt-2">
              {profileCard}
              <div
                title={L(
                  "Every gig on HireMate is protected by fair wage escrow guarantee.",
                  "हायरमेट पर हर काम उचित मज़दूरी एस्क्रो गारंटी से सुरक्षित है।",
                  "हायरमेटवरील प्रत्येक काम योग्य मजुरी एस्क्रो हमीने सुरक्षित आहे.",
                )}
              ></div>
            </div>
          </nav>
        </aside>

        <main className="min-w-0 flex-1 pb-28 lg:pb-12">{children}</main>
      </div>

      {drawerOpen && (
        <div
          className="fixed inset-0 z-[1100] lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={L("Menu", "मेनू", "मेनू")}
        >
          <div
            className="absolute inset-0 bg-[rgba(27,26,63,0.45)]"
            onClick={() => setDrawerOpen(false)}
          />
          <nav className="hm-worker-glass-sidebar absolute inset-y-0 left-0 flex w-[290px] max-w-[85vw] flex-col overflow-y-auto px-3.5 py-5 text-white shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-[18px] font-bold text-white">HireMate</span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={L("Close menu", "मेनू बंद करें", "मेनू बंद करा")}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-white hover:bg-white/15"
              >
                <FiX size={20} aria-hidden="true" />
              </button>
            </div>
            {navList}
            <div className="mt-5 shrink-0">{profileCard}</div>
          </nav>
        </div>
      )}

      <nav
        aria-label={L("Quick navigation", "त्वरित नेविगेशन", "जलद नेव्हिगेशन")}
        className="hm-worker-glass-strong fixed inset-x-0 bottom-0 z-[900] flex border-t border-[var(--w-border)] pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {tabs.map((tab) => {
          const active = isActive(tab.path);
          const Icon = tab.icon;
          const n = tab.badge ? counts[tab.badge] : 0;
          return (
            <Link
              key={tab.path}
              href={tab.path}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-1 flex-col items-center gap-1 pb-2 pt-2.5 no-underline ${active ? "text-[var(--w-accent-text)]" : "text-[var(--w-text-dim)]"}`}
            >
              <span className="relative">
                <Icon size={21} aria-hidden="true" />
                {n > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 min-w-[16px] rounded-full bg-[#ff4757] px-1 text-center text-[10px] font-bold leading-4 text-white">
                    {n > 99 ? "99+" : n}
                  </span>
                )}
              </span>
              <span className={`text-[11px] ${active ? "font-semibold" : ""}`}>
                {label(tab)}
              </span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex flex-1 cursor-pointer flex-col items-center gap-1 pb-2 pt-2.5 text-[var(--w-text-dim)]"
        >
          <FiMenu size={21} aria-hidden="true" />
          <span className="text-[11px]">{L("More", "और", "आणखी")}</span>
        </button>
      </nav>

      <ConfirmDialog
        open={confirmLogout}
        danger
        themed
        title={L("Log out?", "लॉगआउट करें?", "लॉगआउट करायचे?")}
        message={L(
          "Do you want to sign out of HireMate?",
          "क्या आप हायरमेट से साइन आउट करना चाहते हैं?",
          "तुम्हाला हायरमेटमधून साइन आउट करायचे आहे का?",
        )}
        confirmLabel={L("Logout", "लॉगआउट", "लॉगआउट")}
        cancelLabel={L("Cancel", "रद्द करें", "रद्द करा")}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={handleLogout}
      />
    </div>
  );
}
