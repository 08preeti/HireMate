import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminSettings from "@/features/admin/AdminSettings";

export default function AdminSettingsPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Platform settings">
        <AdminSettings />
      </AdminShell>
    </RequireAdmin>
  );
}
