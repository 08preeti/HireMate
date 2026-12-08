import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminWorkers from "@/features/admin/AdminWorkers";

export default function AdminWorkersPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Workers">
        <AdminWorkers />
      </AdminShell>
    </RequireAdmin>
  );
}
