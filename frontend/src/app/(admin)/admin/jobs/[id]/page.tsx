import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminJobDetail from "@/features/admin/AdminJobDetail";

export default function AdminJobDetailPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Job details">
        <AdminJobDetail />
      </AdminShell>
    </RequireAdmin>
  );
}
