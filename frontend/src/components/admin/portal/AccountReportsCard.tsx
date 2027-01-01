"use client";

import Link from "next/link";
import {
  Badge,
  SectionCard,
  formatDate,
  statusTone,
  titleCase,
} from "@/components/admin/portal/PortalUI";
import type { PortalAccountReports } from "@/types/adminPortal";
export default function AccountReportsCard({
  reports,
}: {
  reports?: PortalAccountReports;
}) {
  const items = reports?.items ?? [];
  return (
    <SectionCard
      title="Reports against this account"
      description={
        reports && reports.total > 0
          ? `${reports.total} report${reports.total === 1 ? "" : "s"} in total, ${reports.open} still open`
          : "Reports other users filed about this account or its jobs"
      }
      bodyClassName="p-0"
    >
      {items.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500">
          No reports have been filed against this account.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((r) => (
            <li key={r.id}>
              <Link
                href={`/admin/reports?open=${r.id}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 hover:bg-slate-50"
              >
                <span className="font-mono text-xs font-semibold text-brand-600">
                  {r.reference}
                </span>
                <Badge tone={statusTone(r.status)}>{titleCase(r.status)}</Badge>
                <span className="text-sm text-slate-700">
                  {r.subjectLabel || titleCase(r.subjectType)}
                </span>
                <span className="text-xs text-slate-400">
                  {titleCase(r.subjectType)}
                </span>
                <span className="ml-auto text-xs text-slate-500">
                  {formatDate(r.submittedAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
