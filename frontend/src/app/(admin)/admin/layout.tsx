import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminAuthProvider } from "@/context/AdminAuthContext";

export const metadata: Metadata = {
  title: "HireMate Admin",
  robots: { index: false, follow: false },
};

// Everything under /admin uses its own auth provider — never the Worker / Employer AuthContext.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminAuthProvider>{children}</AdminAuthProvider>;
}
