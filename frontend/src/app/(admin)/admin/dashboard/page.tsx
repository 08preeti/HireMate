import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminDashboard from "@/features/admin/AdminDashboard";

export default function AdminDashboardPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Dashboard">
        <AdminDashboard />
      </AdminShell>
    </RequireAdmin>
  );
}
