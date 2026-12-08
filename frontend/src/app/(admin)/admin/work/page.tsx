import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminWork from "@/features/admin/AdminWork";

export default function AdminWorkPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Work">
        <AdminWork />
      </AdminShell>
    </RequireAdmin>
  );
}
