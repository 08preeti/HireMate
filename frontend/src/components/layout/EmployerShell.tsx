"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useFocusRecord } from "@/hooks/useFocusRecord";
import { FiX } from "react-icons/fi";
import EmployerSidebar from "@/components/layout/EmployerSidebar";
import EmployerTopNav from "@/components/layout/EmployerTopNav";
import { useEmployerT } from "@/i18n/employerText";

interface EmployerShellProps {
  children: ReactNode;

  search?: string;
  onSearch?: (value: string) => void;
  applicationBadge?: number;
  hasUnread?: boolean;
}

const SidebarFallback = () => (
  <div className="h-40 animate-pulse rounded-xl bg-slate-100" aria-hidden />
);

export default function EmployerShell({
  children,
  hasUnread,
}: EmployerShellProps) {
  const pathname = usePathname();
  useFocusRecord();
  const { tr } = useEmployerT();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && setDrawerOpen(false);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [drawerOpen]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] font-app text-slate-900 antialiased">
      <EmployerTopNav
        hasUnread={hasUnread}
        onMenuClick={() => setDrawerOpen(true)}
        menuOpen={drawerOpen}
      />

      <div className="flex flex-1">
        <aside className="hidden lg:block w-[236px] shrink-0 bg-[linear-gradient(180deg,#0a5a8c_0%,#006491_35%,#032f52_100%)] border-r border-white/10 sticky top-16 h-[calc(100vh-64px)] overflow-y-auto px-3 py-4">
          <Suspense fallback={<SidebarFallback />}>
            <EmployerSidebar />
          </Suspense>
        </aside>

        <main className="flex-1 min-w-0">{children}</main>
      </div>

      <div
        className={`lg:hidden fixed inset-0 z-50 ${drawerOpen ? "" : "pointer-events-none"}`}
        aria-hidden={!drawerOpen}
      >
        <div
          onClick={closeDrawer}
          className={`absolute inset-0 bg-slate-900/40 backdrop-blur-[1px] transition-opacity duration-200 ${drawerOpen ? "opacity-100" : "opacity-0"}`}
        />
        <aside
          role="dialog"
          aria-modal="true"
          aria-label={tr("nav_main")}
          className={`absolute left-0 top-0 h-full w-[272px] max-w-[85vw] bg-[linear-gradient(180deg,#0a5a8c_0%,#006491_35%,#032f52_100%)] border-r border-white/10 shadow-xl px-3 py-3 overflow-y-auto transition-transform duration-200 ${drawerOpen ? "translate-x-0" : "-translate-x-full"}`}
        >
          <div className="flex items-center justify-between px-1.5 pb-3 mb-2 border-b border-white/15">
            <span className="flex items-center gap-2 text-[17px] font-bold text-white tracking-tight">
              <span className="bg-brand text-white text-[12px] font-bold rounded-lg w-8 h-8 flex items-center justify-center">
                HM
              </span>
              HireMate
            </span>
            <button
              type="button"
              onClick={closeDrawer}
              aria-label={tr("nav_close")}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-blue-100 hover:bg-white/10 hover:text-white cursor-pointer transition-colors"
            >
              <FiX size={18} />
            </button>
          </div>
          {drawerOpen && (
            <Suspense fallback={<SidebarFallback />}>
              <EmployerSidebar onNavigate={closeDrawer} />
            </Suspense>
          )}
        </aside>
      </div>
    </div>
  );
}
