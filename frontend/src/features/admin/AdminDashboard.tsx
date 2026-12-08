"use client";

import Link from "next/link";
import { useState } from "react";
import {
  FiActivity,
  FiAlertTriangle,
  FiBarChart2,
  FiBriefcase,
  FiCheckCircle,
  FiClipboard,
  FiFileText,
  FiRefreshCw,
  FiShield,
  FiUsers,
} from "react-icons/fi";
import { Badge, BarList, Button, Card, EmptyState, ErrorState, PageHeader, SectionCard, StatCard, TrendChart, formatDateTime, formatNumber, formatRelative, statusTone, titleCase } from "@/components/admin/portal/PortalUI";
import { useAsyncData } from "@/hooks/usePortalData";
import { portalDashboardApi } from "@/services/adminPortalApi";

const RANGES = [7, 30, 90];

export default function AdminDashboard() {
  const [days, setDays] = useState(30);
  const { data, loading, error, reload } = useAsyncData(
    () => portalDashboardApi.overview(days).then((response) => response.data),
    [days],
  );
  const stats = data?.stats;

  return (
    <div>
      <PageHeader
        title="Overview"
        description="Live operational snapshot of workers, employers, jobs, applications and work across HireMate."
        actions={
          <>
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm">
              {RANGES.map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => setDays(range)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium ${
                    days === range ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {range}d
                </button>
              ))}
            </div>
            <Button variant="secondary" size="sm" icon={<FiRefreshCw size={13} />} onClick={reload} loading={loading}>
              Refresh
            </Button>
          </>
        }
      />

      {error ? (
        <Card>
          <ErrorState message={error} onRetry={reload} />
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Workers" value={formatNumber(stats?.totalWorkers)} hint={`${stats?.suspendedWorkers ?? 0} suspended`} icon={FiUsers} loading={loading} />
            <StatCard label="Employers" value={formatNumber(stats?.totalEmployers)} hint={`${stats?.suspendedEmployers ?? 0} suspended`} icon={FiBriefcase} tone="info" loading={loading} />
            <StatCard label="Jobs" value={formatNumber(stats?.totalJobs)} hint={`${stats?.activeJobs ?? 0} active · ${stats?.pendingJobs ?? 0} pending review`} icon={FiClipboard} tone="warning" loading={loading} />
            <StatCard label="Applications" value={formatNumber(stats?.totalApplications)} hint={`${stats?.pendingApplications ?? 0} awaiting response`} icon={FiFileText} tone="success" loading={loading} />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Active work" value={formatNumber(stats?.activeWork)} hint="Confirmed, on the way or arrived" icon={FiActivity} tone="brand" loading={loading} />
            <StatCard label="Completed work" value={formatNumber(stats?.completedWork)} hint="Completed engagements" icon={FiCheckCircle} tone="success" loading={loading} />
            <StatCard label="Suspended accounts" value={formatNumber(stats?.suspendedAccounts)} hint="Workers + employers" icon={FiShield} tone="danger" loading={loading} />
            <StatCard label="New this period" value={formatNumber(data?.trends.applications.reduce((sum, point) => sum + point.value, 0))} hint={`Applications in the last ${days} days`} icon={FiBarChart2} tone="info" loading={loading} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <SectionCard className="xl:col-span-2" title="Application volume" description={`Daily applications, last ${days} days`}>
              {loading ? <div className="h-40 animate-pulse rounded bg-slate-100" /> : <TrendChart points={data?.trends.applications ?? []} label="Applications" tone="#2563EB" />}
            </SectionCard>
            <SectionCard title="Work breakdown" description="Derived from real application statuses">
              {loading ? (
                <div className="space-y-3">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-6 animate-pulse rounded bg-slate-100" />
                  ))}
                </div>
              ) : (
                <BarList items={(data?.workBreakdown ?? []).filter((item) => item.value > 0)} />
              )}
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <SectionCard title="Job categories" description="Distribution across posted jobs">
              {loading ? <div className="h-32 animate-pulse rounded bg-slate-100" /> : <BarList items={data?.categories ?? []} />}
            </SectionCard>
            <SectionCard title="Top worker locations" description="Where workers are registered">
              {loading ? <div className="h-32 animate-pulse rounded bg-slate-100" /> : <BarList items={data?.topLocations ?? []} />}
            </SectionCard>
            <SectionCard
              title="Recent activity"
              description="Latest audited admin and system actions"
              actions={
                <Link href="/admin/audit-logs" className="text-xs font-medium text-brand-600 hover:text-brand-700">
                  View all
                </Link>
              }
            >
              {loading ? (
                <div className="space-y-3">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-8 animate-pulse rounded bg-slate-100" />
                  ))}
                </div>
              ) : data?.recent.activities.length ? (
                <ul className="space-y-3">
                  {data.recent.activities.slice(0, 6).map((item) => (
                    <li key={item.id} className="flex items-start gap-2.5">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-800">{titleCase(item.action)}</p>
                        <p className="text-[11px] text-slate-500">
                          {item.actorName} · {formatRelative(item.occurredAt)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No activity yet" description="Audited actions will appear here as admins use the portal." icon={FiAlertTriangle} />
              )}
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SectionCard
              title="Newest workers"
              actions={
                <Link href="/admin/workers" className="text-xs font-medium text-brand-600 hover:text-brand-700">
                  All workers
                </Link>
              }
              bodyClassName="p-0"
            >
              {loading ? (
                <div className="space-y-2 p-4">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-8 animate-pulse rounded bg-slate-100" />
                  ))}
                </div>
              ) : data?.recent.workers.length ? (
                <ul className="divide-y divide-slate-100">
                  {data.recent.workers.map((worker) => (
                    <li key={worker.id}>
                      <Link href={`/admin/workers/${worker.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-25">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{worker.fullName || "Unnamed worker"}</p>
                          <p className="truncate text-xs text-slate-500">
                            {[worker.city, worker.phone].filter(Boolean).join(" · ") || "No contact details"}
                          </p>
                        </div>
                        <Badge tone={statusTone(worker.status)}>{titleCase(worker.status)}</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No workers yet" />
              )}
            </SectionCard>

            <SectionCard
              title="Newest applications"
              actions={
                <Link href="/admin/applications" className="text-xs font-medium text-brand-600 hover:text-brand-700">
                  All applications
                </Link>
              }
              bodyClassName="p-0"
            >
              {loading ? (
                <div className="space-y-2 p-4">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-8 animate-pulse rounded bg-slate-100" />
                  ))}
                </div>
              ) : data?.recent.applications.length ? (
                <ul className="divide-y divide-slate-100">
                  {data.recent.applications.map((application) => (
                    <li key={application.id}>
                      <Link href={`/admin/applications/${application.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-25">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{application.worker?.fullName || "Worker"}</p>
                          <p className="truncate text-xs text-slate-500">
                            {application.job?.title || "Job"} · {application.employer?.companyName || "Employer"}
                          </p>
                        </div>
                        <Badge tone={statusTone(application.status)}>{titleCase(application.status)}</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No applications yet" />
              )}
            </SectionCard>
          </div>

          {data?.generatedAt && (
            <p className="text-center text-[11px] text-slate-400">
              Snapshot generated {formatDateTime(data.generatedAt)} · all values come from the live HireMate database.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
