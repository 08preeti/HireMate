"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import {
  CARD,
  PageContainer,
  PageHeader,
  SectionCard,
} from "@/components/worker/WorkerUi";
import { useAuth } from "@/context/AuthContext";
import { LANGUAGE_META, useLanguage } from "@/context/LanguageContext";
import { ROLE_SELECT } from "@/config/routes";
import { useL } from "@/hooks/useL";
import type { Language } from "@/types";

const LANGUAGES: { code: Language; label: string }[] = (
  ["en", "hi", "mr"] as const
).map((code) => ({ code, label: LANGUAGE_META[code].label }));

export default function WorkerSettings() {
  const { L, language } = useL();
  const { setLanguage, enabledLanguages } = useLanguage();
  const { worker, logout } = useAuth();
  const router = useRouter();
  const [confirmLogout, setConfirmLogout] = useState(false);

  return (
    <PageContainer>
      <PageHeader
        title={L("Settings", "सेटिंग्स", "सेटिंग्ज")}
        subtitle={L(
          "Language and account options.",
          "भाषा और खाता विकल्प।",
          "भाषा आणि खाते पर्याय.",
        )}
      />

      <SectionCard title={L("Language", "भाषा", "भाषा")}>
        <div
          role="radiogroup"
          aria-label={L("Language", "भाषा", "भाषा")}
          className="flex flex-wrap gap-3"
        >
          {LANGUAGES.filter((l) => enabledLanguages.includes(l.code)).map(
            (l) => (
              <button
                key={l.code}
                type="button"
                role="radio"
                aria-checked={language === l.code}
                onClick={() => setLanguage(l.code)}
                className={`cursor-pointer rounded-xl border px-5 py-2.5 text-[14.5px] font-semibold transition-all ${language === l.code ? "border-[#7a81ff] bg-[#7a81ff]/14 text-[#4e54e8] backdrop-blur-sm" : "hm-worker-glass-subtle text-[#1b1a3f] hover:bg-white/85"}`}
              >
                {l.label}
              </button>
            ),
          )}
        </div>
      </SectionCard>

      <SectionCard
        title={L("Account", "खाता", "खाते")}
        href="/worker-profile"
        linkLabel={L("Edit profile", "प्रोफ़ाइल बदलें", "प्रोफाइल बदला")}
      >
        <dl className="m-0 space-y-2 text-[14.5px]">
          <div className="flex justify-between gap-4">
            <dt className="text-[#666b8f]">{L("Name", "नाम", "नाव")}</dt>
            <dd className="m-0 font-medium text-[#1b1a3f]">
              {worker?.name || "—"}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[#666b8f]">{L("Phone", "फ़ोन", "फोन")}</dt>
            <dd className="m-0 font-medium text-[#1b1a3f]">
              {worker?.phone || worker?.contact || "—"}
            </dd>
          </div>
        </dl>
      </SectionCard>

      <div
        className={`${CARD} flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6`}
      >
        <div>
          <h2 className="m-0 text-[16px] font-bold text-[#1b1a3f]">
            {L("Sign out", "साइन आउट", "साइन आउट")}
          </h2>
          <p className="m-0 mt-1 text-[13.5px] text-[#666b8f]">
            {L(
              "You will need your phone number and an OTP to sign in again.",
              "दोबारा साइन इन के लिए फ़ोन नंबर और OTP चाहिए।",
              "पुन्हा साइन इन करण्यासाठी फोन नंबर आणि OTP लागेल.",
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmLogout(true)}
          className="hm-worker-glass-subtle cursor-pointer rounded-lg border-[#f0b4be] px-5 py-2.5 text-[14px] font-semibold text-[#d6203a] hover:bg-[#fff1f3]/80"
        >
          {L("Logout", "लॉगआउट", "लॉगआउट")}
        </button>
      </div>
      <p className="m-0 text-center text-[13px] text-[#8f93b5]">
        <Link
          href="/worker-help"
          className="text-[#585ff0] no-underline hover:underline"
        >
          {L(
            "Need help? Visit Help & Support",
            "मदद चाहिए? सहायता पर जाएँ",
            "मदत हवी? मदत व सहाय्य पहा",
          )}
        </Link>
      </p>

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
        onConfirm={() => {
          logout();
          router.push(ROLE_SELECT);
        }}
      />
    </PageContainer>
  );
}
