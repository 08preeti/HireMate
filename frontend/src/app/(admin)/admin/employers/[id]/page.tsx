import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminEmployerDetail from "@/features/admin/AdminEmployerDetail";

export default function AdminEmployerDetailPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Employer profile">
        <AdminEmployerDetail />
      </AdminShell>
    </RequireAdmin>
  );
}
