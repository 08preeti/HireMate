"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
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
        className={`ml-auto min-w-[24px] rounded-full px-2 py-0.5 text-center text-[12px] font-semibold ${urgent ? "bg-[#e5484d] text-white" : active ? "bg-[#1f6bff] text-white" : "bg-[#edf1f7] text-[#5b6a88]"}`}
      >
        {n > 99 ? "99+" : n}
      </span>
    );
  };

  const navList = (
    <ul className="m-0 list-none space-y-1 p-0">
      {NAV_ITEMS.map((item) => {
        const active = isActive(item.path);
        const Icon = item.icon;
        return (
          <li key={item.path}>
            <Link
              href={item.path}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-[14.5px] no-underline transition-colors ${active ? "bg-[#eaf2ff] font-semibold text-[#1a4fc4]" : "text-[#5b6a88] hover:bg-[#f3f6fb] hover:text-[#0b1b3d]"}`}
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
          className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-[14.5px] text-[#5b6a88] transition-colors hover:bg-[#f3f6fb] hover:text-[#0b1b3d]"
        >
          <FiLogOut size={19} aria-hidden="true" />{" "}
          {L("Logout", "लॉगआउट", "लॉगआउट")}
        </button>
      </li>
    </ul>
  );

  const profileCard = (
    <Link
      href="/worker-profile"
      className={`mt-5 block rounded-lg border p-4 no-underline ${profileDone ? "border-[#bfe8d3] bg-[#f0fbf5]" : "border-[#e6ecf5] bg-[#f6f8fc]"}`}
    >
      <div
        className={`flex items-center gap-2 text-[14px] font-semibold ${profileDone ? "text-[#047857]" : "text-[#0b1b3d]"}`}
      >
        {profileDone ? (
          <FiCheckCircle size={16} aria-hidden="true" />
        ) : (
          <FiUser size={16} aria-hidden="true" />
        )}
        {profileDone
          ? L("Profile Complete", "प्रोफ़ाइल पूरी", "प्रोफाइल पूर्ण")
          : `${L("Profile", "प्रोफ़ाइल", "प्रोफाइल")} ${profilePct}%`}
      </div>
      {!profileDone && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e6ecf5]">
          <div
            className="h-full rounded-full bg-[#1f6bff]"
            style={{ width: `${profilePct}%` }}
          />
        </div>
      )}
      <div className="mt-1.5 text-[12.5px] leading-snug text-[#5b6a88]">
        {profileDone
          ? L(
              "Ready to get better job matches!",
              "बेहतर नौकरी मैच के लिए तैयार!",
              "चांगल्या नोकरी जुळवणीसाठी तयार!",
            )
          : L(
              "Complete your profile to get better job matches.",
              "बेहतर नौकरी के लिए प्रोफ़ाइल पूरी करें।",
              "चांगल्या नोकऱ्यांसाठी प्रोफाइल पूर्ण करा.",
            )}
      </div>
    </Link>
  );

  const tabs = TAB_PATHS.map((p) => NAV_ITEMS.find((i) => i.path === p)!);

  return (
    <div className="font-app min-h-screen bg-[#f6f8fc] text-[#0b1b3d]">
      <header className="sticky top-0 z-[900] flex h-[68px] items-center justify-between border-b border-[#e6ecf5] bg-white px-4 text-[#0b1b3d] sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label={L("Open menu", "मेनू खोलें", "मेनू उघडा")}
            aria-expanded={drawerOpen}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[#33415f] hover:bg-[#f3f6fb] lg:hidden"
          >
            <FiMenu size={22} aria-hidden="true" />
          </button>
          <Link
            href="/worker-dashboard"
            className="flex items-center gap-2.5 no-underline"
          >
            <span className="flex h-[36px] w-[36px] items-center justify-center rounded-lg bg-[#1f6bff] text-[14px] font-extrabold tracking-tight text-white">
              HM
            </span>
            <span className="hidden text-[20px] font-bold tracking-tight text-[#0b1b3d] min-[420px]:inline">
              HireMate
            </span>
          </Link>
          <span className="ml-1 hidden rounded-full border border-[#e6ecf5] bg-[#f6f8fc] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5b6a88] xl:inline">
            {L("Worker Portal", "कामगार पोर्टल", "कामगार पोर्टल")}
          </span>
        </div>

        <form
          onSubmit={submitSearch}
          className="mx-6 hidden max-w-[640px] flex-1 md:block"
        >
          <label className="flex items-center gap-3 rounded-lg border border-[#e6ecf5] bg-[#f6f8fc] px-4 py-2.5 transition-colors focus-within:border-[#9cbcf5] focus-within:bg-white">
            <FiSearch
              size={18}
              className="shrink-0 text-[#8a96ae]"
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
              className="w-full bg-transparent text-[14px] text-[#0b1b3d] outline-none placeholder:text-[#8a96ae]"
            />
          </label>
        </form>

        <div className="flex items-center gap-2.5 sm:gap-4">
          <label className="relative flex cursor-pointer items-center gap-2 rounded-lg border border-[#e6ecf5] bg-white px-3 py-2 text-[14px] text-[#33415f]">
            <FiGlobe size={16} aria-hidden="true" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              aria-label={L("Language", "भाषा", "भाषा")}
              className="cursor-pointer appearance-none bg-transparent pr-5 text-[14px] text-[#33415f] outline-none"
            >
              {enabledLanguages.map((code) => (
                <option key={code} value={code} className="text-black">
                  {LANGUAGE_META[code].label}
                </option>
              ))}
            </select>
            <FiChevronDown
              size={14}
              className="pointer-events-none absolute right-2.5"
              aria-hidden="true"
            />
          </label>

          <NotificationBell
            role="worker"
            tone="light"
            onUnreadChange={(n) =>
              setCounts((c) =>
                c.notifications === n ? c : { ...c, notifications: n },
              )
            }
          />

          <span className="hidden h-8 w-px bg-[#e6ecf5] sm:block" />

          <div className="relative">
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className="flex cursor-pointer items-center gap-2.5 rounded-full py-1 pl-1 pr-2 hover:bg-[#f3f6fb]"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <span className="relative flex h-[40px] w-[40px] items-center justify-center rounded-full bg-[#eaf2ff] text-[15px] font-bold text-[#1a4fc4]">
                {initial}
                <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-[#22c55e]" />
              </span>
              <span className="hidden max-w-[170px] text-left leading-tight sm:block">
                <span className="flex items-center gap-1.5 truncate text-[14px] font-semibold">
                  {worker?.name}
                  <FiChevronDown size={14} aria-hidden="true" />
                </span>
                <span className="block truncate text-[12px] font-medium text-[#047857]">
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
                  className="absolute right-0 z-[960] mt-2 w-52 overflow-hidden rounded-xl border border-[#e6ecf5] bg-white py-1 text-[#0b1b3d] shadow-[0_8px_24px_rgba(20,50,110,0.10)]"
                >
                  <Link
                    href="/worker-profile"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2.5 text-[14px] text-[#0b1b3d] no-underline hover:bg-[#f2f7ff]"
                  >
                    <FiUser size={16} />{" "}
                    {L("My Profile", "मेरी प्रोफ़ाइल", "माझी प्रोफाइल")}
                  </Link>
                  <Link
                    href="/worker-settings"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2.5 text-[14px] text-[#0b1b3d] no-underline hover:bg-[#f2f7ff]"
                  >
                    <FiSettings size={16} />{" "}
                    {L("Settings", "सेटिंग्स", "सेटिंग्ज")}
                  </Link>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmLogout(true);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left text-[14px] text-[#d6203a] hover:bg-red-50"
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
            className="sticky top-[68px] flex h-[calc(100vh-68px)] flex-col overflow-y-auto border-r border-[#e6ecf5] bg-white px-3.5 py-5 text-[#0b1b3d]"
          >
            {navList}
            {profileCard}
            <div className="mt-auto pt-4">
              <div className="rounded-lg border border-[#e6ecf5] bg-[#f6f8fc] p-3.5">
                <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-[#047857]">
                  <FiShield size={15} aria-hidden="true" />{" "}
                  {L("Verified Payouts", "सत्यापित भुगतान", "सत्यापित पेमेंट")}
                </div>
                <div className="mt-1.5 text-[12.5px] leading-snug text-[#5b6a88]">
                  {L(
                    "Every gig on HireMate is protected by fair wage escrow guarantee.",
                    "हायरमेट पर हर काम उचित मज़दूरी एस्क्रो गारंटी से सुरक्षित है।",
                    "हायरमेटवरील प्रत्येक काम योग्य मजुरी एस्क्रो हमीने सुरक्षित आहे.",
                  )}
                </div>
              </div>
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
            className="absolute inset-0 bg-[rgba(11,27,61,0.35)]"
            onClick={() => setDrawerOpen(false)}
          />
          <nav className="absolute inset-y-0 left-0 flex w-[290px] max-w-[85vw] flex-col overflow-y-auto border-r border-[#e6ecf5] bg-white px-3.5 py-5 text-[#0b1b3d] shadow-[8px_0_24px_rgba(20,50,110,0.10)]">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-[18px] font-bold">HireMate</span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={L("Close menu", "मेनू बंद करें", "मेनू बंद करा")}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[#33415f] hover:bg-[#f3f6fb]"
              >
                <FiX size={20} aria-hidden="true" />
              </button>
            </div>
            {navList}
            {profileCard}
          </nav>
        </div>
      )}

      <nav
        aria-label={L("Quick navigation", "त्वरित नेविगेशन", "जलद नेव्हिगेशन")}
        className="fixed inset-x-0 bottom-0 z-[900] flex border-t border-[#e6ecf5] bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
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
              className={`relative flex flex-1 flex-col items-center gap-1 pb-2 pt-2.5 no-underline ${active ? "text-[#1f6bff]" : "text-[#8a96ae]"}`}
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
          className="flex flex-1 cursor-pointer flex-col items-center gap-1 pb-2 pt-2.5 text-[#8a96ae]"
        >
          <FiMenu size={21} aria-hidden="true" />
          <span className="text-[11px]">{L("More", "और", "आणखी")}</span>
        </button>
      </nav>

      <ConfirmDialog
        open={confirmLogout}
        danger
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