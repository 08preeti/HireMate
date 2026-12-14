"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiCheck, FiSearch, FiShieldOff, FiUserCheck, FiX } from "react-icons/fi";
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
import { useAdminAuth } from "@/context/AdminAuthContext";
import { useAsyncData, useDebouncedValue } from "@/hooks/usePortalData";
import { onAssistantDataChanged } from "@/lib/assistantEvents";
import { portalEmployersApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { PortalEmployerSummary } from "@/types/adminPortal";

const PAGE_SIZE = 20;

type EmployerRow = PortalEmployerSummary & { jobCount?: number; applicationCount?: number };

export default function AdminEmployers() {
  const router = useRouter();
  const { admin } = useAdminAuth();
  const canManage = admin?.permissions.includes("users.manage");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [verificationStatus, setVerificationStatus] = useState("");
  const [verified, setVerified] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<EmployerRow | null>(null);
  const [rejecting, setRejecting] = useState<EmployerRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const debounced = useDebouncedValue(search);

  const { data, loading, error, reload } = useAsyncData(
    () => portalEmployersApi.list({ page, limit: PAGE_SIZE, search: debounced, status, verificationStatus, verified, sort }),
    [page, debounced, status, verificationStatus, verified, sort],
  );

  useEffect(() => onAssistantDataChanged("admin-users", () => void reload()), [reload]);

  const close = () => {
    setTarget(null);
    setReason("");
  };

  const approve = async (row: EmployerRow) => {
    try {
      await portalEmployersApi.approve(row.id);
      toast("Employer approved and verified.");
      await reload();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Action failed", "error");
    }
  };

  const reject = async () => {
    if (!rejecting) return;
    if (rejectReason.trim().length < 5) {
      toast("A reason is required (at least 5 characters). The employer will see it.", "error");
      return;
    }
    setSaving(true);
    try {
      await portalEmployersApi.reject(rejecting.id, rejectReason.trim());
      toast("Employer rejected.");
      setRejecting(null);
      setRejectReason("");
      await reload();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Action failed", "error");
    } finally {
      setSaving(false);
    }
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
      render: (row) => {
        const vs = row.verificationStatus;
        if (vs === "more_info_requested") return <Badge tone="warning">Info requested</Badge>;
        return <Badge tone={row.verified ? "success" : "neutral"}>{row.verified ? "Verified" : "Unverified"}</Badge>;
      },
    },
    { key: "status", header: "Status", render: (row) => <Badge tone={statusTone(row.status)}>{titleCase(row.status)}</Badge> },
    { key: "registered", header: "Registered", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.registeredAt)}</span> },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (row) =>
        canManage && (row.status === "pending" || row.status === "rejected") ? (
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="success"
              icon={<FiCheck size={13} />}
              onClick={(event) => {
                event.stopPropagation();
                void approve(row);
              }}
            >
              Approve
            </Button>
            {row.status === "pending" && (
              <Button
                size="sm"
                variant="danger"
                icon={<FiX size={13} />}
                onClick={(event) => {
                  event.stopPropagation();
                  setRejecting(row);
                  setRejectReason("");
                }}
              >
                Reject
              </Button>
            )}
          </div>
        ) : canManage ? (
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
              <option value="pending">Pending approval</option>
              <option value="active">Active</option>
              <option value="rejected">Rejected</option>
              <option value="suspended">Suspended</option>
            </Select>
          </Field>
          <Field label="Verification">
            <Select
              value={verificationStatus || (verified === "true" ? "approved" : verified === "false" ? "" : "")}
              onChange={(event) => {
                const v = event.target.value;
                setVerificationStatus(v);
                setVerified(v === "approved" ? "true" : "");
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
          <Field label="Sort">
            <Select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="rating">Highest rated</option>
              <option value="name">Company A–Z</option>
            </Select>
          </Field>
        </div>

        <DataTable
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
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title="Reject employer"
        description={`Reject ${rejecting?.companyName || "this employer"}. They cannot post jobs and will see your reason.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejecting(null)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="danger" loading={saving} onClick={reject}>
              Reject employer
            </Button>
          </>
        }
      >
        <Field label="Reason (required)" hint="Shown to the employer and recorded in the audit log.">
          <Textarea value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder="e.g. Company details could not be verified" />
        </Field>
      </Modal>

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
    </div>
  );
}