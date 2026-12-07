"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAdminAuth } from "@/context/AdminAuthContext";

export const AdminSpinner = () => (
  <div className="flex min-h-screen items-center justify-center bg-slate-50" role="status" aria-label="Loading">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand-600" />
  </div>
);

/** Route protection for /admin/* pages: signed-out visitors are sent to /admin/login. */
export default function RequireAdmin({ children }: { children: ReactNode }) {
  const { status } = useAdminAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/admin/login");
  }, [status, router]);

  if (status !== "authenticated") return <AdminSpinner />;
  return <>{children}</>;
}
