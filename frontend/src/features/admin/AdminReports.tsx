"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FiSearch } from "react-icons/fi";
import {
  Badge,
  Button,
  Card,
  DataTable,
  DetailGrid,
  DetailItem,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingBlock,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
  formatDate,
  formatDateTime,
  statusTone,
  titleCase,
  type Column,
} from "@/components/admin/portal/PortalUI";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { refreshAdminBadges } from "@/hooks/useAdminBadges";
import { useAsyncData, useDebouncedValue } from "@/hooks/usePortalData";
import { portalReportsApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import EvidenceThumbnails from "@/components/ui/EvidenceThumbnails";
import type {
  PortalReport,
  PortalReportAction,
  PortalReportPriority,
  PortalReportStatus,
  PortalReportSubject,
  PortalReportType,
} from "@/types/adminPortal";

const PAGE_SIZE = 20;

export default function AdminReports() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<PortalReportStatus | "">("");
  const [priority, setPriority] = useState<PortalReportPriority | "">("");
  const [type, setType] = useState<PortalReportType | "">("");
  const [overdue, setOverdue] = useState(false);
  const [flag, setFlag] = useState<"" | "any" | "serial_reporter" | "possible_retaliation">("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<PortalReport | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const debounced = useDebouncedValue(search);

  const { data, loading, error, reload } = useAsyncData(
    () => portalReportsApi.list({ page, limit: PAGE_SIZE, search: debounced, status, priority, type, flag, overdue: overdue ? "true" : "" }),
    [page, debounced, status, priority, type, flag, overdue],
  );

  // Keep the open report in the URL so Back from a profile (or a shared link) reopens it.
  const syncUrl = (id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("open", id);
    else url.searchParams.delete("open");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  };

  const closeDetail = () => {
    setDetail(null);
    syncUrl(null);
  };

  const openReport = async (id: string) => {
    setDetailLoading(true);
    try {
      const response = await portalReportsApi.get(id);
      setDetail(response.data);
      syncUrl(id);
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not load report", "error");
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async (id: string) => {
    const response = await portalReportsApi.get(id);
    setDetail(response.data);
    await reload();
    refreshAdminBadges();
  };

  const columns: Column<PortalReport>[] = [
    {
      key: "reference",
      header: "Report",
      render: (row) => (
        <button type="button" onClick={() => void openReport(row.id)} className="text-left">
          <span className="flex items-center gap-1.5 font-medium text-slate-900 hover:text-brand-700">
            {row.reference}
            {row.type === "appeal" && <Badge tone="warning">Appeal</Badge>}
          </span>
          <span className="block text-[11px] text-slate-500">{row.category}</span>
        </button>
      ),
    },
    {
      key: "subject",
      header: "Subject",
      render: (row) => (
        <div className="max-w-[220px]">
          <div className="truncate text-xs text-slate-700">{row.subjectLabel || titleCase(row.subjectType)}</div>
          <div className="text-[11px] text-slate-400">
            {titleCase(row.reporterType)} · {row.reporterName || row.reporterEmail || "Unknown"}
          </div>
        </div>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1">
          <Badge tone={statusTone(row.priority)}>{titleCase(row.priority)}</Badge>
          {row.isEscalated && <Badge tone="warning">Escalated</Badge>}
          {row.isOverdue && <Badge tone="danger">Overdue</Badge>}
          {(row.flags || []).map((f) => (
            <Badge key={f.type} tone={f.type === "possible_retaliation" ? "danger" : "warning"}>
              {f.type === "possible_retaliation" ? "Retaliation" : "Serial reporter"}
            </Badge>
          ))}
        </div>
      ),
    },
    { key: "status", header: "Status", render: (row) => <Badge tone={statusTone(row.status)}>{titleCase(row.status)}</Badge> },
    { key: "assigned", header: "Assigned", render: (row) => <span className="text-xs text-slate-600">{row.assignedToName || "Unassigned"}</span> },
    { key: "notes", header: "Notes", align: "right", render: (row) => <span className="text-xs text-slate-600">{row.noteCount}</span> },
    { key: "submitted", header: "Submitted", render: (row) => <span className="text-xs text-slate-500">{formatDate(row.submittedAt)}</span> },
  ];

  // Deep link: /admin/reports?open=<report id> opens that report straight away.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("open");
    if (wanted) void openReport(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <PageHeader
        title="Reports"
        description="Trust and safety reports, and appeals from suspended accounts, raised by workers and employers. Every action is audited and stored in the live database."
      />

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
                placeholder="Reference, reporter, subject or description"
                className="pl-9"
              />
            </div>
          </Field>
          <Field label="Status">
            <Select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as PortalReportStatus | "");
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="under_review">Under review</option>
              <option value="resolved">Resolved</option>
              <option value="rejected">Rejected</option>
            </Select>
          </Field>
          <Field label="Type">
            <Select
              value={type}
              onChange={(event) => {
                setType(event.target.value as PortalReportType | "");
                setPage(1);
              }}
            >
              <option value="">Reports &amp; appeals</option>
              <option value="report">Reports</option>
              <option value="appeal">Appeals</option>
            </Select>
          </Field>
          <Field label="Priority">
            <Select
              value={priority}
              onChange={(event) => {
                setPriority(event.target.value as PortalReportPriority | "");
                setPage(1);
              }}
            >
              <option value="">Any priority</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </Select>
          </Field>
          <Field label="Deadline">
            <Select
              value={overdue ? "overdue" : ""}
              onChange={(event) => {
                setOverdue(event.target.value === "overdue");
                setPage(1);
              }}
            >
              <option value="">Any</option>
              <option value="overdue">Overdue only</option>
            </Select>
          </Field>
          <Field label="Flags">
            <Select
              value={flag}
              onChange={(event) => {
                setFlag(event.target.value as "" | "any" | "serial_reporter" | "possible_retaliation");
                setPage(1);
              }}
            >
              <option value="">All reports</option>
              <option value="any">Any flag</option>
              <option value="serial_reporter">Serial reporter</option>
              <option value="possible_retaliation">Possible retaliation</option>
            </Select>
          </Field>
        </div>

        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          getKey={(row) => row.id}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={(row) => void openReport(row.id)}
          empty={<p className="px-5 py-12 text-center text-sm text-slate-500">No reports match these filters.</p>}
        />

        {data && data.pagination.total > 0 && (
          <Pagination page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} limit={data.pagination.limit} onPage={setPage} />
        )}
      </Card>

      <Modal open={Boolean(detail) || detailLoading} onClose={closeDetail} title="Report detail" size="xl">
        {detailLoading ? (
          <LoadingBlock rows={6} />
        ) : detail ? (
          <ReportDetail report={detail} onRefresh={() => refreshDetail(detail.id)} />
        ) : (
          <EmptyState title="No report selected" />
        )}
      </Modal>
    </div>
  );
}

const REPORT_CATEGORY_OPTIONS = [
  "payment",
  "safety",
  "harassment",
  "fraud",
  "asking_for_money",
  "fake_job",
  "wrong_info",
  "spam",
  "no_show",
  "misconduct",
  "job_content",
  "other",
];

function ReportDetail({ report, onRefresh }: { report: PortalReport; onRefresh: () => Promise<void> }) {
  const { admin } = useAdminAuth();
  const closed = report.status === "resolved" || report.status === "rejected";
  const isAppeal = report.type === "appeal";
  const isSuperAdmin = admin?.accountType === "super_admin";
  const appealKind = report.appeal?.kind || "account_suspension";
  const canApprove =
    appealKind === "warning"
      ? true
      : appealKind === "job_suspension"
        ? Boolean(admin?.permissions.includes("jobs.manage"))
        : Boolean(admin?.permissions.includes("users.manage"));
  const [appealMessage, setAppealMessage] = useState("");
  const [confirmDecision, setConfirmDecision] = useState<"approve" | "deny" | null>(null);
  const [action, setAction] = useState<PortalReportStatus>("under_review");
  const [note, setNote] = useState("");
  const [resolution, setResolution] = useState("");
  const [reporterMessage, setReporterMessage] = useState("");
  const [subjectMessage, setSubjectMessage] = useState("");
  const [noteOnly, setNoteOnly] = useState("");
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [escalateReason, setEscalateReason] = useState("");
  const [discloseOpen, setDiscloseOpen] = useState(false);
  const [discloseMessage, setDiscloseMessage] = useState("");
  const [askSideOpen, setAskSideOpen] = useState(false);
  const [askSideMessage, setAskSideMessage] = useState("");
  const [reopenReason, setReopenReason] = useState("");
  const [nextCategory, setNextCategory] = useState(report.category);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNextCategory(report.category);
  }, [report.category]);

  const isClosing = !isAppeal && (action === "resolved" || action === "rejected");
  const isDisclosed = report.isDisclosed !== false;

  const submitStatus = async () => {
    if (action === "resolved" && resolution.trim().length < 5) {
      toast("Add a resolution summary before resolving.", "error");
      return;
    }
    if (action === "rejected" && note.trim().length < 5) {
      toast("Add a short reason before rejecting.", "error");
      return;
    }
    if (isClosing && reporterMessage.trim().length < 5) {
      toast("Write a short outcome message for the reporter (at least 5 characters).", "error");
      return;
    }
    if (isClosing && isDisclosed && subjectMessage.trim().length < 5) {
      toast("Write a short outcome message for the reported person (at least 5 characters).", "error");
      return;
    }
    setSaving(true);
    try {
      await portalReportsApi.setStatus(report.id, {
        status: action as "under_review" | "resolved" | "rejected",
        note: note.trim(),
        resolution: resolution.trim(),
        ...(isClosing
          ? {
              reporterMessage: reporterMessage.trim(),
              ...(isDisclosed ? { subjectMessage: subjectMessage.trim() } : {}),
            }
          : {}),
      });
      toast("Report updated.");
      setNote("");
      setResolution("");
      setReporterMessage("");
      setSubjectMessage("");
      await onRefresh();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not update report", "error");
    } finally {
      setSaving(false);
    }
  };

  const escalate = async () => {
    setSaving(true);
    try {
      await portalReportsApi.escalate(report.id, escalateReason.trim());
      toast("Report escalated to senior admins.");
      setEscalateOpen(false);
      setEscalateReason("");
      await onRefresh();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not escalate report", "error");
    } finally {
      setSaving(false);
    }
  };

  const disclose = async () => {
    if (discloseMessage.trim().length < 5) {
      toast("Write a short message for the reported person (at least 5 characters).", "error");
      return;
    }
    setSaving(true);
    try {
      await portalReportsApi.disclose(report.id, discloseMessage.trim());
      toast("Report disclosed to the reported person.");
      setDiscloseOpen(false);
      setDiscloseMessage("");
      await onRefresh();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not disclose report", "error");
    } finally {
      setSaving(false);
    }
  };

  const askSide = async () => {
    if (askSideMessage.trim().length < 5) {
      toast("Write a short message for the reported person (at least 5 characters).", "error");
      return;
    }
    setSaving(true);
    try {
      await portalReportsApi.askSide(report.id, askSideMessage.trim());
      toast("Message sent to the reported person.");
      setAskSideOpen(false);
      setAskSideMessage("");
      await onRefresh();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not send message", "error");
    } finally {
      setSaving(false);
    }
  };

  const reopen = async () => {
    if (reopenReason.trim().length < 5) {
      toast("Provide a short reason (at least 5 characters) to reopen.", "error");
      return;
    }
    setSaving(true);
    try {
      await portalReportsApi.reopen(report.id, reopenReason.trim());
      toast("Report reopened.");
      setReopenReason("");
      await onRefresh();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not reopen report", "error");
    } finally {
      setSaving(false);
    }
  };

  const changeCategory = async () => {
    if (!nextCategory || nextCategory === report.category) return;
    setSaving(true);
    try {
      await portalReportsApi.changeCategory(report.id, nextCategory);
      toast("Category updated and priority/deadline recalculated.");
      await onRefresh();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not change category", "error");
    } finally {
      setSaving(false);
    }
  };

  const addNote = async () => {
    if (noteOnly.trim().length < 2) return;
    setSaving(true);
    try {
      await portalReportsApi.addNote(report.id, noteOnly.trim());
      toast("Internal note added.");
      setNoteOnly("");
      await onRefresh();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not add note", "error");
    } finally {
      setSaving(false);
    }
  };

  const decideAppeal = async (decision: "approve" | "deny") => {
    if (decision === "deny" && appealMessage.trim().length < 5) {
      toast("Write a short message for the user explaining the decision.", "error");
      return;
    }
    setSaving(true);
    try {
      await portalReportsApi.decideAppeal(report.id, { decision, message: appealMessage.trim() });
      toast(decision === "approve" ? "Appeal approved. The account is active again." : "Appeal denied. The user was notified.");
      setConfirmDecision(null);
      setAppealMessage("");
      await onRefresh();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not decide the appeal", "error");
    } finally {
      setSaving(false);
    }
  };

  const assignToMe = async () => {
    setSaving(true);
    try {
      await portalReportsApi.assign(report.id, { assignToSelf: true });
      toast("Assigned to you.");
      await onRefresh();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not assign report", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold text-slate-900">{report.reference}</h3>
            {isAppeal && <Badge tone="warning">Appeal</Badge>}
            <Badge tone={statusTone(report.status)}>{titleCase(report.status)}</Badge>
            <Badge tone={statusTone(report.priority)}>{titleCase(report.priority)}</Badge>
            {report.isEscalated && <Badge tone="warning">Escalated</Badge>}
            {report.isOverdue && <Badge tone="danger">Overdue</Badge>}
            {!isAppeal && !isDisclosed && <Badge tone="neutral">Undisclosed</Badge>}
            {(report.flags || []).map((f) => (
              <Badge key={f.type} tone={f.type === "possible_retaliation" ? "danger" : "warning"}>
                {f.type === "possible_retaliation" ? "Possible retaliation" : "Serial reporter"}
              </Badge>
            ))}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {titleCase(report.category)} · reported {formatDateTime(report.submittedAt)}
            {report.resolvedAt ? ` · closed ${formatDateTime(report.resolvedAt)}` : ""}
            {!report.resolvedAt && report.dueAt ? ` · review by ${formatDateTime(report.dueAt)}` : ""}
            {report.stage === "appeal_window" && report.appealDeadline ? ` · appeals open until ${formatDateTime(report.appealDeadline)}` : ""}
          </p>
          {report.escalatedAt && (
            <p className="mt-1 text-xs text-amber-700">
              Escalated by {report.escalatedByName || "Admin"} on {formatDateTime(report.escalatedAt)}
              {report.escalationReason ? `: ${report.escalationReason}` : ""}
            </p>
          )}
        </div>
        {!closed && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={assignToMe} loading={saving}>
              Assign to me
            </Button>
            {!isAppeal && (
              <Button size="sm" variant="secondary" onClick={() => setEscalateOpen((v) => !v)} disabled={saving}>
                Escalate
              </Button>
            )}
            {!isAppeal && !isDisclosed && (
              <Button size="sm" variant="secondary" onClick={() => setDiscloseOpen((v) => !v)} disabled={saving}>
                Disclose to reported person
              </Button>
            )}
            {!isAppeal && (
              <Button size="sm" variant="secondary" onClick={() => setAskSideOpen((v) => !v)} disabled={saving}>
                Ask for their side
              </Button>
            )}
          </div>
        )}
      </div>

      {askSideOpen && !closed && !isAppeal && (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-blue-800">
            Ask the reported person for their side
          </div>
          <Textarea
            value={askSideMessage}
            onChange={(event) => setAskSideMessage(event.target.value)}
            placeholder="Ask a clear question (this also discloses the report if hidden)…"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setAskSideOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void askSide()} loading={saving}>
              Send message
            </Button>
          </div>
        </div>
      )}

      {escalateOpen && !closed && !isAppeal && (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-amber-800">Escalate report</div>
          <Input
            value={escalateReason}
            onChange={(event) => setEscalateReason(event.target.value)}
            placeholder="Optional reason (e.g. needs account suspension)…"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setEscalateOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void escalate()} loading={saving}>
              Confirm escalation
            </Button>
          </div>
        </div>
      )}

      {discloseOpen && !closed && !isAppeal && !isDisclosed && (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-blue-800">
            Disclose safety/harassment report to reported person
          </div>
          <Textarea
            value={discloseMessage}
            onChange={(event) => setDiscloseMessage(event.target.value)}
            placeholder="Safe message to the reported person (never name the reporter)…"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setDiscloseOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void disclose()} loading={saving}>
              Send disclosure
            </Button>
          </div>
        </div>
      )}

      {!isAppeal && ((report.flags && report.flags.length > 0) || report.reporterStanding?.serialReporterFlag) && (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
          <div className="font-semibold uppercase tracking-wide text-amber-900">
            Admin-only context flags (for review weighting only — never shown to users)
          </div>
          {(report.flags || []).map((f) => (
            <div key={f.type}>
              <span className="font-semibold">
                {f.type === "possible_retaliation" ? "Possible retaliation:" : "Serial reporter:"}
              </span>{" "}
              {f.detail || f.type}
            </div>
          ))}
          {report.reporterStanding?.serialReporterFlag &&
            !(report.flags || []).some((f) => f.type === "serial_reporter") && (
              <div>
                <span className="font-semibold">Serial reporter:</span>{" "}
                {report.reporterStanding.dismissed90d} of {report.reporterStanding.total90d} reports dismissed in the last 90 days ({report.reporterStanding.dismissedPct}%).
              </div>
            )}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-slate-25 p-4">
        <p className="whitespace-pre-line text-sm text-slate-700">{report.description}</p>
        {report.withdrawnAt && (
          <p className="mt-2 text-xs font-medium text-slate-500">
            Withdrawn by reporter on {formatDateTime(report.withdrawnAt)}.
          </p>
        )}
        {report.reReviewRequestedAt && (
          <p className="mt-2 text-xs font-medium text-amber-700">
            Re-review requested on {formatDateTime(report.reReviewRequestedAt)}
            {report.reReviewReason ? `: ${report.reReviewReason}` : ""}
          </p>
        )}
        {report.attachments.length > 0 && (
          <EvidenceThumbnails attachments={report.attachments} mode="admin" />
        )}
      </div>

      <DetailGrid>
        <DetailItem label="Reporter">
          {report.reporterId ? (
            <Link
              href={`/admin/${report.reporterType === "employer" ? "employers" : "workers"}/${report.reporterId}`}
              className="font-medium text-brand-600 hover:underline"
            >
              {report.reporterName || "Unknown"}
            </Link>
          ) : (
            report.reporterName || "Unknown"
          )}{" "}
          ({titleCase(report.reporterType)})
          {report.reporterEmail ? <span className="block text-xs text-slate-500">{report.reporterEmail}</span> : null}
          {report.reporterPhone ? <span className="block text-xs text-slate-500">{report.reporterPhone}</span> : null}
        </DetailItem>
        <DetailItem label="Subject">
          {report.subjectId && report.subjectType !== "application" ? (
            <Link
              href={`/admin/${report.subjectType === "job" ? "jobs" : report.subjectType === "employer" ? "employers" : "workers"}/${report.subjectId}`}
              className="font-medium text-brand-600 hover:underline"
            >
              {report.subjectLabel || titleCase(report.subjectType)}
            </Link>
          ) : report.subjectId ? (
            <Link href={`/admin/applications/${report.subjectId}`} className="font-medium text-brand-600 hover:underline">
              {report.subjectLabel || "Application"}
            </Link>
          ) : (
            report.subjectLabel || titleCase(report.subjectType)
          )}
          <span className="block font-mono text-xs text-slate-400">{report.subjectId || "—"}</span>
        </DetailItem>
        <DetailItem label="Assigned to">{report.assignedToName || "Unassigned"}</DetailItem>
        <DetailItem label="Resolution">{report.resolution || "Not resolved"}</DetailItem>
      </DetailGrid>

      {!isAppeal && (report.subjectReply?.text || report.subjectJobFixedAt) && (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/60 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-blue-900">
            Reported party response
          </div>
          {report.subjectReply?.text && (
            <div>
              <p className="whitespace-pre-line text-sm text-slate-800">{report.subjectReply.text}</p>
              <p className="mt-1 text-[11px] text-slate-500">
                Replied {formatDateTime(report.subjectReply.createdAt)}
                {report.subjectReply.editCount > 0 && report.subjectReply.updatedAt
                  ? ` · edited ${formatDateTime(report.subjectReply.updatedAt)}`
                  : ""}
              </p>
            </div>
          )}
          {report.subjectJobFixedAt && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900">
              <span className="font-semibold">Marked job as fixed</span> ({formatDateTime(report.subjectJobFixedAt)}):{" "}
              {report.subjectJobFixedNote}
            </div>
          )}
        </div>
      )}

      {!isAppeal && report.subject && (
        <ReportedParty report={report} subject={report.subject} closed={closed} onRefresh={onRefresh} />
      )}

      <div>
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Internal notes</div>
        {report.notes.length ? (
          <ul className="space-y-3">
            {report.notes.map((entry, index) => (
              <li key={index} className="rounded-lg border border-slate-100 bg-white p-3">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="font-medium text-slate-700">{entry.authorName}</span>
                  <span>{formatDateTime(entry.createdAt)}</span>
                </div>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{entry.note}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No internal notes yet.</p>
        )}
      </div>

      {isAppeal && report.appeal && (
        <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-amber-800">
            {appealKind === "warning"
              ? `Warning appeal from ${report.appeal.accountType}`
              : appealKind === "job_suspension"
                ? `Job suspension appeal from ${report.appeal.accountType}`
                : `Account suspension appeal from ${report.appeal.accountType}`}
            {report.appeal.sourceReportRef ? ` · report ${report.appeal.sourceReportRef}` : ""}
            {report.appeal.suspendedAt ? ` · suspended ${formatDateTime(report.appeal.suspendedAt)}` : ""}
          </div>
          {report.appeal.decision ? (
            <p className="text-sm text-slate-800">
              <span className="font-semibold">{report.appeal.decision === "approved" ? "Approved" : "Denied"}</span>
              {report.appeal.decidedAt ? ` on ${formatDateTime(report.appeal.decidedAt)}` : ""}.
              {report.appeal.decisionNote ? ` Message sent to the user: “${report.appeal.decisionNote}”` : ""}
            </p>
          ) : (
            <>
              <Field
                label="Message to the user"
                hint="The user sees this text with the decision. Required when denying. Keep internal discussion in the notes."
              >
                <Textarea value={appealMessage} onChange={(event) => setAppealMessage(event.target.value)} placeholder="Explain the decision in plain words…" />
              </Field>
              {confirmDecision ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <span className="mr-auto text-sm text-slate-700">
                    {confirmDecision === "approve"
                      ? appealKind === "warning"
                        ? "Approve appeal and remove the warning strike?"
                        : appealKind === "job_suspension"
                          ? "Approve appeal and restore this job?"
                          : "Approve and reactivate this account now?"
                      : "Deny the appeal?"}
                  </span>
                  <Button variant="secondary" size="sm" disabled={saving} onClick={() => setConfirmDecision(null)}>
                    Back
                  </Button>
                  <Button
                    size="sm"
                    variant={confirmDecision === "approve" ? "success" : "danger"}
                    loading={saving}
                    onClick={() => void decideAppeal(confirmDecision)}
                  >
                    Yes, {confirmDecision}
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="danger" size="sm" onClick={() => setConfirmDecision("deny")}>
                    Deny appeal
                  </Button>
                  {canApprove ? (
                    <Button variant="success" size="sm" onClick={() => setConfirmDecision("approve")}>
                      {appealKind === "warning"
                        ? "Approve & remove strike"
                        : appealKind === "job_suspension"
                          ? "Approve & restore job"
                          : "Approve & reactivate"}
                    </Button>
                  ) : (
                    <span className="self-center text-xs text-slate-500">
                      {appealKind === "job_suspension"
                        ? "Approving needs the “Manage jobs” permission."
                        : "Approving needs the “Suspend & reactivate users” permission."}
                    </span>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {!closed && (
        <div className="space-y-4 rounded-lg border border-slate-200 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {isAppeal ? "Mark as under review" : "Update status"}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="New status">
              <Select value={action} onChange={(event) => setAction(event.target.value as PortalReportStatus)}>
                <option value="under_review">Under review</option>
                {!isAppeal && <option value="resolved">Resolved</option>}
                {!isAppeal && <option value="rejected">Rejected</option>}
              </Select>
            </Field>
            <Field label="Resolution summary" hint={action === "resolved" ? "Required when resolving." : "Optional."}>
              <Input value={resolution} onChange={(event) => setResolution(event.target.value)} placeholder="What was done?" />
            </Field>
          </div>
          <Field label="Note" hint={action === "rejected" ? "Required when rejecting." : "Added to the internal note history."}>
            <Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add context for the audit trail…" />
          </Field>
          {isClosing && (
            <div className="grid gap-3 rounded-md border border-slate-100 bg-slate-25 p-3 sm:grid-cols-2">
              <Field
                label="Outcome message to reporter"
                hint="Required. Shown to the reporter only; never include internal notes."
              >
                <Textarea
                  value={reporterMessage}
                  onChange={(event) => setReporterMessage(event.target.value)}
                  placeholder="Safe message explaining the outcome…"
                />
              </Field>
              {isDisclosed ? (
                <Field
                  label="Outcome message to reported person"
                  hint="Required because this report is disclosed to them."
                >
                  <Textarea
                    value={subjectMessage}
                    onChange={(event) => setSubjectMessage(event.target.value)}
                    placeholder="Safe message to the reported person…"
                  />
                </Field>
              ) : (
                <div className="flex items-center text-xs text-slate-500">
                  Undisclosed safety/harassment report: the reported person will not be notified on close.
                </div>
              )}
            </div>
          )}
          <div className="flex justify-end">
            <Button loading={saving} onClick={submitStatus}>
              Save status
            </Button>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Add note only</div>
            <div className="mt-2 flex gap-2">
              <Input value={noteOnly} onChange={(event) => setNoteOnly(event.target.value)} placeholder="Internal note…" />
              <Button variant="secondary" loading={saving} onClick={addNote} disabled={noteOnly.trim().length < 2}>
                Add note
              </Button>
            </div>
          </div>
        </div>
      )}

      {isSuperAdmin && !isAppeal && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-25 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">Super Admin controls</div>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Change category" className="min-w-[200px] flex-1">
              <Select value={nextCategory} onChange={(event) => setNextCategory(event.target.value)}>
                {REPORT_CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {titleCase(c)}
                  </option>
                ))}
              </Select>
            </Field>
            <Button
              size="sm"
              variant="secondary"
              loading={saving}
              disabled={nextCategory === report.category}
              onClick={() => void changeCategory()}
            >
              Update category
            </Button>
          </div>
          {closed && (
            <div className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3">
              <Field label="Reopen closed report" className="min-w-[220px] flex-1">
                <Input
                  value={reopenReason}
                  onChange={(event) => setReopenReason(event.target.value)}
                  placeholder="Reason for reopening (at least 5 characters)…"
                />
              </Field>
              <Button size="sm" variant="secondary" loading={saving} onClick={() => void reopen()}>
                Reopen report
              </Button>
            </div>
          )}
        </div>
      )}

      {closed && !report.notes.length && <ErrorState message="This report is closed." />}
    </div>
  );
}

const ACTION_COPY: Record<PortalReportAction, { title: string; button: string; confirm: string }> = {
  warn: { title: "Send a warning", button: "Send warning", confirm: "Send this warning to the reported user?" },
  suspend_account: { title: "Suspend the account", button: "Suspend account", confirm: "Suspend this account now? They are signed out and can appeal." },
  suspend_job: { title: "Suspend the job", button: "Suspend job", confirm: "Take this job off the platform now?" },
};

const SUGGESTED_RUNG_LABEL: Record<string, string> = {
  warn: "Warning (90-day strike)",
  suspend_job: "Suspend job",
  suspend_account_7d: "Temporary suspension (7 days)",
  suspend_account_30d: "Temporary suspension (30 days)",
};

function ReportedParty({
  report,
  subject,
  closed,
  onRefresh,
}: {
  report: PortalReport;
  subject: PortalReportSubject;
  closed: boolean;
  onRefresh: () => Promise<void>;
}) {
  const { admin } = useAdminAuth();
  const [open, setOpen] = useState<PortalReportAction | null>(null);
  const [duration, setDuration] = useState<"7d" | "30d" | "permanent">("7d");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const { account, job } = subject;
  const isJob = report.subjectType === "job";
  const canSuspendUsers = Boolean(admin?.permissions.includes("users.manage"));
  const canSuspendJobs = Boolean(admin?.permissions.includes("jobs.manage"));
  const accountSuspended = account?.status === "suspended";
  const jobSuspended = job?.moderationStatus === "suspended";

  const submit = async () => {
    if (!open) return;
    if (text.trim().length < 5) {
      toast(open === "warn" ? "Write the warning the user will read (at least 5 characters)." : "Add a clear reason (at least 5 characters).", "error");
      return;
    }
    setSaving(true);
    try {
      await portalReportsApi.act(report.id, {
        action: open,
        ...(open === "warn"
          ? { message: text.trim() }
          : {
              reason: text.trim(),
              confirmation: true,
              ...(open === "suspend_account" ? { duration } : {}),
            }),
      });
      toast(open === "warn" ? "Warning sent." : "Action completed.");
      setOpen(null);
      setText("");
      await onRefresh();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not complete the action", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-lg border border-rose-200 bg-rose-50/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-rose-800">
          Reported {isJob ? "job and its owner" : titleCase(report.subjectType)}
        </div>
        {subject.totalOtherReports > 0 && (
          <Badge tone="warning">
            {subject.totalOtherReports} other report{subject.totalOtherReports === 1 ? "" : "s"} against this {isJob ? "employer" : "account"}
          </Badge>
        )}
      </div>

      {account ? (
        <DetailGrid>
          <DetailItem label={isJob ? "Job owner" : "Name"}>
            {account.name || "—"} <span className="text-xs text-slate-500">({titleCase(account.type)})</span>
            {account.contactName ? <span className="block text-xs text-slate-500">Contact: {account.contactName}</span> : null}
          </DetailItem>
          <DetailItem label="Account status">
            <Badge tone={statusTone(account.status)}>{titleCase(account.status)}</Badge>
            {accountSuspended && account.suspendedUntil ? (
              <span className="mt-1 block text-xs text-slate-500">Until {formatDateTime(account.suspendedUntil)}</span>
            ) : null}
            {accountSuspended && account.suspensionReason ? (
              <span className="mt-1 block text-xs text-slate-500">{account.suspensionReason}</span>
            ) : null}
          </DetailItem>
          <DetailItem label="Strikes (90d)">
            <span className="font-semibold text-slate-800">{account.strikeCount ?? 0}</span>
            {account.strikeReviewFlag && (
              <span className="ml-2 inline-block">
                <Badge tone="danger">3+ strikes — review needed</Badge>
              </span>
            )}
          </DetailItem>
          <DetailItem label="Phone">{account.phone || "—"}</DetailItem>
          <DetailItem label="Email">{account.email || "—"}</DetailItem>
          <DetailItem label="Location">{account.location || "—"}</DetailItem>
          <DetailItem label="Member since">{formatDate(account.joinedAt)}</DetailItem>
        </DetailGrid>
      ) : (
        <p className="text-sm text-slate-600">The reported account no longer exists.</p>
      )}

      {job && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white p-3 text-sm">
          <span className="font-medium text-slate-800">Job: {job.title || report.subjectLabel}</span>
          <Badge tone={statusTone(job.moderationStatus)}>{titleCase(job.moderationStatus)}</Badge>
          <Badge tone="neutral">{titleCase(job.lifecycleStatus)}</Badge>
          <Link href={job.profilePath} className="ml-auto text-xs font-semibold text-brand-600 hover:underline">
            Open job →
          </Link>
        </div>
      )}

      {account && (
        <Link href={account.profilePath} className="inline-block text-xs font-semibold text-brand-600 hover:underline">
          Open full {account.type} profile →
        </Link>
      )}

      {subject.history.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Earlier reports against them</div>
          <ul className="space-y-1">
            {subject.history.map((h) => (
              <li key={h.reference} className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <Link href={`/admin/reports?open=${h.id}`} className="font-mono font-semibold text-brand-600 hover:underline">
                  {h.reference}
                </Link>
                <Badge tone={statusTone(h.status)}>{titleCase(h.status)}</Badge>
                <span>{h.subjectLabel || titleCase(h.subjectType)}</span>
                <span className="text-slate-400">{formatDate(h.submittedAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {report.timeline.some((t) => t.action.startsWith("action:")) && (
        <p className="text-xs text-slate-500">
          Actions already taken on this report:{" "}
          {report.timeline
            .filter((t) => t.action.startsWith("action:"))
            .map((t) => titleCase(t.action.replace("action:", "").replace(/_/g, " ")))
            .join(", ")}
          .
        </p>
      )}

      {!closed && (
        <div className="space-y-3 border-t border-rose-100 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Enforcement ladder (warn first · restrict next · remove last)
            </div>
            {account?.suggestedRung && (
              <Badge tone="neutral">
                Suggested next step: {SUGGESTED_RUNG_LABEL[account.suggestedRung] || "Warning"}
              </Badge>
            )}
          </div>
          {account?.pastActions && account.pastActions.length > 0 && (
            <div className="text-xs text-slate-600">
              Past actions:{" "}
              {account.pastActions
                .slice(0, 5)
                .map((a) => `${titleCase(a.kind.replace(/_/g, " "))} (${a.reportRef})`)
                .join(", ")}
            </div>
          )}
          {open ? (
            <div className="space-y-3 rounded-md border border-slate-200 bg-white p-3">
              <div className="text-sm font-semibold text-slate-800">
                {ACTION_COPY[open].title}
                {open === "suspend_account"
                  ? duration === "7d"
                    ? " (7 days)"
                    : duration === "30d"
                      ? " (30 days)"
                      : " (Permanent)"
                  : ""}
              </div>
              {open === "suspend_account" && (
                <Field label="Suspension duration">
                  <Select value={duration} onChange={(event) => setDuration(event.target.value as "7d" | "30d" | "permanent")}>
                    <option value="7d">7 days (temporary)</option>
                    <option value="30d">30 days (temporary)</option>
                    <option value="permanent">Permanent</option>
                  </Select>
                </Field>
              )}
              <Field
                label={open === "warn" ? "Message to the user" : "Reason"}
                hint={
                  open === "warn"
                    ? "The reported user sees this text in their notifications and My Reports. Adds 1 strike (90 days)."
                    : "Saved in the audit log. The user sees only that action was taken."
                }
              >
                <Textarea value={text} onChange={(event) => setText(event.target.value)} placeholder={open === "warn" ? "Explain what must change…" : "Why is this action needed?"} />
              </Field>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <span className="mr-auto text-xs text-slate-600">{ACTION_COPY[open].confirm}</span>
                <Button variant="secondary" size="sm" disabled={saving} onClick={() => { setOpen(null); setText(""); }}>
                  Cancel
                </Button>
                <Button size="sm" variant={open === "warn" ? "primary" : "danger"} loading={saving} onClick={() => void submit()}>
                  {ACTION_COPY[open].button}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => toast("Use “Update status” below to close with no action.", "info")}>
                No action
              </Button>
              <Button size="sm" variant="secondary" disabled={!account} onClick={() => setOpen("warn")}>
                Send warning (strike)
              </Button>
              {isJob && (
                <Button size="sm" variant="danger" disabled={!canSuspendJobs || jobSuspended || !job} onClick={() => setOpen("suspend_job")}>
                  {jobSuspended ? "Job suspended" : "Suspend job"}
                </Button>
              )}
              <Button
                size="sm"
                variant="danger"
                disabled={!canSuspendUsers || accountSuspended || !account}
                onClick={() => {
                  setDuration("7d");
                  setOpen("suspend_account");
                }}
              >
                {accountSuspended ? "Account suspended" : "Suspend 7d"}
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={!canSuspendUsers || accountSuspended || !account}
                onClick={() => {
                  setDuration("30d");
                  setOpen("suspend_account");
                }}
              >
                Suspend 30d
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={!canSuspendUsers || accountSuspended || !account}
                onClick={() => {
                  setDuration("permanent");
                  setOpen("suspend_account");
                }}
              >
                Permanent suspend
              </Button>
            </div>
          )}
          {(!canSuspendUsers || (isJob && !canSuspendJobs)) && (
            <p className="text-xs text-slate-500">
              Some actions are disabled because they need the “Suspend &amp; reactivate users” or “Manage jobs” permission.
            </p>
          )}
          <p className="text-xs text-slate-500">
            Actions do not close the report. When you are done, use “Update status” below to resolve or reject it; the reported user is told it was closed.
          </p>
        </div>
      )}
    </div>
  );
}
