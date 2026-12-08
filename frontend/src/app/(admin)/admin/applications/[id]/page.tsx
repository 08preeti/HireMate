import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminApplicationDetail from "@/features/admin/AdminApplicationDetail";

export default function AdminApplicationDetailPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Application details">
        <AdminApplicationDetail />
      </AdminShell>
    </RequireAdmin>
  );
}
