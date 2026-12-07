import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminWorkerDetail from "@/features/admin/AdminWorkerDetail";

export default function AdminWorkerDetailPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Worker profile">
        <AdminWorkerDetail />
      </AdminShell>
    </RequireAdmin>
  );
}
