import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminAuditLogs from "@/features/admin/AdminAuditLogs";

export default function AdminAuditLogsPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Audit logs">
        <AdminAuditLogs />
      </AdminShell>
    </RequireAdmin>
  );
}
