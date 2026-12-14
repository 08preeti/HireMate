import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "HireMate Admin",
  robots: { index: false, follow: false },
};

// Everything under /admin uses AdminAuthContext — never the Worker / Employer AuthContext. That provider
// and the assistant both live at the app root (app/providers.tsx, app/layout.tsx): there is a single
// JARVIS, and it switches to its Admin role automatically whenever an /admin/* route is open.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
