const STATUS_STYLES: Record<string, string> = {
  active: "bg-green-50 text-green-700",
  pending: "bg-amber-50 text-amber-700",
  accepted: "bg-blue-50 text-blue-700",
  confirmed: "bg-blue-50 text-blue-700",
  on_the_way: "bg-blue-50 text-blue-700",
  arrived: "bg-blue-50 text-blue-700",
  filled: "bg-indigo-50 text-indigo-700",
  completed: "bg-green-50 text-green-700",
  closed: "bg-gray-100 text-gray-600",
  declined: "bg-red-50 text-red-700",
  rejected: "bg-red-50 text-red-700",
  cancelled: "bg-gray-100 text-gray-600",
  withdrawn: "bg-gray-100 text-gray-600",
};

export const statusLabel = (status: string) =>
  status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export default function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status] ?? "bg-gray-100 text-gray-600"}`}
    >
      {statusLabel(status)}
    </span>
  );
}
