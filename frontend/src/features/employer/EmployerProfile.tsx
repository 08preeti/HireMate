"use client";

import { useRouter } from "next/navigation";
import { FiCheck, FiLogOut } from "react-icons/fi";
import EmployerShell from "@/components/layout/EmployerShell";
import { useAuth } from "@/context/AuthContext";
import { LANGUAGE_META, useLanguage } from "@/context/LanguageContext";
import { useEmployerT } from "@/i18n/employerText";
import { ROLE_LOGIN } from "@/config/routes";
import type { Language } from "@/types";

const LANGUAGES: { code: Language; label: string }[] = (
  ["en", "hi", "mr"] as const
).map((code) => ({ code, label: LANGUAGE_META[code].label }));

export default function EmployerProfile() {
  const { tr } = useEmployerT();
  const router = useRouter();
  const { employer, logout } = useAuth();
  const { language, setLanguage, enabledLanguages } = useLanguage();

  const company = employer?.companyName?.trim() || "—";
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
    <EmployerShell>
      <div className="max-w-[720px] mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5">
        <div>
          <h1 className="m-0 text-[20px] sm:text-[22px] font-semibold text-slate-900 tracking-tight">
            {tr("pf_title")}
          </h1>
          <p className="m-0 mt-1 text-[13.5px] text-slate-500">
            {tr("pf_sub")}
          </p>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="m-0 mb-4 text-[11.5px] font-semibold tracking-wider text-slate-500 uppercase">
            {tr("pf_account")}
          </h2>
          <div className="flex items-center gap-4">
            <span className="w-12 h-12 shrink-0 rounded-full bg-brand-light text-brand border border-brand/20 text-[16px] font-semibold flex items-center justify-center">
              {initials}
            </span>
            <dl className="m-0 grid gap-3 sm:grid-cols-2 flex-1 min-w-0">
              <div className="min-w-0">
                <dt className="text-[12px] text-slate-500">
                  {tr("pf_company")}
                </dt>
                <dd className="m-0 text-[14.5px] font-semibold text-slate-900 truncate mt-0.5">
                  {company}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[12px] text-slate-500">
                  {tr("pf_email")}
                </dt>
                <dd className="m-0 text-[14.5px] font-semibold text-slate-900 truncate mt-0.5">
                  {employer?.email || "—"}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="m-0 text-[11.5px] font-semibold tracking-wider text-slate-500 uppercase">
            {tr("pf_language")}
          </h2>
          <p className="m-0 mt-1 mb-4 text-[13px] text-slate-500">
            {tr("pf_languageSub")}
          </p>
          <div
            className="flex flex-wrap gap-2"
            role="radiogroup"
            aria-label={tr("pf_language")}
          >
            {LANGUAGES.filter((l) => enabledLanguages.includes(l.code)).map((l) => {
              const on = language === l.code;
              return (
                <button
                  key={l.code}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setLanguage(l.code)}
                  className={`h-9 px-4 rounded-lg text-[13px] font-medium flex items-center gap-2 cursor-pointer transition-colors ${on ? "bg-brand text-white" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"}`}
                >
                  {on && <FiCheck />} {l.label}
                </button>
              );
            })}
          </div>
        </section>

        <button
          type="button"
          onClick={handleLogout}
          className="self-start h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-700 text-[13px] font-medium flex items-center gap-2 cursor-pointer transition-colors"
        >
          <FiLogOut /> {tr("pf_logout")}
        </button>
      </div>
    </EmployerShell>
  );
}
