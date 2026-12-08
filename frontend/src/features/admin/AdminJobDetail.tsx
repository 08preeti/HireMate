"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { FiAlertTriangle, FiArrowLeft, FiCheckCircle, FiMail, FiMapPin, FiShield, FiSlash } from "react-icons/fi";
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
  Select,
  Textarea,
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  statusTone,
  titleCase,
  type Column,
} from "@/components/admin/portal/PortalUI";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { useAsyncData } from "@/hooks/usePortalData";
import { portalJobsApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { PortalApplicationSummary } from "@/types/adminPortal";

type ModerationAction = "approve" | "reject" | "suspend" | "restore";

export default function AdminJobDetail() {
  const params = useParams<{ id: string }>();
  const { admin } = useAdminAuth();
  const canManage = admin?.permissions.includes("jobs.manage");
  const canViewApplications = admin?.permissions.includes("applications.view");
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<ModerationAction>("approve");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: job, loading, error, reload } = useAsyncData(
    () => portalJobsApi.get(params.id).then((response) => response.data),
    [params.id],
  );

  if (loading) {
    return (
      <Card>
        <LoadingBlock rows={8} />
      </Card>
    );
  }
  if (error || !job) {
    return (
      <Card>
        <ErrorState message={error || "Job not found"} onRetry={reload} />
      </Card>
    );
  }

  const openModeration = (next?: ModerationAction) => {
    setAction(next ?? (job.moderationStatus === "approved" ? "suspend" : "approve"));
    setReason("");
    setOpen(true);
  };

  const submit = async () => {
    if ((action === "reject" || action === "suspend") && reason.trim().length < 5) {
      toast("A reason of at least 5 characters is required.", "error");
      return;
    }
    setSaving(true);
    try {
      await portalJobsApi.moderate(job.id, { action, reason: reason.trim() });
      toast("Job moderation updated.");
      setOpen(false);
      await reload();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Moderation failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<PortalApplicationSummary>[] = [
    {
      key: "worker",
      header: "Worker",
      render: (row) => (
        <Link href={`/admin/applications/${row.id}`} className="font-medium text-slate-900 hover:text-brand-700">
          {row.worker?.fullName || "Worker"}
        </Link>
      ),
    },
    { key: "status", header: "Status", render: (row) => <Badge tone={statusTone(row.status)}>{titleCase(row.status)}</Badge> },
    { key: "work", header: "Work", render: (row) => <Badge tone={statusTone(row.workStatus)}>{titleCase(row.workStatus)}</Badge> },
    { key: "applied", header: "Applied", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.appliedAt)}</span> },
    {
      key: "rating",
      header: "Worked rating",
      align: "right",
      render: (row) => <span className="text-xs text-slate-600">{row.workerRating ? `${row.workerRating}/5` : "—"}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      <Link href="/admin/jobs" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800">
        <FiArrowLeft size={14} /> Back to jobs
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{job.title || "Untitled job"}</h1>
            <Badge tone={statusTone(job.lifecycleStatus)}>{titleCase(job.lifecycleStatus)}</Badge>
            <Badge tone={statusTone(job.moderationStatus)}>{titleCase(job.moderationStatus)}</Badge>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500">
            {job.employer?.id ? (
              <Link href={`/admin/employers/${job.employer.id}`} className="font-medium text-brand-600 hover:text-brand-700">
                {job.employer.companyName || "Employer"}
              </Link>
            ) : (
              <span>{job.employer?.companyName || "Unknown employer"}</span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <FiMapPin size={13} /> {job.location || "Location not set"}
            </span>
            <span>{job.category || "Uncategorised"}</span>
          </div>
        </div>
        {canManage && (
          <Button variant="secondary" icon={<FiShield size={15} />} onClick={() => openModeration()}>
            Moderate job
          </Button>
        )}
      </div>

      {job.moderationStatus !== "approved" && (
        <Card className="border-warning-100 bg-warning-50 p-4">
          <p className="text-sm font-medium text-warning-700">Moderation: {titleCase(job.moderationStatus)}</p>
          <p className="mt-1 text-xs text-warning-700/80">
            {job.moderationReason || "No reason recorded"}
            {job.moderatedAt ? ` · ${formatDateTime(job.moderatedAt)}` : ""}
            {job.moderatedBy?.name ? ` · by ${job.moderatedBy.name}` : ""}
          </p>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Applications</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">{formatNumber(job.applicationCount)}</div>
          <div className="text-[11px] text-slate-400">Latest 50 shown</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Pay</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">{formatMoney(job.salaryMin, job.salaryPeriod)}</div>
          <div className="text-[11px] text-slate-400">{titleCase(job.jobType)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Vacancies</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">{formatNumber(job.vacancies)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Posted</div>
          <div className="mt-1 text-xl font-semibold text-slate-900">{formatDate(job.postedAt)}</div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Description" className="lg:col-span-2">
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{job.description || "No description provided."}</p>
          <div className="mt-5">
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Required skills</div>
            {job.skills?.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {job.skills.map((skill) => (
                  <Badge key={skill} tone="neutral">
                    {skill}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-sm text-slate-500">No skills listed.</p>
            )}
          </div>
        </SectionCard>

        <SectionCard title="Job details">
          <DetailGrid>
            <DetailItem label="Employer">{job.employer?.companyName || "—"}</DetailItem>
            <DetailItem label="Category">{job.category || "—"}</DetailItem>
            <DetailItem label="Location">{job.location || "—"}</DetailItem>
            <DetailItem label="Job type">{titleCase(job.jobType)}</DetailItem>
            <DetailItem label="Pay">{formatMoney(job.salaryMin, job.salaryPeriod)}</DetailItem>
            <DetailItem label="Vacancies">{formatNumber(job.vacancies)}</DetailItem>
            <DetailItem label="Posted">{formatDateTime(job.postedAt)}</DetailItem>
            <DetailItem label="Moderated">{job.moderatedAt ? formatDateTime(job.moderatedAt) : "Not moderated"}</DetailItem>
          </DetailGrid>
        </SectionCard>
      </div>

      <SectionCard
        title="Applications"
        description="Live applications submitted for this job"
        actions={
          canViewApplications ? (
            <Link
              href={`/admin/applications?search=${encodeURIComponent(job.title)}`}
              className="text-xs font-medium text-brand-600 hover:text-brand-700"
            >
              Open in applications
            </Link>
          ) : null
        }
        bodyClassName="p-0"
      >
        <DataTable
          columns={columns}
          rows={job.applications ?? []}
          getKey={(row) => row.id}
          empty={<p className="px-5 py-8 text-center text-sm text-slate-500">No applications for this job yet.</p>}
        />
      </SectionCard>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Moderate job"
        description={`${job.title} · ${job.employer?.companyName || "Unknown employer"}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>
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
            Current moderation: <strong className="text-slate-800">{titleCase(job.moderationStatus)}</strong> · Lifecycle:{" "}
            <strong className="text-slate-800">{titleCase(job.lifecycleStatus)}</strong>. Moderation never changes lifecycle.
          </div>
          <Field label="Action">
            <Select value={action} onChange={(event) => setAction(event.target.value as ModerationAction)}>
              {job.moderationStatus === "approved" ? (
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
          <Field
            label="Reason"
            hint={action === "approve" || action === "restore" ? "Optional note for the audit log." : "Required (at least 5 characters)."}
          >
            <Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain the moderation decision…" />
          </Field>
          {(action === "reject" || action === "suspend") && (
            <div className="flex items-start gap-2 rounded-lg bg-danger-50 p-3 text-xs text-danger-700">
              <FiAlertTriangle className="mt-0.5 shrink-0" size={14} />
              This hides the job from public listings. The employer keeps the record and can be restored later.
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
