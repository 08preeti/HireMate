import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminEmployers from "@/features/admin/AdminEmployers";

export default function AdminEmployersPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Employers">
        <AdminEmployers />
      </AdminShell>
    </RequireAdmin>
  );
}
