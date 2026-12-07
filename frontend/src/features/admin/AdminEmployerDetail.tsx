"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FiArrowLeft, FiGlobe, FiMail, FiMapPin, FiPhone, FiShieldOff, FiUserCheck } from "react-icons/fi";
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
  formatNumber,
  statusTone,
  titleCase,
  type Column,
} from "@/components/admin/portal/PortalUI";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { useAsyncData } from "@/hooks/usePortalData";
import { portalEmployersApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { PortalApplicationSummary, PortalJobSummary } from "@/types/adminPortal";

export default function AdminEmployerDetail() {
  const params = useParams<{ id: string }>();
  const { admin } = useAdminAuth();
  const canManage = admin?.permissions.includes("users.manage");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: employer, loading, error, reload } = useAsyncData(
    () => portalEmployersApi.get(params.id).then((response) => response.data),
    [params.id],
  );

  if (loading) {
    return (
      <Card>
        <LoadingBlock rows={8} />
      </Card>
    );
  }
  if (error || !employer) {
    return (
      <Card>
        <ErrorState message={error || "Employer not found"} onRetry={reload} />
      </Card>
    );
  }

  const suspended = employer.status === "suspended";

  const toggle = async () => {
    if (!suspended && reason.trim().length < 5) {
      toast("Provide a clear suspension reason (at least 5 characters).", "error");
      return;
    }
    setSaving(true);
    try {
      if (suspended) {
        await portalEmployersApi.reactivate(employer.id);
        toast("Employer reactivated.");
      } else {
        await portalEmployersApi.suspend(employer.id, reason.trim());
        toast("Employer suspended.");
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

  const jobColumns: Column<PortalJobSummary>[] = [
    {
      key: "title",
      header: "Job",
      render: (row) => (
        <Link href={`/admin/jobs/${row.id}`} className="font-medium text-slate-900 hover:text-brand-700">
          {row.title}
        </Link>
      ),
    },
    { key: "category", header: "Category", render: (row) => <span className="text-xs text-slate-600">{row.category || "—"}</span> },
    { key: "lifecycle", header: "Lifecycle", render: (row) => <Badge tone={statusTone(row.lifecycleStatus)}>{titleCase(row.lifecycleStatus)}</Badge> },
    { key: "moderation", header: "Moderation", render: (row) => <Badge tone={statusTone(row.moderationStatus)}>{titleCase(row.moderationStatus)}</Badge> },
    { key: "applications", header: "Applications", align: "right", render: (row) => <span className="text-xs text-slate-700">{formatNumber(row.applicationCount)}</span> },
    { key: "posted", header: "Posted", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.postedAt)}</span> },
  ];

  const applicationColumns: Column<PortalApplicationSummary>[] = [
    {
      key: "worker",
      header: "Worker",
      render: (row) => (
        <Link href={`/admin/applications/${row.id}`} className="font-medium text-slate-900 hover:text-brand-700">
          {row.worker?.fullName || "Worker"}
        </Link>
      ),
    },
    { key: "job", header: "Job", render: (row) => <span className="text-xs text-slate-600">{row.job?.title || "—"}</span> },
    { key: "status", header: "Status", render: (row) => <Badge tone={statusTone(row.status)}>{titleCase(row.status)}</Badge> },
    { key: "applied", header: "Applied", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.appliedAt)}</span> },
  ];

  const jobStats = employer.jobStats || {};
  const totalApplications = employer.applications?.length ?? 0;

  return (
    <div className="space-y-5">
      <Link href="/admin/employers" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800">
        <FiArrowLeft size={14} /> Back to employers
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{employer.companyName || "Unnamed employer"}</h1>
            <Badge tone={statusTone(employer.status)}>{titleCase(employer.status)}</Badge>
            <Badge tone={employer.verified ? "success" : "neutral"}>{employer.verified ? "Verified" : "Unverified"}</Badge>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500">
            {employer.contactName && <span>{employer.contactName}</span>}
            {employer.email && (
              <span className="inline-flex items-center gap-1.5">
                <FiMail size={13} /> {employer.email}
              </span>
            )}
            {employer.phone && (
              <span className="inline-flex items-center gap-1.5">
                <FiPhone size={13} /> {employer.phone}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <FiMapPin size={13} /> {[employer.city, employer.state].filter(Boolean).join(", ") || "Location not set"}
            </span>
            {employer.website && (
              <a href={employer.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-brand-600 hover:text-brand-700">
                <FiGlobe size={13} /> Website
              </a>
            )}
          </div>
        </div>
        {canManage && (
          <Button
            variant={suspended ? "success" : "danger"}
            icon={suspended ? <FiUserCheck size={15} /> : <FiShieldOff size={15} />}
            onClick={() => setOpen(true)}
          >
            {suspended ? "Reactivate employer" : "Suspend employer"}
          </Button>
        )}
      </div>

      {suspended && (
        <Card className="border-danger-100 bg-danger-50 p-4">
          <p className="text-sm font-medium text-danger-700">This employer is suspended</p>
          <p className="mt-1 text-xs text-danger-700/80">
            {employer.suspensionReason || "No reason recorded"} · {formatDate(employer.suspendedAt)}
          </p>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Jobs</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">{formatNumber(employer.jobs?.length ?? 0)}</div>
          <div className="text-[11px] text-slate-400">{jobStats.approved ?? 0} approved</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Applications</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">{formatNumber(totalApplications)}</div>
          <div className="text-[11px] text-slate-400">Latest 50 shown</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Completed work</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">{formatNumber(employer.completedWork ?? 0)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Rating</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">
            {employer.rating ? employer.rating.toFixed(1) : "—"}
            <span className="ml-1 text-xs font-normal text-slate-400">({formatNumber(employer.reviewCount)})</span>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Company profile" className="lg:col-span-1">
          <DetailGrid>
            <DetailItem label="Industry">{employer.industry || "—"}</DetailItem>
            <DetailItem label="Company size">{employer.companySize || "—"}</DetailItem>
            <DetailItem label="Registered">{formatDate(employer.registeredAt)}</DetailItem>
            <DetailItem label="Website">{employer.website || "—"}</DetailItem>
            <DetailItem label="About">{employer.about || "No description provided"}</DetailItem>
          </DetailGrid>
        </SectionCard>
        <SectionCard title="Recent jobs" className="lg:col-span-2" bodyClassName="p-0">
          <DataTable
            columns={jobColumns}
            rows={employer.jobs ?? []}
            getKey={(row) => row.id}
            empty={<p className="px-5 py-8 text-center text-sm text-slate-500">This employer has not posted any jobs.</p>}
          />
        </SectionCard>
      </div>

      <SectionCard title="Recent applications" bodyClassName="p-0">
        <DataTable
          columns={applicationColumns}
          rows={employer.applications ?? []}
          getKey={(row) => row.id}
          empty={<p className="px-5 py-8 text-center text-sm text-slate-500">No applications yet.</p>}
        />
      </SectionCard>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={suspended ? "Reactivate employer" : "Suspend employer"}
        description={suspended ? "Restore this employer's access to HireMate." : "Jobs and applications are preserved; the employer cannot post or manage jobs while suspended."}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button variant={suspended ? "success" : "danger"} loading={saving} onClick={toggle}>
              {suspended ? "Reactivate" : "Suspend employer"}
            </Button>
          </>
        }
      >
        {suspended ? (
          <p className="text-sm text-slate-600">
            Reason on file: <span className="font-medium text-slate-800">{employer.suspensionReason || "No reason recorded"}</span>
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
