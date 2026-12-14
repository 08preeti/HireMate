"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AuthProvider } from "@/context/AuthContext";
import { AdminAuthProvider } from "@/context/AdminAuthContext";
import { isAdminRoute } from "@/lib/adminRoute";
import { LanguageProvider } from "@/context/LanguageContext";
import { PlatformSettingsProvider } from "@/context/PlatformSettingsContext";
import MaintenanceGate from "@/components/platform/MaintenanceGate";
import VerificationPopupModal from "@/components/profile/VerificationPopupModal";
import { AssistantProvider } from "@/context/AssistantContext";
import { ToastProvider } from "@/components/ui/Toast";
import { API_URL } from "@/config/env";

export default function Providers({ children }: { children: ReactNode }) {
  const onAdminRoute = isAdminRoute(usePathname());
  useEffect(() => {
    // Wake up the (Render) backend on app load to reduce cold start delay
    fetch(`${API_URL}/`).catch(() => {});

    if (!("serviceWorker" in navigator)) return;

    // Register the service worker for PWA support (production only, so it
    // never caches dev-server chunks and breaks hot reloading).
    if (process.env.NODE_ENV !== "production") {
      // A worker registered by an earlier `next start` run keeps controlling
      // localhost and can serve a stale page for the wrong route, which shows
      // up as a React hydration mismatch. Remove it and its caches in dev.
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
        .catch(() => {});
      if ("caches" in window) {
        caches
          .keys()
          .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
          .catch(() => {});
      }
      return;
    }

    const register = (): Promise<void> =>
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => console.log("✅ SW registered:", reg.scope))
        .catch((err) => console.log("SW registration failed:", err));

    if (document.readyState === "complete") register();
    else {
      window.addEventListener("load", register);
      return () => window.removeEventListener("load", register);
    }
  }, []);

  return (
    <PlatformSettingsProvider>
      <LanguageProvider>
        <AuthProvider>
          {/* Admin identity is separate from AuthContext (own cookies + API). It sits above the shared
              JARVIS so the assistant can serve the Admin role on /admin/*; it only restores a session there. */}
          <AdminAuthProvider enabled={onAdminRoute}>
            <AssistantProvider>
              <ToastProvider>
                <MaintenanceGate>{children}</MaintenanceGate>
                <VerificationPopupModal />
              </ToastProvider>
            </AssistantProvider>
          </AdminAuthProvider>
        </AuthProvider>
      </LanguageProvider>
    </PlatformSettingsProvider>
  );
}
