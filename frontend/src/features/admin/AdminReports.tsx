"use client";

import { useState } from "react";
import { FiSearch } from "react-icons/fi";
import {
  Badge,
  Button,
  Card,
  DataTable,
  DetailGrid,
  DetailItem,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingBlock,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
  formatDate,
  formatDateTime,
  statusTone,
  titleCase,
  type Column,
} from "@/components/admin/portal/PortalUI";
import { useAsyncData, useDebouncedValue } from "@/hooks/usePortalData";
import { portalReportsApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type {
  PortalReport,
  PortalReportPriority,
  PortalReportStatus,
} from "@/types/adminPortal";

const PAGE_SIZE = 20;

export default function AdminReports() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<PortalReportStatus | "">("");
  const [priority, setPriority] = useState<PortalReportPriority | "">("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<PortalReport | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const debounced = useDebouncedValue(search);

  const { data, loading, error, reload } = useAsyncData(
    () =>
      portalReportsApi.list({
        page,
        limit: PAGE_SIZE,
        search: debounced,
        status,
        priority,
      }),
    [page, debounced, status, priority],
  );

  const openReport = async (id: string) => {
    setDetailLoading(true);
    try {
      const response = await portalReportsApi.get(id);
      setDetail(response.data);
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : "Could not load report",
        "error",
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async (id: string) => {
    const response = await portalReportsApi.get(id);
    setDetail(response.data);
    await reload();
  };

  const columns: Column<PortalReport>[] = [
    {
      key: "reference",
      header: "Report",
      render: (row) => (
        <button
          type="button"
          onClick={() => void openReport(row.id)}
          className="text-left"
        >
          <span className="block font-medium text-slate-900 hover:text-brand-700">
            {row.reference}
          </span>
          <span className="block text-[11px] text-slate-500">
            {row.category}
          </span>
        </button>
      ),
    },
    {
      key: "subject",
      header: "Subject",
      render: (row) => (
        <div className="max-w-[220px]">
          <div className="truncate text-xs text-slate-700">
            {row.subjectLabel || titleCase(row.subjectType)}
          </div>
          <div className="text-[11px] text-slate-400">
            {titleCase(row.reporterType)} ·{" "}
            {row.reporterName ||
              row.reporterEmail ||
              row.reporterPhone ||
              "Unknown"}
          </div>
        </div>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      render: (row) => (
        <Badge tone={statusTone(row.priority)}>{titleCase(row.priority)}</Badge>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <Badge tone={statusTone(row.status)}>{titleCase(row.status)}</Badge>
      ),
    },
    {
      key: "assigned",
      header: "Assigned",
      render: (row) => (
        <span className="text-xs text-slate-600">
          {row.assignedToName || "Unassigned"}
        </span>
      ),
    },
    {
      key: "notes",
      header: "Notes",
      align: "right",
      render: (row) => (
        <span className="text-xs text-slate-600">{row.noteCount}</span>
      ),
    },
    {
      key: "submitted",
      header: "Submitted",
      render: (row) => (
        <span className="text-xs text-slate-500">
          {formatDate(row.submittedAt)}
        </span>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Reports"
        description="Trust and safety reports raised by workers and employers. Every action is audited and stored in the live database."
      />

      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          <Field label="Search" className="min-w-[220px] flex-1">
            <div className="relative">
              <FiSearch
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                size={15}
              />
              <Input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Reference, reporter, subject or description"
                className="pl-9"
              />
            </div>
          </Field>
          <Field label="Status">
            <Select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as PortalReportStatus | "");
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="under_review">Under review</option>
              <option value="resolved">Resolved</option>
              <option value="rejected">Rejected</option>
            </Select>
          </Field>
          <Field label="Priority">
            <Select
              value={priority}
              onChange={(event) => {
                setPriority(event.target.value as PortalReportPriority | "");
                setPage(1);
              }}
            >
              <option value="">Any priority</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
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
          onRowClick={(row) => void openReport(row.id)}
          empty={
            <p className="px-5 py-12 text-center text-sm text-slate-500">
              No reports match these filters.
            </p>
          }
        />

        {data && data.pagination.total > 0 && (
          <Pagination
            page={data.pagination.page}
            pages={data.pagination.pages}
            total={data.pagination.total}
            limit={data.pagination.limit}
            onPage={setPage}
          />
        )}
      </Card>

      <Modal
        open={Boolean(detail) || detailLoading}
        onClose={() => setDetail(null)}
        title="Report detail"
        size="xl"
      >
        {detailLoading ? (
          <LoadingBlock rows={6} />
        ) : detail ? (
          <ReportDetail
            report={detail}
            onRefresh={() => refreshDetail(detail.id)}
          />
        ) : (
          <EmptyState title="No report selected" />
        )}
      </Modal>
    </div>
  );
}

function ReportDetail({
  report,
  onRefresh,
}: {
  report: PortalReport;
  onRefresh: () => Promise<void>;
}) {
  const closed = report.status === "resolved" || report.status === "rejected";
  const [action, setAction] = useState<PortalReportStatus>("under_review");
  const [note, setNote] = useState("");
  const [resolution, setResolution] = useState("");
  const [noteOnly, setNoteOnly] = useState("");
  const [saving, setSaving] = useState(false);

  const submitStatus = async () => {
    if (action === "resolved" && resolution.trim().length < 5) {
      toast("Add a resolution summary before resolving.", "error");
      return;
    }
    if (action === "rejected" && note.trim().length < 5) {
      toast("Add a short reason before rejecting.", "error");
      return;
    }
    setSaving(true);
    try {
      await portalReportsApi.setStatus(report.id, {
        status: action as "under_review" | "resolved" | "rejected",
        note: note.trim(),
        resolution: resolution.trim(),
      });
      toast("Report updated.");
      setNote("");
      setResolution("");
      await onRefresh();
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : "Could not update report",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const addNote = async () => {
    if (noteOnly.trim().length < 2) return;
    setSaving(true);
    try {
      await portalReportsApi.addNote(report.id, noteOnly.trim());
      toast("Internal note added.");
      setNoteOnly("");
      await onRefresh();
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : "Could not add note",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const assignToMe = async () => {
    setSaving(true);
    try {
      await portalReportsApi.assign(report.id, { assignToSelf: true });
      toast("Assigned to you.");
      await onRefresh();
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : "Could not assign report",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold text-slate-900">
              {report.reference}
            </h3>
            <Badge tone={statusTone(report.status)}>
              {titleCase(report.status)}
            </Badge>
            <Badge tone={statusTone(report.priority)}>
              {titleCase(report.priority)}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {report.category} · reported {formatDateTime(report.submittedAt)}
            {report.resolvedAt
              ? ` · closed ${formatDateTime(report.resolvedAt)}`
              : ""}
          </p>
        </div>
        {!closed && (
          <Button
            size="sm"
            variant="secondary"
            onClick={assignToMe}
            loading={saving}
          >
            Assign to me
          </Button>
        )}
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-25 p-4">
        <p className="whitespace-pre-line text-sm text-slate-700">
          {report.description}
        </p>
        {report.attachments.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {report.attachments.map((file) => (
              <a
                key={file.url}
                href={file.url}
                target="_blank"
                rel="noreferrer"
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-brand-600 hover:bg-slate-50"
              >
                {file.name || "Attachment"}
              </a>
            ))}
          </div>
        )}
      </div>

      <DetailGrid>
        <DetailItem label="Reporter">
          {report.reporterName || "Unknown"} ({titleCase(report.reporterType)})
          {report.reporterPhone ? (
            <span className="block text-xs text-slate-500">
              {report.reporterPhone}
            </span>
          ) : null}
          {report.reporterEmail ? (
            <span className="block text-xs text-slate-500">
              {report.reporterEmail}
            </span>
          ) : null}
          {report.reporterId ? (
            <span className="block font-mono text-xs text-slate-400">
              {report.reporterId}
            </span>
          ) : null}
          <span className="block text-[11px] text-slate-400">
            Visible to admins only. The reported user is never told.
          </span>
        </DetailItem>
        <DetailItem label="Subject">
          {report.subjectLabel || titleCase(report.subjectType)}
          <span className="block font-mono text-xs text-slate-400">
            {report.subjectId || "—"}
          </span>
        </DetailItem>
        <DetailItem label="Assigned to">
          {report.assignedToName || "Unassigned"}
        </DetailItem>
        <DetailItem label="Resolution">
          {report.resolution || "Not resolved"}
        </DetailItem>
      </DetailGrid>

      <div>
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Internal notes
        </div>
        {report.notes.length ? (
          <ul className="space-y-3">
            {report.notes.map((entry, index) => (
              <li
                key={index}
                className="rounded-lg border border-slate-100 bg-white p-3"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="font-medium text-slate-700">
                    {entry.authorName}
                  </span>
                  <span>{formatDateTime(entry.createdAt)}</span>
                </div>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-700">
                  {entry.note}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No internal notes yet.</p>
        )}
      </div>

      {!closed && (
        <div className="space-y-4 rounded-lg border border-slate-200 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Update status
          </div>
          <p className="-mt-2 text-xs text-slate-500">
            Resolving or rejecting sends the reporter an in-app notification (no
            notes or resolution text are shared).
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="New status">
              <Select
                value={action}
                onChange={(event) =>
                  setAction(event.target.value as PortalReportStatus)
                }
              >
                <option value="under_review">Under review</option>
                <option value="resolved">Resolved</option>
                <option value="rejected">Rejected</option>
              </Select>
            </Field>
            <Field
              label="Resolution summary"
              hint={
                action === "resolved" ? "Required when resolving." : "Optional."
              }
            >
              <Input
                value={resolution}
                onChange={(event) => setResolution(event.target.value)}
                placeholder="What was done?"
              />
            </Field>
          </div>
          <Field
            label="Note"
            hint={
              action === "rejected"
                ? "Required when rejecting."
                : "Added to the internal note history."
            }
          >
            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Add context for the audit trail…"
            />
          </Field>
          <div className="flex justify-end">
            <Button loading={saving} onClick={submitStatus}>
              Save status
            </Button>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Add note only
            </div>
            <div className="mt-2 flex gap-2">
              <Input
                value={noteOnly}
                onChange={(event) => setNoteOnly(event.target.value)}
                placeholder="Internal note…"
              />
              <Button
                variant="secondary"
                loading={saving}
                onClick={addNote}
                disabled={noteOnly.trim().length < 2}
              >
                Add note
              </Button>
            </div>
          </div>
        </div>
      )}

      {closed && !report.notes.length && (
        <ErrorState message="This report is closed." />
      )}
    </div>
  );
}
