import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminAccount from "@/features/admin/AdminAccount";

export default function AdminAccountPage() {
  return (
    <RequireAdmin>
      <AdminShell title="My account">
        <AdminAccount />
      </AdminShell>
    </RequireAdmin>
  );
}
