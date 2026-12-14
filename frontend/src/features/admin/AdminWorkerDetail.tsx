"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FiArrowLeft, FiMail, FiMapPin, FiPhone, FiShieldOff, FiUserCheck } from "react-icons/fi";
import {
  Badge,
  Button,
  Card,
  DataTable,
  DetailGrid,
  DetailItem,
  ErrorState,
  Field,
  LoadingBlock,
  Modal,
  SectionCard,
  Textarea,
  formatDate,
  formatDateTime,
  formatNumber,
  statusTone,
  titleCase,
  type Column,
} from "@/components/admin/portal/PortalUI";
import AccountReportsCard from "@/components/admin/portal/AccountReportsCard";
import VerificationReviewCard from "@/components/admin/portal/VerificationReviewCard";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { useAsyncData } from "@/hooks/usePortalData";
import { onAssistantDataChanged } from "@/lib/assistantEvents";
import { portalWorkersApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { PortalApplicationSummary, PortalWorkRecord } from "@/types/adminPortal";

export default function AdminWorkerDetail() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { admin } = useAdminAuth();
  const canManage = admin?.permissions.includes("users.manage");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: worker, loading, error, reload } = useAsyncData(
    () => portalWorkersApi.get(params.id).then((response) => response.data),
    [params.id],
  );

  useEffect(() => onAssistantDataChanged("admin-users", () => void reload()), [reload]);

  if (loading) {
    return (
      <Card>
        <LoadingBlock rows={8} />
      </Card>
    );
  }
  if (error || !worker) {
    return (
      <Card>
        <ErrorState message={error || "Worker not found"} onRetry={reload} />
      </Card>
    );
  }

  const suspended = worker.status === "suspended";
  const stats = worker.applicationStats || {};

  const toggle = async () => {
    if (!suspended && reason.trim().length < 5) {
      toast("Provide a clear suspension reason (at least 5 characters).", "error");
      return;
    }
    setSaving(true);
    try {
      if (suspended) {
        await portalWorkersApi.reactivate(worker.id);
        toast("Worker reactivated.");
      } else {
        await portalWorkersApi.suspend(worker.id, reason.trim());
        toast("Worker suspended.");
      }
      setOpen(false);
      setReason("");
      await reload();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Action failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const applicationColumns: Column<PortalApplicationSummary>[] = [
    {
      key: "job",
      header: "Job",
      render: (row) => (
        <Link href={`/admin/applications/${row.id}`} className="font-medium text-slate-900 hover:text-brand-700">
          {row.job?.title || "Job"}
        </Link>
      ),
    },
    { key: "employer", header: "Employer", render: (row) => <span className="text-xs text-slate-600">{row.employer?.companyName || "—"}</span> },
    { key: "status", header: "Status", render: (row) => <Badge tone={statusTone(row.status)}>{titleCase(row.status)}</Badge> },
    { key: "applied", header: "Applied", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.appliedAt)}</span> },
    {
      key: "rating",
      header: "Rating",
      align: "right",
      render: (row) => <span className="text-xs text-slate-600">{row.workerRating ? `${row.workerRating}/5` : "—"}</span>,
    },
  ];

  const workColumns: Column<PortalWorkRecord>[] = [
    {
      key: "job",
      header: "Job",
      render: (row) => <span className="font-medium text-slate-800">{row.job?.title || "Job"}</span>,
    },
    { key: "employer", header: "Employer", render: (row) => <span className="text-xs text-slate-600">{row.employer?.companyName || "—"}</span> },
    { key: "status", header: "Work status", render: (row) => <Badge tone={statusTone(row.workStatus)}>{titleCase(row.workStatus)}</Badge> },
    { key: "started", header: "Started", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.workStartedAt)}</span> },
    { key: "completed", header: "Completed", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.workCompletedAt)}</span> },
  ];

  return (
    <div className="space-y-5">
      <Link href="/admin/workers" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800">
        <FiArrowLeft size={14} /> Back to workers
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{worker.fullName || "Unnamed worker"}</h1>
            <Badge tone={statusTone(worker.status)}>{titleCase(worker.status)}</Badge>
            <Badge
              tone={
                worker.verification?.status === "approved"
                  ? "success"
                  : worker.verification?.status === "rejected"
                    ? "danger"
                    : worker.verification?.status === "more_info_requested"
                      ? "warning"
                      : "info"
              }
            >
              {worker.verification?.status === "approved"
                ? "Verified"
                : worker.verification?.status === "more_info_requested"
                  ? "Info requested"
                  : worker.verification?.status === "rejected"
                    ? "Rejected"
                    : "Pending verification"}
            </Badge>
            {worker.availability === "available" ? <Badge tone="success">Available</Badge> : <Badge tone="neutral">Unavailable</Badge>}
            {worker.strikes && worker.strikes.activeCount > 0 && (
              <Badge tone={worker.strikes.reviewFlag ? "danger" : "warning"}>
                {worker.strikes.activeCount} strike{worker.strikes.activeCount === 1 ? "" : "s"} (90d)
                {worker.strikes.reviewFlag ? " · review needed" : ""}
              </Badge>
            )}
            {worker.reportingActivity?.serialReporterFlag && (
              <Badge tone="warning">
                Serial reporter ({worker.reportingActivity.dismissed90d}/{worker.reportingActivity.total90d} dismissed in 90d)
              </Badge>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500">
            {worker.phone && (
              <span className="inline-flex items-center gap-1.5">
                <FiPhone size={13} /> {worker.phone}
              </span>
            )}
            {worker.email && (
              <span className="inline-flex items-center gap-1.5">
                <FiMail size={13} /> {worker.email}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <FiMapPin size={13} /> {[worker.city, worker.state].filter(Boolean).join(", ") || "Location not set"}
            </span>
          </div>
        </div>
        {canManage && (
          <Button
            variant={suspended ? "success" : "danger"}
            icon={suspended ? <FiUserCheck size={15} /> : <FiShieldOff size={15} />}
            onClick={() => setOpen(true)}
          >
            {suspended ? "Reactivate worker" : "Suspend worker"}
          </Button>
        )}
      </div>

      {suspended && (
        <Card className="border-danger-100 bg-danger-50 p-4">
          <p className="text-sm font-medium text-danger-700">This account is suspended</p>
          <p className="mt-1 text-xs text-danger-700/80">
            {worker.suspensionReason || "No reason recorded"} · {formatDateTime(worker.suspendedAt)}
            {worker.suspendedUntil ? ` · until ${formatDateTime(worker.suspendedUntil)}` : " · permanent"}
          </p>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Applications</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">{formatNumber(worker.applications?.length ?? 0)}</div>
          <div className="text-[11px] text-slate-400">Showing latest 50</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Completed work</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">{formatNumber(stats.completed || worker.completedJobs)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Active work</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">
            {formatNumber((stats.confirmed || 0) + (stats.on_the_way || 0) + (stats.arrived || 0))}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Rating</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">
            {worker.rating ? worker.rating.toFixed(1) : "—"}
            <span className="ml-1 text-xs font-normal text-slate-400">({formatNumber(worker.reviewCount)})</span>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Profile" className="lg:col-span-1">
          <DetailGrid>
            <DetailItem label="Experience">{worker.experienceYears ? `${worker.experienceYears} years` : "Not specified"}</DetailItem>
            <DetailItem label="Registered">{formatDate(worker.registeredAt)}</DetailItem>
            <DetailItem label="Residential address">{worker.address || "—"}</DetailItem>
            <DetailItem label="City / State / PIN">{[worker.city, worker.state, worker.pincode].filter(Boolean).join(", ") || "—"}</DetailItem>
            <DetailItem label="Government ID">
              {worker.governmentIdType ? `${worker.governmentIdType.replace(/_/g, " ").toUpperCase()} (${worker.governmentIdMasked || "On file"})` : "Not provided"}
            </DetailItem>
            <DetailItem label="Skills">
              {worker.skills.length ? (
                <div className="flex flex-wrap gap-1">
                  {worker.skills.map((skill) => (
                    <Badge key={skill} tone="neutral">
                      {skill}
                    </Badge>
                  ))}
                </div>
              ) : (
                "Not listed"
              )}
            </DetailItem>
            <DetailItem label="About">{worker.bio || "No bio provided"}</DetailItem>
          </DetailGrid>
        </SectionCard>

        <SectionCard title="Recent applications" className="lg:col-span-2" bodyClassName="p-0">
          <DataTable
            columns={applicationColumns}
            rows={worker.applications ?? []}
            getKey={(row) => row.id}
            empty={<p className="px-5 py-8 text-center text-sm text-slate-500">This worker has not applied to any job yet.</p>}
          />
        </SectionCard>
      </div>

      {worker.verification && (
        <VerificationReviewCard
          entity="worker"
          entityId={worker.id}
          displayName={worker.fullName || worker.phone || "Worker"}
          accountStatus={worker.status}
          canManage={Boolean(canManage)}
          verification={worker.verification}
          onChanged={async () => {
            await reload();
          }}
        />
      )}

      <AccountReportsCard reports={worker.reports} />

      <SectionCard title="Work history" description="Applications that reached the confirmed stage or later" bodyClassName="p-0">
        <DataTable
          columns={workColumns}
          rows={worker.workHistory ?? []}
          getKey={(row) => row.id}
          empty={<p className="px-5 py-8 text-center text-sm text-slate-500">No work records yet.</p>}
        />
      </SectionCard>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={suspended ? "Reactivate worker" : "Suspend worker"}
        description={suspended ? "Restore this worker's access to HireMate." : "The account and its history are preserved; the worker cannot apply for jobs while suspended."}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button variant={suspended ? "success" : "danger"} loading={saving} onClick={toggle}>
              {suspended ? "Reactivate" : "Suspend worker"}
            </Button>
          </>
        }
      >
        {suspended ? (
          <p className="text-sm text-slate-600">
            Reason on file: <span className="font-medium text-slate-800">{worker.suspensionReason || "No reason recorded"}</span>
          </p>
        ) : (
          <Field label="Suspension reason" hint="Recorded in the audit log.">
            <Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain why this account is being suspended…" />
          </Field>
        )}
      </Modal>
    </div>
  );
}