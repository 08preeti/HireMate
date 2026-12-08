"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiAlertTriangle, FiCheckCircle, FiSearch, FiShield, FiSlash } from "react-icons/fi";
import {
  Badge,
  Button,
  Card,
  DataTable,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
  formatDate,
  formatMoney,
  formatNumber,
  statusTone,
  titleCase,
  type Column,
} from "@/components/admin/portal/PortalUI";
import { BulkBar, BulkDialog, ExportButton, useRowSelection, type BulkActionDef } from "@/components/admin/portal/BulkTools";
import { refreshAdminBadges } from "@/hooks/useAdminBadges";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { useAsyncData, useDebouncedValue } from "@/hooks/usePortalData";
import { portalJobsApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { BulkActionName, PortalJobSummary } from "@/types/adminPortal";

const PAGE_SIZE = 20;

type ModerationAction = "approve" | "reject" | "suspend" | "restore";

export default function AdminJobs() {
  const router = useRouter();
  const { admin } = useAdminAuth();
  const canManage = admin?.permissions.includes("jobs.manage");
  const [search, setSearch] = useState("");
  const [moderation, setModeration] = useState("");
  const [lifecycle, setLifecycle] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<PortalJobSummary | null>(null);
  const [action, setAction] = useState<ModerationAction>("approve");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const debounced = useDebouncedValue(search);
  const canExport = admin?.permissions.includes("jobs.export");
  const exportQuery = { search: debounced, moderationStatus: moderation, lifecycleStatus: lifecycle, sort };
  const selection = useRowSelection(JSON.stringify([page, exportQuery]));
  const [bulkAction, setBulkAction] = useState<BulkActionName | null>(null);
  const bulkActions: BulkActionDef[] = [
    { action: "approve", label: "Approve selected", variant: "success" },
    { action: "suspend", label: "Suspend selected", variant: "danger" },
  ];

  const { data, loading, error, reload } = useAsyncData(
    () =>
      portalJobsApi.list({
        page,
        limit: PAGE_SIZE,
        search: debounced,
        moderationStatus: moderation,
        lifecycleStatus: lifecycle,
        sort,
      }),
    [page, debounced, moderation, lifecycle, sort],
  );

  const openModeration = (job: PortalJobSummary, next?: ModerationAction) => {
    setTarget(job);
    setReason("");
    setAction(next ?? (job.moderationStatus === "approved" ? "suspend" : "approve"));
  };

  const close = () => {
    setTarget(null);
    setReason("");
  };

  const submit = async () => {
    if (!target) return;
    if ((action === "reject" || action === "suspend") && reason.trim().length < 5) {
      toast("A reason of at least 5 characters is required.", "error");
      return;
    }
    setSaving(true);
    try {
      await portalJobsApi.moderate(target.id, { action, reason: reason.trim() });
      toast(`Job ${action === "approve" || action === "restore" ? "approved" : action === "reject" ? "rejected" : "suspended"}.`);
      close();
      await reload();
      refreshAdminBadges();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Moderation failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<PortalJobSummary>[] = [
    {
      key: "job",
      header: "Job",
      render: (row) => (
        <div className="max-w-[260px]">
          <Link href={`/admin/jobs/${row.id}`} className="font-medium text-slate-900 hover:text-brand-700">
            {row.title}
          </Link>
          <div className="truncate text-xs text-slate-500">{row.employer?.companyName || "Unknown employer"}</div>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      render: (row) => (
        <div className="text-xs text-slate-600">
          <div>{row.category || "—"}</div>
          <div className="text-slate-400">{titleCase(row.jobType)}</div>
        </div>
      ),
    },
    { key: "location", header: "Location", render: (row) => <span className="text-xs text-slate-600">{row.location || "—"}</span> },
    {
      key: "salary",
      header: "Pay",
      align: "right",
      render: (row) => <span className="text-xs text-slate-700">{formatMoney(row.salaryMin, row.salaryPeriod)}</span>,
    },
    { key: "applications", header: "Apps", align: "right", render: (row) => <span className="text-xs text-slate-700">{formatNumber(row.applicationCount)}</span> },
    { key: "lifecycle", header: "Lifecycle", render: (row) => <Badge tone={statusTone(row.lifecycleStatus)}>{titleCase(row.lifecycleStatus)}</Badge> },
    { key: "moderation", header: "Moderation", render: (row) => <Badge tone={statusTone(row.moderationStatus)}>{titleCase(row.moderationStatus)}</Badge> },
    { key: "posted", header: "Posted", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.postedAt)}</span> },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (row) =>
        canManage ? (
          <Button size="sm" variant="ghost" icon={<FiShield size={13} />} onClick={(event) => { event.stopPropagation(); openModeration(row); }}>
            Moderate
          </Button>
        ) : null,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Jobs"
        description="Every job post from the live database. Moderation is separate from the employer's lifecycle status."
        actions={canExport ? <ExportButton entity="jobs" query={exportQuery} /> : undefined}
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
                placeholder="Title, description, category or location"
                className="pl-9"
              />
            </div>
          </Field>
          <Field label="Moderation">
            <Select
              value={moderation}
              onChange={(event) => {
                setModeration(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
              <option value="suspended">Suspended</option>
            </Select>
          </Field>
          <Field label="Lifecycle">
            <Select
              value={lifecycle}
              onChange={(event) => {
                setLifecycle(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
              <option value="filled">Filled</option>
            </Select>
          </Field>
          <Field label="Sort">
            <Select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="salary">Highest pay</option>
            </Select>
          </Field>
        </div>

        {canManage && (
          <BulkBar
            count={selection.selected.size}
            actions={bulkActions}
            onAction={setBulkAction}
            onClear={selection.clear}
          />
        )}

        <DataTable
          selection={
            canManage
              ? {
                  selected: selection.selected,
                  onToggle: selection.toggle,
                  onToggleAll: selection.toggleAll,
                  isSelectable: (row) => true,
                  label: (row) => row.title || row.id,
                }
              : undefined
          }
          columns={columns}
          rows={data?.data ?? []}
          getKey={(row) => row.id}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={(row) => router.push(`/admin/jobs/${row.id}`)}
          empty={<p className="px-5 py-12 text-center text-sm text-slate-500">No jobs match these filters.</p>}
        />

        {data && data.pagination.total > 0 && (
          <Pagination page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} limit={data.pagination.limit} onPage={setPage} />
        )}
      </Card>

      <Modal
        open={Boolean(target)}
        onClose={close}
        title="Moderate job"
        description={target ? `${target.title} · ${target.employer?.companyName || "Unknown employer"}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={saving}>
              Cancel
            </Button>
            <Button
              variant={action === "reject" || action === "suspend" ? "danger" : "success"}
              loading={saving}
              onClick={submit}
              icon={action === "reject" || action === "suspend" ? <FiSlash size={14} /> : <FiCheckCircle size={14} />}
            >
              {action === "approve" ? "Approve job" : action === "reject" ? "Reject job" : action === "suspend" ? "Suspend job" : "Restore job"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-25 p-3 text-xs text-slate-600">
            Current moderation: <strong className="text-slate-800">{titleCase(target?.moderationStatus)}</strong> · Lifecycle:{" "}
            <strong className="text-slate-800">{titleCase(target?.lifecycleStatus)}</strong>. Moderation never changes the lifecycle.
          </div>
          <Field label="Action">
            <Select value={action} onChange={(event) => setAction(event.target.value as ModerationAction)}>
              {target?.moderationStatus === "approved" ? (
                <>
                  <option value="suspend">Suspend (hide from workers)</option>
                  <option value="reject">Reject</option>
                </>
              ) : (
                <>
                  <option value="approve">Approve</option>
                  <option value="restore">Restore to approved</option>
                  <option value="reject">Reject</option>
                  <option value="suspend">Suspend</option>
                </>
              )}
            </Select>
          </Field>
          <Field label="Reason" hint={action === "approve" || action === "restore" ? "Optional note for the audit log." : "Required (at least 5 characters)."}>
            <Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain the moderation decision…" />
          </Field>
          {action === "reject" && (
            <div className="flex items-start gap-2 rounded-lg bg-danger-50 p-3 text-xs text-danger-700">
              <FiAlertTriangle className="mt-0.5 shrink-0" size={14} />
              Rejecting removes the job from public listings. The employer keeps the record.
            </div>
          )}
        </div>
      </Modal>

      <BulkDialog
        entity="jobs"
        action={bulkAction}
        ids={[...selection.selected]}
        labels={Object.fromEntries((data?.data ?? []).map((row) => [row.id, row.title || row.id]))}
        onClose={() => setBulkAction(null)}
        onDone={() => {
          selection.clear();
          void reload();
        }}
      />
    </div>
  );
}
