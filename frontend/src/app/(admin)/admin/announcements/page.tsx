import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminAnnouncements from "@/features/admin/AdminAnnouncements";

export default function AdminAnnouncementsPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Announcements">
        <AdminAnnouncements />
      </AdminShell>
    </RequireAdmin>
  );
}
