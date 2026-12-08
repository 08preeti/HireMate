"use client";

import { useState } from "react";
import { FiActivity, FiClock, FiCpu, FiRefreshCw, FiShield, FiZap } from "react-icons/fi";
import {
  BarList,
  Badge,
  Button,
  Card,
  DataTable,
  ErrorState,
  LoadingBlock,
  PageHeader,
  SectionCard,
  StatCard,
  TrendChart,
  formatDateTime,
  formatNumber,
  statusTone,
  titleCase,
  type Column,
} from "@/components/admin/portal/PortalUI";
import { useAsyncData } from "@/hooks/usePortalData";
import { portalJarvisApi } from "@/services/adminPortalApi";

const RANGES = [7, 30, 90];

interface FailureRow {
  intent: string;
  language: string;
  userType: string;
  inputMode: string;
  errorCode?: string;
  occurredAt: string;
  responseTimeMs: number;
}

export default function AdminJarvis() {
  const [days, setDays] = useState(30);
  const { data, loading, error, reload } = useAsyncData(() => portalJarvisApi.overview(days).then((response) => response.data), [days]);

  const failureColumns: Column<FailureRow>[] = [
    { key: "intent", header: "Intent", render: (row) => <span className="text-xs font-medium text-slate-800">{titleCase(row.intent)}</span> },
    {
      key: "channel",
      header: "Channel",
      render: (row) => (
        <span className="text-xs text-slate-600">
          {titleCase(row.inputMode)} · {row.language}
        </span>
      ),
    },
    { key: "user", header: "User", render: (row) => <span className="text-xs text-slate-600">{titleCase(row.userType)}</span> },
    { key: "error", header: "Error", render: (row) => <span className="font-mono text-xs text-danger-600">{row.errorCode || "unknown"}</span> },
    { key: "time", header: "Response", align: "right", render: (row) => <span className="text-xs text-slate-600">{formatNumber(row.responseTimeMs)} ms</span> },
    { key: "when", header: "When", render: (row) => <span className="text-xs text-slate-500">{formatDateTime(row.occurredAt)}</span> },
  ];

  return (
    <div>
      <PageHeader
        title="JARVIS"
        description="Privacy-safe operational telemetry for the HireMate assistant. Transcripts, prompts and audio are never stored or exposed."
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
            <Button size="sm" variant="secondary" icon={<FiRefreshCw size={13} />} onClick={reload} loading={loading}>
              Refresh
            </Button>
          </>
        }
      />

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
          <Card className="border-brand-100 bg-brand-50 p-4">
            <div className="flex items-start gap-2.5">
              <FiShield className="mt-0.5 shrink-0 text-brand-600" size={16} />
              <div>
                <p className="text-sm font-medium text-brand-800">Aggregate-only monitoring</p>
                <p className="mt-0.5 text-xs text-brand-700/80">{data.privacy.note}</p>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Interactions" value={formatNumber(data.summary.totalInteractions)} hint={`Last ${days} days`} icon={FiCpu} />
            <StatCard label="Success rate" value={`${data.summary.successRate}%`} hint={`${formatNumber(data.summary.failedRequests)} failed`} tone="success" icon={FiZap} />
            <StatCard label="Avg response" value={`${formatNumber(data.summary.avgResponseMs)} ms`} hint={`${formatNumber(data.summary.minResponseMs)}–${formatNumber(data.summary.maxResponseMs)} ms`} tone="info" icon={FiClock} />
            <StatCard
              label="Historical conversations"
              value={formatNumber(data.historical?.conversations ?? 0)}
              hint={`${formatNumber(data.historical?.assistantMessages ?? 0)} assistant messages`}
              tone="warning"
              icon={FiActivity}
            />
          </div>

          <SectionCard title="Daily interactions" description={`Recorded JARVIS events, last ${days} days`}>
            <TrendChart points={data.daily.map((point) => ({ date: point.date, value: point.interactions }))} tone="#7C3AED" label="Interactions" />
          </SectionCard>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <SectionCard title="Languages">
              <BarList items={data.languages} />
            </SectionCard>
            <SectionCard title="User types">
              <BarList items={data.userTypes} />
            </SectionCard>
            <SectionCard title="Input modes">
              <BarList items={data.inputModes} />
            </SectionCard>
          </div>

          <SectionCard title="Top intents" description="Interaction volume with success rate" bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-5 py-3 font-semibold">Intent</th>
                    <th className="px-5 py-3 text-right font-semibold">Interactions</th>
                    <th className="px-5 py-3 text-right font-semibold">Success rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.intents.length ? (
                    data.intents.map((intent) => (
                      <tr key={intent.name}>
                        <td className="px-5 py-3 text-sm text-slate-800">{titleCase(intent.name)}</td>
                        <td className="px-5 py-3 text-right text-xs text-slate-600">{formatNumber(intent.value)}</td>
                        <td className="px-5 py-3 text-right">
                          <Badge tone={intent.successRate >= 95 ? "success" : intent.successRate >= 80 ? "warning" : "danger"}>
                            {intent.successRate}%
                          </Badge>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={3} className="px-5 py-8 text-center text-sm text-slate-500">
                        No intents recorded in this range.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard title="Recent failures" description="Operational metadata only — no conversation content" bodyClassName="p-0">
            <DataTable
              columns={failureColumns}
              rows={data.recentFailures}
              getKey={(row) => `${row.occurredAt}-${row.intent}`}
              empty={<p className="px-5 py-8 text-center text-sm text-slate-500">No failures recorded in this range.</p>}
            />
          </SectionCard>

          <p className="text-center text-[11px] text-slate-400">{data.telemetryCoverage?.note}</p>
        </div>
      ) : null}
    </div>
  );
}
