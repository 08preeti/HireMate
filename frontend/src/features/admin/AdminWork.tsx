"use client";

import { useState } from "react";
import Link from "next/link";
import { FiSearch } from "react-icons/fi";
import {
  Badge,
  Card,
  DataTable,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  formatDate,
  formatDateTime,
  statusTone,
  titleCase,
  type Column,
} from "@/components/admin/portal/PortalUI";
import { useAsyncData, useDebouncedValue } from "@/hooks/usePortalData";
import { portalWorkApi } from "@/services/adminPortalApi";
import type { PortalWorkRecord } from "@/types/adminPortal";

const PAGE_SIZE = 20;

export default function AdminWork() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PortalWorkRecord | null>(null);
  const debounced = useDebouncedValue(search);

  const { data, loading, error, reload } = useAsyncData(
    () => portalWorkApi.list({ page, limit: PAGE_SIZE, search: debounced, status }),
    [page, debounced, status],
  );

  const columns: Column<PortalWorkRecord>[] = [
    {
      key: "worker",
      header: "Worker",
      render: (row) => <span className="font-medium text-slate-900">{row.worker?.fullName || "Worker"}</span>,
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
    { key: "status", header: "Work status", render: (row) => <Badge tone={statusTone(row.workStatus)}>{titleCase(row.workStatus)}</Badge> },
    { key: "started", header: "Started", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.workStartedAt)}</span> },
    { key: "completed", header: "Completed", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.workCompletedAt)}</span> },
    {
      key: "rating",
      header: "Rating",
      align: "right",
      render: (row) => <span className="text-xs text-slate-600">{row.workerRating ? `${row.workerRating}/5` : "—"}</span>,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Work"
        description="Read-only view of engagements derived from real application statuses. The portal never edits worker or employer work data."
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
                placeholder="Worker, employer, job title or phone"
                className="pl-9"
              />
            </div>
          </Field>
          <Field label="Work status">
            <Select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All work</option>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </Field>
        </div>

        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          getKey={(row) => row.id}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={setSelected}
          empty={<p className="px-5 py-12 text-center text-sm text-slate-500">No work records match these filters.</p>}
        />

        {data && data.pagination.total > 0 && (
          <Pagination page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} limit={data.pagination.limit} onPage={setPage} />
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.job?.title || "Work record"}` : "Work record"}
        description={selected ? `${selected.worker?.fullName || "Worker"} · ${selected.employer?.companyName || "Employer"}` : undefined}
        size="lg"
        footer={
          selected ? (
            <Link
              href={`/admin/applications/${selected.id}`}
              className="inline-flex h-10 items-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700"
            >
              Open source application
            </Link>
          ) : null
        }
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={statusTone(selected.workStatus)}>{titleCase(selected.workStatus)}</Badge>
              <span className="text-xs text-slate-500">Started {formatDateTime(selected.workStartedAt)}</span>
              <span className="text-xs text-slate-500">Completed {formatDateTime(selected.workCompletedAt)}</span>
              {selected.workCancelledAt && <span className="text-xs text-slate-500">Cancelled {formatDateTime(selected.workCancelledAt)}</span>}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-25 p-3">
              <p className="text-xs text-slate-600">
                This record is derived from application <span className="font-mono text-slate-800">{selected.id}</span>. It is read-only in the
                admin portal.
              </p>
            </div>

            {selected.timeline?.length ? (
              <ol className="space-y-3">
                {selected.timeline.map((entry, index) => (
                  <li key={`${entry.label}-${index}`} className="flex gap-3">
                    <span className="mt-1.5 h-[9px] w-[9px] shrink-0 rounded-full bg-brand-500" />
                    <div>
                      <div className="text-sm font-medium text-slate-900">{titleCase(entry.label)}</div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateTime(entry.at)} · {titleCase(entry.actor)}
                      </div>
                      {entry.detail && <p className="mt-0.5 text-sm text-slate-600">{entry.detail}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-slate-500">No timeline entries recorded.</p>
            )}

            {selected.workNotes && (
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Work notes</div>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{selected.workNotes}</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
