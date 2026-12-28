"use client";

import { useMemo, useState } from "react";
import { FiDownload, FiRefreshCw } from "react-icons/fi";
import {
  BarList,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
  SectionCard,
  StatCard,
  TrendChart,
  formatNumber,
  titleCase,
} from "@/components/admin/portal/PortalUI";
import { useAsyncData } from "@/hooks/usePortalData";
import { portalAnalyticsApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";

function isoDaysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - (days - 1));
  return date.toISOString().slice(0, 10);
}

const today = () => new Date().toISOString().slice(0, 10);

const SERIES = [
  { key: "applications", label: "Applications", tone: "#2563EB" },
  { key: "workers", label: "Workers", tone: "#0F766E" },
  { key: "employers", label: "Employers", tone: "#7C3AED" },
  { key: "jobs", label: "Jobs", tone: "#EA580C" },
] as const;

export default function AdminAnalytics() {
  const [from, setFrom] = useState(isoDaysAgo(30));
  const [to, setTo] = useState(today());
  const [exporting, setExporting] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncData(
    () =>
      portalAnalyticsApi.get({ from, to }).then((response) => response.data),
    [from, to],
  );

  const presets = useMemo(
    () => [
      { label: "7 days", days: 7 },
      { label: "30 days", days: 30 },
      { label: "90 days", days: 90 },
    ],
    [],
  );

  const applyPreset = (days: number) => {
    setFrom(isoDaysAgo(days));
    setTo(today());
  };

  const download = async (
    type: "workers" | "employers" | "jobs" | "applications",
  ) => {
    setExporting(type);
    try {
      const blob = await portalAnalyticsApi.download(type, { from, to });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `hiremate-${type}-${today()}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast(`${titleCase(type)} CSV downloaded.`);
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : "Export failed",
        "error",
      );
    } finally {
      setExporting(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Analytics"
        description="Range-based analytics computed from live records. Revenue is intentionally not estimated because no verified financial source is connected."
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<FiRefreshCw size={13} />}
            onClick={reload}
            loading={loading}
          >
            Refresh
          </Button>
        }
      />

      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
            {presets.map((preset) => {
              const active = from === isoDaysAgo(preset.days) && to === today();
              return (
                <button
                  key={preset.days}
                  type="button"
                  onClick={() => applyPreset(preset.days)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium ${
                    active
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <Field label="From">
            <Input
              type="date"
              value={from}
              max={to}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>
          <Field label="To">
            <Input
              type="date"
              value={to}
              min={from}
              max={today()}
              onChange={(event) => setTo(event.target.value)}
            />
          </Field>
          <div className="ml-auto flex flex-wrap gap-2">
            {(["applications", "workers", "employers", "jobs"] as const).map(
              (type) => (
                <Button
                  key={type}
                  size="sm"
                  variant="secondary"
                  icon={<FiDownload size={13} />}
                  loading={exporting === type}
                  onClick={() => download(type)}
                >
                  {titleCase(type)}
                </Button>
              ),
            )}
          </div>
        </div>
      </Card>

      {error ? (
        <Card>
          <ErrorState message={error} onRetry={reload} />
        </Card>
      ) : loading && !data ? (
        <Card>
          <LoadingBlock rows={8} />
        </Card>
      ) : data ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Applications"
              value={formatNumber(data.conversion.totalApplications)}
              hint={`${data.range.days} day range`}
              icon={FiDownload}
            />
            <StatCard
              label="Hired rate"
              value={`${data.conversion.hiredRate}%`}
              hint={`${formatNumber(data.conversion.hired)} hired`}
              tone="success"
              icon={FiDownload}
            />
            <StatCard
              label="Work started"
              value={formatNumber(data.conversion.workStarted)}
              hint="Active + completed"
              tone="info"
              icon={FiDownload}
            />
            <StatCard
              label="Completion rate"
              value={`${data.conversion.completionRate}%`}
              hint={`${formatNumber(data.conversion.completed)} completed`}
              tone="warning"
              icon={FiDownload}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {SERIES.map((series) => (
              <SectionCard
                key={series.key}
                title={`${series.label} created`}
                description={`Daily new ${series.label.toLowerCase()}`}
              >
                <TrendChart
                  points={data.series[series.key]}
                  tone={series.tone}
                  label={series.label}
                />
              </SectionCard>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-4">
            <SectionCard title="Application funnel">
              <BarList items={data.applicationFunnel} />
            </SectionCard>
            <SectionCard title="Work status">
              <BarList items={data.workStatuses} />
            </SectionCard>
            <SectionCard title="Job categories">
              <BarList items={data.categories} />
            </SectionCard>
            <SectionCard title="Worker locations">
              <BarList items={data.locations} />
            </SectionCard>
          </div>

          <SectionCard
            title="Cumulative growth"
            description="Total accounts and jobs in the selected period"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {(["workers", "employers", "jobs"] as const).map((key) => (
                <div key={key}>
                  <div className="mb-1 text-xs font-medium text-slate-600">
                    {titleCase(key)}
                  </div>
                  <TrendChart
                    points={data.series.growth.map((point) => ({
                      date: point.date,
                      value: point[key],
                    }))}
                    tone={
                      key === "workers"
                        ? "#0F766E"
                        : key === "employers"
                          ? "#7C3AED"
                          : "#EA580C"
                    }
                    label={titleCase(key)}
                  />
                </div>
              ))}
            </div>
          </SectionCard>

          <Card className="border-warning-100 bg-warning-50 p-4">
            <p className="text-sm font-medium text-warning-700">
              Revenue reporting unavailable
            </p>
            <p className="mt-1 text-xs text-warning-700/80">
              {data.revenue.message}
            </p>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
