import { Suspense } from "react";
import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminJobs from "@/features/admin/AdminJobs";

export default function AdminJobsPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Jobs">
        {/* AdminJobs reads ?employerId= from the URL, which needs a Suspense boundary. */}
        <Suspense fallback={<div className="h-48 animate-pulse rounded-xl bg-gray-100" />}>
          <AdminJobs />
        </Suspense>
      </AdminShell>
    </RequireAdmin>
  );
}
