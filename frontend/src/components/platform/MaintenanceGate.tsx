"use client";

import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { FiRefreshCw, FiTool } from "react-icons/fi";
import { usePlatformSettings } from "@/context/PlatformSettingsContext";
import { useL } from "@/hooks/useL";

const isAdminPath = (pathname: string) => pathname === "/admin" || pathname.startsWith("/admin/");

function MaintenanceScreen() {
  const { L } = useL();
  const { maintenance, supportEmail, platformName, refresh } = usePlatformSettings();
  const [checking, setChecking] = useState(false);

  const check = async () => {
    setChecking(true);
    await refresh();
    setChecking(false);
  };

  return (
    <main
      role="alert"
      className="min-h-screen flex items-center justify-center bg-slate-50 px-5 py-10 font-app"
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-sm p-8 text-center">
        <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-brand-light text-brand text-[26px]">
          <FiTool aria-hidden="true" />
        </span>
        <h1 className="m-0 text-[22px] font-bold text-slate-900">
          {L("We’ll be right back", "हम जल्द ही वापस आएँगे", "आम्ही लवकरच परत येऊ")}
        </h1>
        <p className="mt-1 mb-0 text-[13px] font-medium text-slate-500">
          {L(
            `${platformName} is under maintenance`,
            `${platformName} का रखरखाव चल रहा है`,
            `${platformName} चे देखभालीचे काम सुरू आहे`,
          )}
        </p>
        <p className="mt-4 mb-0 text-[15px] leading-relaxed text-slate-700 whitespace-pre-line">
          {maintenance.message}
        </p>
        <button
          type="button"
          onClick={check}
          disabled={checking}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-[14px] font-semibold text-white cursor-pointer disabled:opacity-60"
        >
          <FiRefreshCw className={checking ? "animate-spin" : ""} aria-hidden="true" />
          {L("Check again", "फिर से जाँचें", "पुन्हा तपासा")}
        </button>
        {supportEmail && (
          <p className="mt-5 mb-0 text-[13px] text-slate-500">
            {L("Need help?", "मदद चाहिए?", "मदत हवी आहे?")}{" "}
            <a className="text-brand font-medium" href={`mailto:${supportEmail}`}>
              {supportEmail}
            </a>
          </p>
        )}
      </div>
    </main>
  );
}

/**
 * Maintenance mode (Admin Settings → Platform). Workers and employers see the maintenance page instead
 * of the app; admin pages keep working and only show a small reminder that the platform is offline.
 */
export default function MaintenanceGate({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const { ready, maintenance } = usePlatformSettings();
  const on = ready && maintenance.enabled;
  const admin = isAdminPath(pathname);

  if (on && !admin) return <MaintenanceScreen />;

  return (
    <>
      {children}
      {on && admin && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-[1100] -translate-x-1/2 rounded-full bg-amber-500 px-4 py-2 text-[12.5px] font-semibold text-black shadow-lg"
        >
          Maintenance mode is ON — workers and employers see the maintenance page.
        </div>
      )}
    </>
  );
}
