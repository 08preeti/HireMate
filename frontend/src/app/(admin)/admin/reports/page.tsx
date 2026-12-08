import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminReports from "@/features/admin/AdminReports";

export default function AdminReportsPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Reports">
        <AdminReports />
      </AdminShell>
    </RequireAdmin>
  );
}
