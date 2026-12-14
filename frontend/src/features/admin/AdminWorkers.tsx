"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiSearch, FiShieldOff, FiUserCheck } from "react-icons/fi";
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
  formatNumber,
  statusTone,
  titleCase,
  type Column,
} from "@/components/admin/portal/PortalUI";
import { BulkBar, BulkDialog, ExportButton, useRowSelection, type BulkActionDef } from "@/components/admin/portal/BulkTools";
import { refreshAdminBadges } from "@/hooks/useAdminBadges";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { useAsyncData, useDebouncedValue } from "@/hooks/usePortalData";
import { onAssistantDataChanged } from "@/lib/assistantEvents";
import { portalWorkersApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { BulkActionName, PortalWorkerSummary } from "@/types/adminPortal";

const PAGE_SIZE = 20;

export default function AdminWorkers() {
  const router = useRouter();
  const { admin } = useAdminAuth();
  const canManage = admin?.permissions.includes("users.manage");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [verificationStatus, setVerificationStatus] = useState("");
  const [availability, setAvailability] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<PortalWorkerSummary | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const debounced = useDebouncedValue(search);
  const canExport = admin?.permissions.includes("users.export");
  const exportQuery = { search: debounced, status, verificationStatus, availability, sort };
  const selection = useRowSelection(JSON.stringify([page, exportQuery]));
  const [bulkAction, setBulkAction] = useState<BulkActionName | null>(null);
  const bulkActions: BulkActionDef[] = [{ action: "suspend", label: "Suspend selected", variant: "danger" }];

  const { data, loading, error, reload } = useAsyncData(
    () =>
      portalWorkersApi.list({
        page,
        limit: PAGE_SIZE,
        search: debounced,
        status,
        verificationStatus,
        availability,
        sort,
      }),
    [page, debounced, status, verificationStatus, availability, sort],
  );

  useEffect(() => onAssistantDataChanged("admin-users", () => void reload()), [reload]);

  const closeDialog = () => {
    setTarget(null);
    setReason("");
  };

  const handleToggle = async () => {
    if (!target) return;
    if (target.status !== "suspended" && reason.trim().length < 5) {
      toast("Provide a clear suspension reason (at least 5 characters).", "error");
      return;
    }
    setSaving(true);
    try {
      if (target.status === "suspended") {
        await portalWorkersApi.reactivate(target.id);
        toast("Worker reactivated.");
      } else {
        await portalWorkersApi.suspend(target.id, reason.trim());
        toast("Worker suspended.");
      }
      closeDialog();
      await reload();
      refreshAdminBadges();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Action failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<PortalWorkerSummary>[] = [
    {
      key: "worker",
      header: "Worker",
      render: (row) => (
        <div className="min-w-0">
          <Link href={`/admin/workers/${row.id}`} className="font-medium text-slate-900 hover:text-brand-700">
            {row.fullName || "Unnamed worker"}
          </Link>
          <div className="text-xs text-slate-500">{[row.city, row.state].filter(Boolean).join(", ") || "Location not set"}</div>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      render: (row) => (
        <div className="text-xs text-slate-600">
          <div>{row.phone || "—"}</div>
          <div className="text-slate-400">{row.email || "No email"}</div>
        </div>
      ),
    },
    {
      key: "skills",
      header: "Skills",
      render: (row) =>
        row.skills.length ? (
          <div className="flex max-w-[220px] flex-wrap gap-1">
            {row.skills.slice(0, 3).map((skill) => (
              <Badge key={skill} tone="neutral">
                {skill}
              </Badge>
            ))}
            {row.skills.length > 3 && <span className="text-xs text-slate-400">+{row.skills.length - 3}</span>}
          </div>
        ) : (
          <span className="text-xs text-slate-400">Not listed</span>
        ),
    },
    {
      key: "experience",
      header: "Exp.",
      align: "right",
      render: (row) => <span className="text-xs text-slate-600">{row.experienceYears ? `${row.experienceYears} yrs` : "—"}</span>,
    },
    {
      key: "rating",
      header: "Rating",
      align: "right",
      render: (row) => (
        <span className="text-xs text-slate-600">
          {row.rating ? row.rating.toFixed(1) : "—"} <span className="text-slate-400">({formatNumber(row.reviewCount)})</span>
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <Badge tone={statusTone(row.status)}>{titleCase(row.status)}</Badge>,
    },
    {
      key: "verification",
      header: "Verification",
      render: (row) => {
        const vs = row.verificationStatus || "approved";
        return (
          <Badge
            tone={
              vs === "approved"
                ? "success"
                : vs === "rejected"
                  ? "danger"
                  : vs === "more_info_requested"
                    ? "warning"
                    : "info"
            }
          >
            {vs === "more_info_requested"
              ? "Info requested"
              : vs === "approved"
                ? "Verified"
                : titleCase(vs)}
          </Badge>
        );
      },
    },
    {
      key: "registered",
      header: "Registered",
      render: (row) => <span className="text-xs text-slate-500">{formatDate(row.registeredAt)}</span>,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (row) =>
        canManage ? (
          <Button
            size="sm"
            variant={row.status === "suspended" ? "secondary" : "ghost"}
            icon={row.status === "suspended" ? <FiUserCheck size={13} /> : <FiShieldOff size={13} />}
            onClick={(event) => {
              event.stopPropagation();
              setTarget(row);
              setReason("");
            }}
          >
            {row.status === "suspended" ? "Reactivate" : "Suspend"}
          </Button>
        ) : null,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Workers"
        description="Every registered worker account, with live application activity and suspension controls."
        actions={canExport ? <ExportButton entity="workers" query={exportQuery} /> : undefined}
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
                placeholder="Name, phone, email, city or skill"
                className="pl-9"
              />
            </div>
          </Field>
          <Field label="Status">
            <Select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </Select>
          </Field>
          <Field label="Verification">
            <Select
              value={verificationStatus}
              onChange={(event) => {
                setVerificationStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Any verification</option>
              <option value="pending">Pending review</option>
              <option value="more_info_requested">Info requested</option>
              <option value="approved">Verified</option>
              <option value="rejected">Rejected</option>
            </Select>
          </Field>
          <Field label="Availability">
            <Select
              value={availability}
              onChange={(event) => {
                setAvailability(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Any</option>
              <option value="available">Available</option>
              <option value="unavailable">Unavailable</option>
            </Select>
          </Field>
          <Field label="Sort">
            <Select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="rating">Highest rated</option>
              <option value="name">Name A–Z</option>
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
                  isSelectable: (row) => row.status !== "suspended",
                  label: (row) => row.fullName || row.phone || row.id,
                }
              : undefined
          }
          columns={columns}
          rows={data?.data ?? []}
          getKey={(row) => row.id}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={(row) => router.push(`/admin/workers/${row.id}`)}
          empty={
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-900">No workers match these filters</p>
              <p className="mt-1 text-xs text-slate-500">Try clearing the search or choosing a different status.</p>
            </div>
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
        open={Boolean(target)}
        onClose={closeDialog}
        title={target?.status === "suspended" ? "Reactivate worker" : "Suspend worker"}
        description={
          target?.status === "suspended"
            ? `Restore access for ${target.fullName || "this worker"}.`
            : `Temporarily block ${target?.fullName || "this worker"} from the platform. Their data is preserved.`
        }
        footer={
          <>
            <Button variant="secondary" onClick={closeDialog} disabled={saving}>
              Cancel
            </Button>
            <Button variant={target?.status === "suspended" ? "success" : "danger"} loading={saving} onClick={handleToggle}>
              {target?.status === "suspended" ? "Reactivate" : "Suspend worker"}
            </Button>
          </>
        }
      >
        {target?.status === "suspended" ? (
          <p className="text-sm text-slate-600">
            Reason on file: <span className="font-medium text-slate-800">{target.suspensionReason || "No reason recorded"}</span>
          </p>
        ) : (
          <Field label="Suspension reason" hint="Shown in the audit log. The worker is not sent this text automatically.">
            <Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain why this account is being suspended…" />
          </Field>
        )}
      </Modal>

      <BulkDialog
        entity="workers"
        action={bulkAction}
        ids={[...selection.selected]}
        labels={Object.fromEntries((data?.data ?? []).map((row) => [row.id, row.fullName || row.phone || row.id]))}
        onClose={() => setBulkAction(null)}
        onDone={() => {
          selection.clear();
          void reload();
        }}
      />
    </div>
  );
}