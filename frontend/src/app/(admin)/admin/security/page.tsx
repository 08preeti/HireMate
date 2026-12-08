import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminSecurity from "@/features/admin/AdminSecurity";

export default function AdminSecurityPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Security">
        <AdminSecurity />
      </AdminShell>
    </RequireAdmin>
  );
}
