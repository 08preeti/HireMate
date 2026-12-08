import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminAnalytics from "@/features/admin/AdminAnalytics";

export default function AdminAnalyticsPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Analytics">
        <AdminAnalytics />
      </AdminShell>
    </RequireAdmin>
  );
}
