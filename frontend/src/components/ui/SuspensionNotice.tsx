"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/context/LanguageContext";
import { ROLE_LOGIN, ROLE_SELECT } from "@/config/routes";
import {
  clearSuspensionNotice,
  readSuspensionNotice,
  subscribeSuspension,
  type SuspensionNotice as Notice,
} from "@/lib/suspension";
import type { Language } from "@/types";

const TEXT: Record<
  Language,
  { title: string; body: string; reasonLabel: string; support: string; ok: string }
> = {
  en: {
    title: "Your account is suspended",
    body: "You have been signed out. You cannot use HireMate until your account is reactivated.",
    reasonLabel: "Reason",
    support: "If you think this is a mistake, please contact HireMate support.",
    ok: "OK",
  },
  hi: {
    title: "आपका खाता निलंबित कर दिया गया है",
    body: "आपको साइन आउट कर दिया गया है। खाता फिर से चालू होने तक आप HireMate का उपयोग नहीं कर सकते।",
    reasonLabel: "कारण",
    support: "अगर आपको लगता है कि यह गलती है, तो कृपया HireMate सपोर्ट से संपर्क करें।",
    ok: "ठीक है",
  },
  mr: {
    title: "तुमचे खाते निलंबित करण्यात आले आहे",
    body: "तुम्हाला साइन आउट करण्यात आले आहे. खाते पुन्हा सुरू होईपर्यंत तुम्ही HireMate वापरू शकत नाही.",
    reasonLabel: "कारण",
    support: "हे चुकीचे वाटत असल्यास कृपया HireMate सपोर्टशी संपर्क साधा.",
    ok: "ठीक आहे",
  },
};

/** Mounted once in Providers. Appears whenever the server answers 403 ACCOUNT_SUSPENDED. */
export default function SuspensionNotice() {
  const { language } = useLanguage();
  const router = useRouter();
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    setNotice(readSuspensionNotice());
    return subscribeSuspension((next) => setNotice(next));
  }, []);

  if (!notice) return null;
  const t = TEXT[language] ?? TEXT.en;

  const close = () => {
    const loginPath = notice.role ? ROLE_LOGIN[notice.role] : ROLE_SELECT;
    clearSuspensionNotice();
    setNotice(null);
    router.replace(loginPath);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[rgba(11,27,61,0.6)] p-5">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="suspension-title"
        aria-describedby="suspension-body"
        className="w-full max-w-[440px] rounded-2xl bg-white p-6 shadow-[0_20px_50px_rgba(11,27,61,0.3)]"
      >
        <h3 id="suspension-title" className="m-0 text-[19px] font-bold text-[#b4233a]">
          {t.title}
        </h3>
        <p id="suspension-body" className="mb-0 mt-3 text-[14.5px] leading-relaxed text-[#2c3a57]">
          {t.body}
        </p>
        {notice.reason && (
          <div className="mt-4 rounded-xl border border-[#f3c9d0] bg-[#fff5f6] p-3.5">
            <div className="text-[12px] font-semibold uppercase tracking-wide text-[#b4233a]">{t.reasonLabel}</div>
            <p className="mb-0 mt-1 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#0b1b3d]">
              {notice.reason}
            </p>
          </div>
        )}
        <p className="mb-0 mt-4 text-[13px] leading-relaxed text-[#5b6a88]">{t.support}</p>
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            autoFocus
            onClick={close}
            className="cursor-pointer rounded-lg bg-[#1f6bff] px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-[#1859d6]"
          >
            {t.ok}
          </button>
        </div>
      </div>
    </div>
  );
}
