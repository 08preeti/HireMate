import AdminShell from "@/components/admin/AdminShell";
import AdminMonetization from "@/features/admin/AdminMonetization";

export default function AdminMonetizationPage() {
  return (
    <AdminShell title="Subscriptions">
      <AdminMonetization />
    </AdminShell>
  );
}
