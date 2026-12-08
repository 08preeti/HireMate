"use client";

import { useState } from "react";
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
import { portalEmployersApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { BulkActionName, PortalEmployerSummary } from "@/types/adminPortal";

const PAGE_SIZE = 20;

type EmployerRow = PortalEmployerSummary & { jobCount?: number; applicationCount?: number };

export default function AdminEmployers() {
  const router = useRouter();
  const { admin } = useAdminAuth();
  const canManage = admin?.permissions.includes("users.manage");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [verified, setVerified] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<EmployerRow | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const debounced = useDebouncedValue(search);
  const canExport = admin?.permissions.includes("users.export");
  const exportQuery = { search: debounced, status, verified, sort };
  const selection = useRowSelection(JSON.stringify([page, exportQuery]));
  const [bulkAction, setBulkAction] = useState<BulkActionName | null>(null);
  const bulkActions: BulkActionDef[] = [
    { action: "approve", label: "Approve (verify) selected", variant: "success" },
    { action: "suspend", label: "Suspend selected", variant: "danger" },
  ];

  const { data, loading, error, reload } = useAsyncData(
    () => portalEmployersApi.list({ page, limit: PAGE_SIZE, search: debounced, status, verified, sort }),
    [page, debounced, status, verified, sort],
  );

  const close = () => {
    setTarget(null);
    setReason("");
  };

  const toggle = async () => {
    if (!target) return;
    if (target.status !== "suspended" && reason.trim().length < 5) {
      toast("Provide a clear suspension reason (at least 5 characters).", "error");
      return;
    }
    setSaving(true);
    try {
      if (target.status === "suspended") {
        await portalEmployersApi.reactivate(target.id);
        toast("Employer reactivated.");
      } else {
        await portalEmployersApi.suspend(target.id, reason.trim());
        toast("Employer suspended.");
      }
      close();
      await reload();
      refreshAdminBadges();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Action failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<EmployerRow>[] = [
    {
      key: "company",
      header: "Employer",
      render: (row) => (
        <div>
          <Link href={`/admin/employers/${row.id}`} className="font-medium text-slate-900 hover:text-brand-700">
            {row.companyName || "Unnamed employer"}
          </Link>
          <div className="text-xs text-slate-500">{row.industry || "Industry not set"}</div>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      render: (row) => (
        <div className="text-xs text-slate-600">
          <div>{row.contactName || "—"}</div>
          <div className="text-slate-400">{row.email || row.phone || "No contact"}</div>
        </div>
      ),
    },
    {
      key: "location",
      header: "Location",
      render: (row) => <span className="text-xs text-slate-600">{[row.city, row.state].filter(Boolean).join(", ") || "—"}</span>,
    },
    { key: "jobs", header: "Jobs", align: "right", render: (row) => <span className="text-xs text-slate-700">{formatNumber(row.jobCount ?? 0)}</span> },
    {
      key: "applications",
      header: "Applications",
      align: "right",
      render: (row) => <span className="text-xs text-slate-700">{formatNumber(row.applicationCount ?? 0)}</span>,
    },
    {
      key: "verified",
      header: "Verified",
      render: (row) => <Badge tone={row.verified ? "success" : "neutral"}>{row.verified ? "Verified" : "Unverified"}</Badge>,
    },
    { key: "status", header: "Status", render: (row) => <Badge tone={statusTone(row.status)}>{titleCase(row.status)}</Badge> },
    { key: "registered", header: "Registered", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.registeredAt)}</span> },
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
      <PageHeader title="Employers" description="Employer accounts, hiring activity and moderation controls." />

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
                placeholder="Company, contact, email, city or industry"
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
            <Select value={verified} onChange={(event) => setVerified(event.target.value)}>
              <option value="">Any</option>
              <option value="true">Verified</option>
              <option value="false">Unverified</option>
            </Select>
          </Field>
          <Field label="Sort">
            <Select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="rating">Highest rated</option>
              <option value="name">Company A–Z</option>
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
                  label: (row) => row.companyName || row.email || row.id,
                }
              : undefined
          }
          columns={columns}
          rows={(data?.data ?? []) as EmployerRow[]}
          getKey={(row) => row.id}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={(row) => router.push(`/admin/employers/${row.id}`)}
          empty={<p className="px-5 py-12 text-center text-sm text-slate-500">No employers match these filters.</p>}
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
        onClose={close}
        title={target?.status === "suspended" ? "Reactivate employer" : "Suspend employer"}
        description={
          target?.status === "suspended"
            ? `Restore access for ${target.companyName || "this employer"}.`
            : `Suspend ${target?.companyName || "this employer"}. Existing jobs and applications stay intact.`
        }
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={saving}>
              Cancel
            </Button>
            <Button variant={target?.status === "suspended" ? "success" : "danger"} loading={saving} onClick={toggle}>
              {target?.status === "suspended" ? "Reactivate" : "Suspend employer"}
            </Button>
          </>
        }
      >
        {target?.status === "suspended" ? (
          <p className="text-sm text-slate-600">
            Reason on file: <span className="font-medium text-slate-800">{target.suspensionReason || "No reason recorded"}</span>
          </p>
        ) : (
          <Field label="Suspension reason" hint="Recorded in the audit log.">
            <Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain why this employer is being suspended…" />
          </Field>
        )}
      </Modal>

      <BulkDialog
        entity="employers"
        action={bulkAction}
        ids={[...selection.selected]}
        labels={Object.fromEntries((data?.data ?? []).map((row) => [row.id, row.companyName || row.email || row.id]))}
        onClose={() => setBulkAction(null)}
        onDone={() => {
          selection.clear();
          void reload();
        }}
      />
    </div>
  );
}
