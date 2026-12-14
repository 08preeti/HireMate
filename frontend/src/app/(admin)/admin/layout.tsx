import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminAuthProvider } from "@/context/AdminAuthContext";
import AdminAssistant from "@/components/admin/AdminAssistant";

export const metadata: Metadata = {
  title: "HireMate Admin",
  robots: { index: false, follow: false },
};

// Everything under /admin uses its own auth provider — never the Worker / Employer AuthContext.
// The Admin Assistant lives here, inside that provider, so it is the only assistant on /admin/*
// (the root-level Worker / Employer assistant stands down on admin routes).
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AdminAuthProvider>
      {children}
      <AdminAssistant />
    </AdminAuthProvider>
  );
}
