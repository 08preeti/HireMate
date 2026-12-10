"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FiCheck,
  FiChevronDown,
  FiGlobe,
  FiLogOut,
  FiMenu,
} from "react-icons/fi";
import NotificationBell from "@/components/notifications/NotificationBell";
import { useAuth } from "@/context/AuthContext";
import { useEmployerData } from "@/context/EmployerDataContext";
import { LANGUAGE_META, useLanguage } from "@/context/LanguageContext";
import { ROLE_LOGIN } from "@/config/routes";
import type { Language } from "@/types";

const LANGUAGES: { code: Language; short: string; label: string }[] = (
  ["en", "hi", "mr"] as const
).map((code) => ({ code, ...LANGUAGE_META[code] }));

interface EmployerTopNavProps {
  hasUnread?: boolean;

  onMenuClick?: () => void;
  menuOpen?: boolean;
}

export default function EmployerTopNav({
  onMenuClick,
  menuOpen,
}: EmployerTopNavProps) {
  const router = useRouter();
  const { setUnreadNotifications } = useEmployerData();
  const { employer, logout } = useAuth();
  const { language, setLanguage, enabledLanguages } = useLanguage();
  const [menu, setMenu] = useState(false);
  const [langMenu, setLangMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu && !langMenu) return;
    const close = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current && !menuRef.current.contains(target)) setMenu(false);
      if (langRef.current && !langRef.current.contains(target))
        setLangMenu(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu, langMenu]);

  const L = (en: string, hi: string, mr: string) =>
    language === "hi" ? hi : language === "mr" ? mr : en;
  const currentLang =
    LANGUAGES.find((l) => l.code === language) ?? LANGUAGES[0];

  const company =
    employer?.companyName?.trim() || L("Employer", "नियोक्ता", "नियोक्ता");
  const initials =
    company
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "E";
  const handleLogout = () => {
    logout();
    router.push(ROLE_LOGIN.employer);
  };

  return (
    <header className="sticky top-0 z-40 bg-white text-slate-900 border-b border-slate-200">
      <div className="h-16 px-4 lg:px-6 flex items-center gap-3 lg:gap-4">
        {onMenuClick && (
          <button
            type="button"
            onClick={onMenuClick}
            aria-label={L("Open menu", "मेनू खोलें", "मेनू उघडा")}
            aria-expanded={menuOpen}
            className="lg:hidden -ml-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[20px] text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <FiMenu />
          </button>
        )}

        {/* Brand */}
        <Link
          href="/employer-dashboard"
          className="flex items-center gap-2.5 no-underline shrink-0"
        >
          <span className="bg-brand text-white font-bold text-[12px] rounded-lg w-8 h-8 flex items-center justify-center tracking-tight">
            HM
          </span>
          <span className="text-[18px] font-bold text-slate-900 leading-none tracking-tight">
            HireMate
          </span>
        </Link>

        <div className="flex-1" />

        {/* Language */}
        <div ref={langRef} className="relative shrink-0">
          <button
            onClick={() => {
              setLangMenu((v) => !v);
              setMenu(false);
            }}
            className="flex items-center gap-1.5 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 text-[13px] font-medium text-slate-700 cursor-pointer transition-colors"
            aria-haspopup="menu"
            aria-expanded={langMenu}
            aria-label={L("Change language", "भाषा बदलें", "भाषा बदला")}
          >
            <FiGlobe className="text-[14px] text-slate-500" /> {currentLang.short}{" "}
            <FiChevronDown className="text-slate-400 text-[14px]" />
          </button>
          {langMenu && (
            <div
              role="menu"
              className="absolute right-0 top-[calc(100%+8px)] w-40 rounded-xl bg-white text-slate-800 border border-slate-200 shadow-lg p-1.5"
            >
              {LANGUAGES.filter((l) => enabledLanguages.includes(l.code)).map((l) => (
                <button
                  key={l.code}
                  role="menuitemradio"
                  aria-checked={language === l.code}
                  onClick={() => {
                    setLanguage(l.code);
                    setLangMenu(false);
                  }}
                  className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-[13px] font-medium cursor-pointer transition-colors ${language === l.code ? "bg-brand-light text-brand font-semibold" : "text-slate-700 hover:bg-slate-50"}`}
                >
                  {l.label}
                  {language === l.code && <FiCheck className="text-[14px]" />}
                </button>
              ))}
            </div>
          )}
        </div>

        <NotificationBell
          role="employer"
          tone="light"
          onUnreadChange={setUnreadNotifications}
        />

        {/* Account */}
        <div
          ref={menuRef}
          className="relative shrink-0 sm:border-l sm:border-slate-200 sm:pl-3.5"
        >
          <button
            onClick={() => {
              setMenu((v) => !v);
              setLangMenu(false);
            }}
            className="flex items-center gap-2.5 rounded-lg py-1 px-1.5 hover:bg-slate-50 cursor-pointer transition-colors"
            aria-haspopup="menu"
            aria-expanded={menu}
          >
            <span className="w-8 h-8 rounded-full overflow-hidden bg-brand-light text-brand border border-brand/20 text-[12px] font-semibold flex items-center justify-center">
              {employer?.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={employer.photo} alt="" className="w-full h-full object-cover" />
              ) : (
                initials
              )}
            </span>
            <span className="hidden md:block text-left leading-tight">
              <span className="block text-[13px] font-semibold text-slate-900 max-w-[150px] truncate">
                {company}
              </span>
              <span className="block text-[11px] text-slate-500 max-w-[150px] truncate">
                {employer?.email ||
                  L("Employer account", "नियोक्ता खाता", "नियोक्ता खाते")}
              </span>
            </span>
            <FiChevronDown className="hidden md:block text-slate-400 text-[14px]" />
          </button>
          {menu && (
            <div
              role="menu"
              className="absolute right-0 top-[calc(100%+8px)] w-56 rounded-xl bg-white text-slate-800 border border-slate-200 shadow-lg p-1.5"
            >
              <div className="px-3 py-2 border-b border-slate-100 mb-1">
                <div className="text-[13px] font-semibold text-slate-900 truncate">
                  {company}
                </div>
                <div className="text-[11.5px] text-slate-500 truncate">
                  {employer?.email ||
                    L("Employer account", "नियोक्ता खाता", "नियोक्ता खाते")}
                </div>
              </div>
              <button
                onClick={handleLogout}
                role="menuitem"
                className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
              >
                <FiLogOut className="text-[14px]" /> {L("Logout", "लॉगआउट", "लॉगआउट")}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}