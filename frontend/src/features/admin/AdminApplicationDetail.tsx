"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FiArrowLeft, FiStar } from "react-icons/fi";
import {
  Badge,
  Card,
  DetailGrid,
  DetailItem,
  ErrorState,
  LoadingBlock,
  SectionCard,
  formatDate,
  formatDateTime,
  formatMoney,
  statusTone,
  titleCase,
} from "@/components/admin/portal/PortalUI";
import { useAsyncData } from "@/hooks/usePortalData";
import { portalApplicationsApi } from "@/services/adminPortalApi";

function Stars({ value }: { value: number | null }) {
  if (!value) return <span className="text-slate-400">Not rated</span>;
  return (
    <span className="inline-flex items-center gap-1 text-slate-800">
      <FiStar className="fill-warning-400 text-warning-500" size={14} /> {value} / 5
    </span>
  );
}

export default function AdminApplicationDetail() {
  const params = useParams<{ id: string }>();
  const { data: application, loading, error, reload } = useAsyncData(
    () => portalApplicationsApi.get(params.id).then((response) => response.data),
    [params.id],
  );

  const back = (
    <Link href="/admin/applications" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800">
      <FiArrowLeft size={14} /> Back to applications
    </Link>
  );

  if (loading) {
    return (
      <div className="space-y-4">
        {back}
        <Card>
          <LoadingBlock rows={8} />
        </Card>
      </div>
    );
  }
  if (error || !application) {
    return (
      <div className="space-y-4">
        {back}
        <Card>
          <ErrorState message={error || "Application not found"} onRetry={reload} />
        </Card>
      </div>
    );
  }

  const timeline = application.timeline ?? [];

  return (
    <div className="space-y-5">
      {back}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{application.worker?.fullName || "Unnamed worker"}</h1>
            <Badge tone={statusTone(application.status)}>{titleCase(application.status)}</Badge>
            <Badge tone={statusTone(application.workStatus)}>{titleCase(application.workStatus)}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Applied for <span className="font-medium text-slate-700">{application.job?.title || "a job that is no longer available"}</span>
            {application.employer?.companyName ? ` at ${application.employer.companyName}` : ""}
          </p>
        </div>
        <div className="text-right text-xs text-slate-500">
          <div className="font-mono">{application.id}</div>
          <div>Original status: {application.originalStatus}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Applied</div>
          <div className="mt-1 text-sm font-semibold text-slate-900">{formatDateTime(application.appliedAt)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Work started</div>
          <div className="mt-1 text-sm font-semibold text-slate-900">{formatDateTime(application.workStartedAt)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Work completed</div>
          <div className="mt-1 text-sm font-semibold text-slate-900">{formatDateTime(application.workCompletedAt)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wide text-slate-500">Work cancelled</div>
          <div className="mt-1 text-sm font-semibold text-slate-900">{formatDateTime(application.workCancelledAt)}</div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Timeline" className="lg:col-span-2">
          {timeline.length ? (
            <ol className="space-y-4">
              {timeline.map((entry, index) => (
                <li key={`${entry.label}-${index}`} className="relative flex gap-3">
                  {index < timeline.length - 1 && <span className="absolute left-[5px] top-4 h-full w-px bg-slate-200" aria-hidden />}
                  <span className="relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full bg-brand-500" aria-hidden />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900">{titleCase(entry.label)}</div>
                    <div className="text-[11px] text-slate-500">
                      {formatDateTime(entry.at)} · by {titleCase(entry.actor)}
                    </div>
                    {entry.detail && <p className="mt-1 text-sm text-slate-600">{entry.detail}</p>}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-slate-500">No timeline entries recorded.</p>
          )}
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Worker">
            <DetailGrid>
              <DetailItem label="Name">
                {application.worker?.id ? (
                  <Link href={`/admin/workers/${application.worker.id}`} className="font-medium text-brand-600 hover:text-brand-700">
                    {application.worker.fullName || "Unnamed worker"}
                  </Link>
                ) : (
                  application.worker?.fullName || "—"
                )}
              </DetailItem>
              <DetailItem label="City">{application.worker?.city || "—"}</DetailItem>
              <DetailItem label="Phone">{application.worker?.phone || "—"}</DetailItem>
              <DetailItem label="Email">{application.worker?.email || "—"}</DetailItem>
              <DetailItem label="Experience">{application.worker?.experienceYears ? `${application.worker.experienceYears} yrs` : "—"}</DetailItem>
              <DetailItem label="Worker rating">{application.worker?.rating ? `${application.worker.rating.toFixed(1)} (${application.worker.reviewCount ?? 0})` : "No reviews"}</DetailItem>
            </DetailGrid>
          </SectionCard>

          <SectionCard title="Employer">
            <DetailGrid>
              <DetailItem label="Company">
                {application.employer?.id ? (
                  <Link href={`/admin/employers/${application.employer.id}`} className="font-medium text-brand-600 hover:text-brand-700">
                    {application.employer.companyName || "Unnamed employer"}
                  </Link>
                ) : (
                  application.employer?.companyName || "—"
                )}
              </DetailItem>
              <DetailItem label="Contact">{application.employer?.contactName || "—"}</DetailItem>
              <DetailItem label="Email">{application.employer?.email || "—"}</DetailItem>
              <DetailItem label="Phone">{application.employer?.phone || "—"}</DetailItem>
            </DetailGrid>
          </SectionCard>
        </div>
      </div>

      <SectionCard title="Job">
        <DetailGrid>
          <DetailItem label="Title">
            {application.job?.id ? (
              <Link href={`/admin/jobs/${application.job.id}`} className="font-medium text-brand-600 hover:text-brand-700">
                {application.job.title || "Job"}
              </Link>
            ) : (
              application.job?.title || "—"
            )}
          </DetailItem>
          <DetailItem label="Category">{application.job?.category || "—"}</DetailItem>
          <DetailItem label="Location">{application.job?.location || "—"}</DetailItem>
          <DetailItem label="Pay">{formatMoney(application.job?.salaryMin, application.job?.salaryPeriod)}</DetailItem>
          <DetailItem label="Job type">{titleCase(application.job?.jobType)}</DetailItem>
          <DetailItem label="Lifecycle">{titleCase(application.job?.lifecycleStatus)}</DetailItem>
          <DetailItem label="Moderation">{titleCase(application.job?.moderationStatus)}</DetailItem>
          <DetailItem label="Posted">{formatDate(application.job?.postedAt)}</DetailItem>
        </DetailGrid>
      </SectionCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard title="Cover note">
          <p className="whitespace-pre-line text-sm text-slate-700">{application.coverNote || "No cover note submitted."}</p>
          {application.workNotes && (
            <>
              <div className="mt-4 text-[11px] font-medium uppercase tracking-wide text-slate-400">Work notes</div>
              <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{application.workNotes}</p>
            </>
          )}
        </SectionCard>

        <SectionCard title="Ratings and reviews">
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-100 bg-slate-25 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Employer’s review of the worker</div>
              <div className="mt-2">
                <Stars value={application.workerRating} />
              </div>
              <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{application.workerReview || "No written review."}</p>
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-25 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Worker’s review of the employer</div>
              <div className="mt-2">
                <Stars value={application.employerRating} />
              </div>
              <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{application.employerReview || "No written review."}</p>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
