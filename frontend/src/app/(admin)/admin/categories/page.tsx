import RequireAdmin from "@/components/admin/RequireAdmin";
import AdminShell from "@/components/admin/AdminShell";
import AdminCategories from "@/features/admin/AdminCategories";

export default function AdminCategoriesPage() {
  return (
    <RequireAdmin>
      <AdminShell title="Job categories">
        <AdminCategories />
      </AdminShell>
    </RequireAdmin>
  );
}
