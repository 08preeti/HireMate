import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminJarvis from "@/features/admin/AdminJarvis";

export default function AdminJarvisPage() {
  return (
    <RequireAdmin>
      <AdminShell title="JARVIS">
        <AdminJarvis />
      </AdminShell>
    </RequireAdmin>
  );
}
