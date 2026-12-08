"use client";

import { useState } from "react";
import { FiSearch } from "react-icons/fi";
import {
  Badge,
  Card,
  DataTable,
  DetailGrid,
  DetailItem,
  ErrorState,
  Field,
  Input,
  LoadingBlock,
  Modal,
  PageHeader,
  Pagination,
  Select,
  formatDateTime,
  titleCase,
  type Column,
} from "@/components/admin/portal/PortalUI";
import { useAsyncData, useDebouncedValue } from "@/hooks/usePortalData";
import { portalAuditApi } from "@/services/adminPortalApi";
import type { PortalAuditLog, PortalAuditType } from "@/types/adminPortal";

const PAGE_SIZE = 25;

// "view" events (someone opened a record or dashboard) are frequent; the filter lets reviewers hide them.
const TYPE_LABELS: Record<PortalAuditType, string> = {
  action: "Changes",
  view: "Views",
  export: "Exports",
};
const TYPE_TONES: Record<PortalAuditType, "brand" | "neutral" | "warning"> = {
  action: "brand",
  view: "neutral",
  export: "warning",
};

const hasEntries = (value?: Record<string, unknown>) =>
  Boolean(value && Object.keys(value).length > 0);

export default function AdminAuditLogs() {
  const [search, setSearch] = useState("");
  const [module, setModule] = useState("");
  const [action, setAction] = useState("");
  const [type, setType] = useState("");
  const [adminId, setAdminId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<PortalAuditLog | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const debounced = useDebouncedValue(search);

  const { data: options } = useAsyncData(
    () => portalAuditApi.options().then((response) => response.data),
    [],
  );
  const { data, loading, error, reload } = useAsyncData(
    () =>
      portalAuditApi.list({
        page,
        limit: PAGE_SIZE,
        search: debounced,
        module,
        action,
        type,
        adminId,
        from,
        to,
      }),
    [page, debounced, module, action, type, adminId, from, to],
  );

  const openDetail = async (log: PortalAuditLog) => {
    setDetail(log);
    setDetailLoading(true);
    try {
      const response = await portalAuditApi.get(log.id);
      setDetail(response.data);
    } catch {
      /* keep the row data if the detail request fails */
    } finally {
      setDetailLoading(false);
    }
  };

  const columns: Column<PortalAuditLog>[] = [
    {
      key: "action",
      header: "Action",
      render: (row) => (
        <button
          type="button"
          className="text-left"
          onClick={() => void openDetail(row)}
        >
          <span className="block font-medium text-slate-900 hover:text-brand-700">
            {titleCase(row.action)}
          </span>
          <span className="block text-[11px] text-slate-500">
            {titleCase(row.module)}
            {row.type && row.type !== "action"
              ? ` · ${TYPE_LABELS[row.type]}`
              : ""}
          </span>
        </button>
      ),
    },
    {
      key: "actor",
      header: "Actor",
      render: (row) => (
        <div className="max-w-[200px]">
          <div className="truncate text-xs font-medium text-slate-800">
            {row.actorName || "System"}
          </div>
          <div className="truncate text-[11px] text-slate-400">
            {row.actorEmail || "—"}
          </div>
        </div>
      ),
    },
    {
      key: "target",
      header: "Target",
      render: (row) => (
        <div className="max-w-[200px]">
          <div className="truncate text-xs text-slate-700">
            {row.targetLabel || titleCase(row.targetType) || "—"}
          </div>
          {row.targetId && (
            <div className="truncate font-mono text-[10px] text-slate-400">
              {row.targetId}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "ip",
      header: "IP",
      render: (row) => (
        <span className="font-mono text-[11px] text-slate-500">
          {row.ip || "—"}
        </span>
      ),
    },
    {
      key: "when",
      header: "When",
      render: (row) => (
        <span className="text-xs text-slate-500">
          {formatDateTime(row.occurredAt)}
        </span>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Audit logs"
        description="Immutable record of administrator changes, data views and exports across workers, employers, jobs, applications, reports, announcements, settings and admin management. Use Event type to hide routine views."
      />

      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          <Field label="Search" className="min-w-[200px] flex-1">
            <div className="relative">
              <FiSearch
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                size={15}
              />
              <Input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Actor, action, target or IP"
                className="pl-9"
              />
            </div>
          </Field>
          <Field label="Event type">
            <Select
              value={type}
              onChange={(event) => {
                setType(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All events</option>
              {(
                (options?.types ?? [
                  "action",
                  "view",
                  "export",
                ]) as PortalAuditType[]
              ).map((item) => (
                <option key={item} value={item}>
                  {TYPE_LABELS[item] ?? titleCase(item)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Module">
            <Select
              value={module}
              onChange={(event) => {
                setModule(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All modules</option>
              {(options?.modules ?? []).map((item) => (
                <option key={item} value={item}>
                  {titleCase(item)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Action">
            <Select
              value={action}
              onChange={(event) => {
                setAction(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All actions</option>
              {(options?.actions ?? []).map((item) => (
                <option key={item} value={item}>
                  {titleCase(item)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Admin">
            <Select
              value={adminId}
              onChange={(event) => {
                setAdminId(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All admins</option>
              {(options?.admins ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name || item.email}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="From">
            <Input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>
          <Field label="To">
            <Input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </Field>
        </div>

        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          getKey={(row) => row.id}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={(row) => void openDetail(row)}
          empty={
            <p className="px-5 py-12 text-center text-sm text-slate-500">
              No audit records match these filters.
            </p>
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
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title="Audit record"
        size="lg"
      >
        {!detail ? null : detailLoading ? (
          <LoadingBlock rows={5} />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={TYPE_TONES[detail.type ?? "action"]}>
                {titleCase(detail.action)}
              </Badge>
              <Badge tone="neutral">{titleCase(detail.module)}</Badge>
              <Badge tone="info">{TYPE_LABELS[detail.type ?? "action"]}</Badge>
            </div>
            <DetailGrid>
              <DetailItem label="Actor">
                {detail.actorName || "System"}
              </DetailItem>
              <DetailItem label="Email">{detail.actorEmail || "—"}</DetailItem>
              <DetailItem label="Target type">
                {titleCase(detail.targetType) || "—"}
              </DetailItem>
              <DetailItem label="Target">
                {detail.targetLabel || detail.targetId || "—"}
              </DetailItem>
              <DetailItem label="Occurred">
                {formatDateTime(detail.occurredAt)}
              </DetailItem>
              <DetailItem label="IP address">{detail.ip || "—"}</DetailItem>
            </DetailGrid>
            {detail.userAgent && (
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  User agent
                </div>
                <p className="mt-1 break-all text-xs text-slate-600">
                  {detail.userAgent}
                </p>
              </div>
            )}
            {(hasEntries(detail.before) || hasEntries(detail.after)) && (
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Changes
                </div>
                <div className="mt-1 grid gap-3 sm:grid-cols-2">
                  {(["before", "after"] as const).map((side) => (
                    <div key={side}>
                      <div className="mb-1 text-[11px] font-medium capitalize text-slate-500">
                        {side}
                      </div>
                      <pre className="max-h-56 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">
                        {JSON.stringify(detail[side] ?? {}, null, 2)}
                      </pre>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {detail.details && Object.keys(detail.details).length > 0 ? (
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  Details
                </div>
                <pre className="mt-1 max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">
                  {JSON.stringify(detail.details, null, 2)}
                </pre>
              </div>
            ) : (
              <ErrorState message="No structured details stored for this action." />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
