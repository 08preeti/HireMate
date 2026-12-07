"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiSearch } from "react-icons/fi";
import {
  Badge,
  Card,
  DataTable,
  Field,
  Input,
  PageHeader,
  Pagination,
  Select,
  formatDate,
  statusTone,
  titleCase,
  type Column,
} from "@/components/admin/portal/PortalUI";
import { useAsyncData, useDebouncedValue } from "@/hooks/usePortalData";
import { portalApplicationsApi } from "@/services/adminPortalApi";
import type { PortalApplicationSummary, PortalApplicationStatus, PortalWorkStatus } from "@/types/adminPortal";

const PAGE_SIZE = 20;

const STATUSES: { value: PortalApplicationStatus | ""; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "shortlisted", label: "Shortlisted" },
  { value: "hired", label: "Hired" },
  { value: "rejected", label: "Rejected" },
  { value: "withdrawn", label: "Withdrawn" },
];

const WORK_STATUSES: { value: PortalWorkStatus | ""; label: string }[] = [
  { value: "", label: "Any work status" },
  { value: "not_started", label: "Not started" },
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

export default function AdminApplications() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<PortalApplicationStatus | "">("");
  const [workStatus, setWorkStatus] = useState<PortalWorkStatus | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const debounced = useDebouncedValue(search);

  const { data, loading, error, reload } = useAsyncData(
    () =>
      portalApplicationsApi.list({
        page,
        limit: PAGE_SIZE,
        search: debounced,
        status,
        workStatus,
        from,
        to,
      }),
    [page, debounced, status, workStatus, from, to],
  );

  const columns: Column<PortalApplicationSummary>[] = [
    {
      key: "worker",
      header: "Worker",
      render: (row) => (
        <Link href={`/admin/applications/${row.id}`} className="font-medium text-slate-900 hover:text-brand-700">
          {row.worker?.fullName || "Unnamed worker"}
        </Link>
      ),
    },
    {
      key: "job",
      header: "Job",
      render: (row) => (
        <div className="max-w-[220px]">
          <div className="truncate text-xs text-slate-700">{row.job?.title || "Job unavailable"}</div>
          <div className="truncate text-[11px] text-slate-400">{row.employer?.companyName || "Unknown employer"}</div>
        </div>
      ),
    },
    { key: "status", header: "Status", render: (row) => <Badge tone={statusTone(row.status)}>{titleCase(row.status)}</Badge> },
    { key: "work", header: "Work", render: (row) => <Badge tone={statusTone(row.workStatus)}>{titleCase(row.workStatus)}</Badge> },
    {
      key: "ratings",
      header: "Ratings",
      render: (row) => (
        <div className="text-xs text-slate-600">
          <div>Worker: {row.workerRating ? `${row.workerRating}/5` : "—"}</div>
          <div className="text-slate-400">Employer: {row.employerRating ? `${row.employerRating}/5` : "—"}</div>
        </div>
      ),
    },
    { key: "applied", header: "Applied", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.appliedAt)}</span> },
  ];

  return (
    <div>
      <PageHeader
        title="Applications"
        description="Every application from the live database, with the original status mapped to the portal workflow and derived work state."
      />

      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          <Field label="Search" className="min-w-[220px] flex-1">
            <div className="relative">
              <FiSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
              <Input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Worker, employer, job title, phone or application ID"
                className="pl-9"
              />
            </div>
          </Field>
          <Field label="Status">
            <Select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as PortalApplicationStatus | "");
                setPage(1);
              }}
            >
              {STATUSES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Work status">
            <Select
              value={workStatus}
              onChange={(event) => {
                setWorkStatus(event.target.value as PortalWorkStatus | "");
                setPage(1);
              }}
            >
              {WORK_STATUSES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Applied from">
            <Input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} />
          </Field>
          <Field label="to">
            <Input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} />
          </Field>
        </div>

        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          getKey={(row) => row.id}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={(row) => router.push(`/admin/applications/${row.id}`)}
          empty={<p className="px-5 py-12 text-center text-sm text-slate-500">No applications match these filters.</p>}
        />

        {data && data.pagination.total > 0 && (
          <Pagination page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} limit={data.pagination.limit} onPage={setPage} />
        )}
      </Card>
    </div>
  );
}
