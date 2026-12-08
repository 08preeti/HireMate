import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminAdmins from "@/features/admin/AdminAdmins";

export default function AdminAdminsPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Staff admins">
        <AdminAdmins />
      </AdminShell>
    </RequireAdmin>
  );
}
