import { Suspense } from "react";
import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminApplications from "@/features/admin/AdminApplications";

export default function AdminApplicationsPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Applications">
        {/* AdminApplications reads ?jobId= / ?workerId= / ?employerId= from the URL (needs Suspense). */}
        <Suspense fallback={<div className="h-48 animate-pulse rounded-xl bg-gray-100" />}>
          <AdminApplications />
        </Suspense>
      </AdminShell>
    </RequireAdmin>
  );
}
