"use client";

import { useState } from "react";
import { FiEdit2, FiPlus, FiSearch, FiSend, FiTrash2, FiArchive } from "react-icons/fi";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
  formatDateTime,
  statusTone,
  titleCase,
  type Column,
} from "@/components/admin/portal/PortalUI";
import { useAsyncData, useDebouncedValue } from "@/hooks/usePortalData";
import { portalAnnouncementsApi } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { PortalAnnouncement, PortalAudience } from "@/types/adminPortal";

const PAGE_SIZE = 20;

interface FormState {
  title: string;
  body: string;
  audience: PortalAudience;
  priority: "normal" | "important" | "urgent";
  status: "draft" | "scheduled";
  scheduledAt: string;
}

const EMPTY_FORM: FormState = {
  title: "",
  body: "",
  audience: "all",
  priority: "normal",
  status: "draft",
  scheduledAt: "",
};

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function AdminAnnouncements() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [audience, setAudience] = useState("");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PortalAnnouncement | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: "publish" | "archive" | "delete"; item: PortalAnnouncement } | null>(null);
  const debounced = useDebouncedValue(search);

  const { data, loading, error, reload } = useAsyncData(
    () => portalAnnouncementsApi.list({ page, limit: PAGE_SIZE, search: debounced, status, audience }),
    [page, debounced, status, audience],
  );

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (item: PortalAnnouncement) => {
    setEditing(item);
    setForm({
      title: item.title,
      body: item.body,
      audience: item.audience,
      priority: item.priority,
      status: item.status === "scheduled" ? "scheduled" : "draft",
      scheduledAt: toLocalInput(item.scheduledAt),
    });
    setFormOpen(true);
  };

  const submit = async () => {
    if (form.title.trim().length < 3) {
      toast("Give the announcement a clear title.", "error");
      return;
    }
    if (form.body.trim().length < 10) {
      toast("Write at least 10 characters of content.", "error");
      return;
    }
    if (form.status === "scheduled" && !form.scheduledAt) {
      toast("Choose a schedule date and time.", "error");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        body: form.body.trim(),
        audience: form.audience,
        priority: form.priority,
        status: form.status,
        scheduledAt: form.status === "scheduled" ? new Date(form.scheduledAt).toISOString() : null,
      };
      if (editing) {
        await portalAnnouncementsApi.update(editing.id, payload);
        toast("Announcement updated.");
      } else {
        await portalAnnouncementsApi.create(payload);
        toast("Announcement created.");
      }
      setFormOpen(false);
      await reload();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not save announcement", "error");
    } finally {
      setSaving(false);
    }
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setSaving(true);
    try {
      if (confirm.kind === "publish") {
        await portalAnnouncementsApi.publish(confirm.item.id);
        toast("Announcement published and in-app notifications delivered.");
      } else if (confirm.kind === "archive") {
        await portalAnnouncementsApi.archive(confirm.item.id);
        toast("Announcement archived.");
      } else {
        await portalAnnouncementsApi.remove(confirm.item.id);
        toast("Announcement deleted.");
      }
      setConfirm(null);
      await reload();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Action failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<PortalAnnouncement>[] = [
    {
      key: "title",
      header: "Announcement",
      render: (row) => (
        <div className="max-w-[300px]">
          <button type="button" onClick={() => openEdit(row)} className="text-left font-medium text-slate-900 hover:text-brand-700">
            {row.title}
          </button>
          <div className="line-clamp-1 text-[11px] text-slate-500">{row.body}</div>
        </div>
      ),
    },
    { key: "audience", header: "Audience", render: (row) => <Badge tone="neutral">{titleCase(row.audience)}</Badge> },
    { key: "priority", header: "Priority", render: (row) => <Badge tone={statusTone(row.priority)}>{titleCase(row.priority)}</Badge> },
    { key: "status", header: "Status", render: (row) => <Badge tone={statusTone(row.status)}>{titleCase(row.status)}</Badge> },
    {
      key: "when",
      header: "Scheduled / published",
      render: (row) => (
        <span className="text-xs text-slate-500">{row.publishedAt ? formatDateTime(row.publishedAt) : row.scheduledAt ? formatDateTime(row.scheduledAt) : "—"}</span>
      ),
    },
    {
      key: "delivery",
      header: "Delivery",
      render: (row) => (
        <div className="max-w-[200px]">
          <Badge tone={statusTone(row.delivery?.status === "sent" ? "active" : row.delivery?.status === "failed" ? "failed" : "pending")}>
            {titleCase(row.delivery?.status || "not_sent")}
          </Badge>
          {row.delivery?.message && <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">{row.delivery.message}</div>}
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (row) => (
        <div className="flex justify-end gap-1">
          {row.status !== "archived" && (
            <Button size="sm" variant="ghost" icon={<FiEdit2 size={13} />} onClick={(event) => { event.stopPropagation(); openEdit(row); }}>
              Edit
            </Button>
          )}
          {(row.status === "draft" || row.status === "scheduled") && (
            <Button
              size="sm"
              variant="ghost"
              icon={<FiSend size={13} />}
              onClick={(event) => {
                event.stopPropagation();
                setConfirm({ kind: "publish", item: row });
              }}
            >
              Publish
            </Button>
          )}
          {row.status !== "archived" && (
            <Button
              size="sm"
              variant="ghost"
              icon={<FiArchive size={13} />}
              onClick={(event) => {
                event.stopPropagation();
                setConfirm({ kind: "archive", item: row });
              }}
            >
              Archive
            </Button>
          )}
          {row.status !== "published" && row.status !== "scheduled" && (
            <Button
              size="sm"
              variant="ghost"
              className="text-danger-600 hover:bg-danger-50 hover:text-danger-700"
              icon={<FiTrash2 size={13} />}
              onClick={(event) => {
                event.stopPropagation();
                setConfirm({ kind: "delete", item: row });
              }}
            >
              Delete
            </Button>
          )}
        </div>
      ),
    },
  ];

  const isSensitive = form.status === "scheduled";

  return (
    <div>
      <PageHeader
        title="Announcements"
        description="Publish real in-app notifications to active workers and employers. Delivery counts come from created notification records."
        actions={
          <Button icon={<FiPlus size={15} />} onClick={openCreate}>
            New announcement
          </Button>
        }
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
                placeholder="Title or body text"
                className="pl-9"
              />
            </div>
          </Field>
          <Field label="Status">
            <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="">All statuses</option>
              <option value="draft">Draft</option>
              <option value="scheduled">Scheduled</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </Select>
          </Field>
          <Field label="Audience">
            <Select value={audience} onChange={(event) => { setAudience(event.target.value); setPage(1); }}>
              <option value="">All audiences</option>
              <option value="all">Everyone</option>
              <option value="workers">Workers</option>
              <option value="employers">Employers</option>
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
          empty={<p className="px-5 py-12 text-center text-sm text-slate-500">No announcements yet. Create the first one.</p>}
        />

        {data && data.pagination.total > 0 && (
          <Pagination page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} limit={data.pagination.limit} onPage={setPage} />
        )}
      </Card>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "Edit announcement" : "New announcement"}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button loading={saving} onClick={submit}>
              {editing ? "Save changes" : "Create announcement"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Title">
            <Input value={form.title} maxLength={160} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Short, clear headline" />
          </Field>
          <Field label="Body" hint="Delivered as an in-app notification. Keep it concise.">
            <Textarea value={form.body} maxLength={5000} className="min-h-[140px]" onChange={(event) => setForm({ ...form, body: event.target.value })} placeholder="Write the announcement…" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Audience">
              <Select value={form.audience} onChange={(event) => setForm({ ...form, audience: event.target.value as PortalAudience })}>
                <option value="all">Everyone</option>
                <option value="workers">Workers</option>
                <option value="employers">Employers</option>
              </Select>
            </Field>
            <Field label="Priority">
              <Select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value as FormState["priority"] })}>
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </Select>
            </Field>
            <Field label="Publish">
              <Select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as FormState["status"] })}>
                <option value="draft">Save as draft</option>
                <option value="scheduled">Schedule</option>
              </Select>
            </Field>
          </div>
          {isSensitive && (
            <Field label="Schedule date and time" hint="Processed automatically when the due time passes.">
              <Input type="datetime-local" value={form.scheduledAt} onChange={(event) => setForm({ ...form, scheduledAt: event.target.value })} />
            </Field>
          )}
          {editing && editing.status === "published" && (
            <div className="rounded-lg border border-warning-100 bg-warning-50 p-3 text-xs text-warning-700">
              This announcement is already published. Editing changes the stored notice but does not resend notifications.
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={runConfirm}
        loading={saving}
        title={
          confirm?.kind === "publish" ? "Publish announcement" : confirm?.kind === "archive" ? "Archive announcement" : "Delete announcement"
        }
        description={
          confirm?.kind === "publish"
            ? `Publish “${confirm.item.title}” and create in-app notifications for the target audience?`
            : confirm?.kind === "archive"
              ? `Archive “${confirm?.item.title}”? It stays in the database but is no longer active.`
              : `Delete “${confirm?.item.title}”? This cannot be undone.`
        }
        confirmLabel={confirm?.kind === "publish" ? "Publish" : confirm?.kind === "archive" ? "Archive" : "Delete"}
        tone={confirm?.kind === "delete" ? "danger" : "primary"}
      />
    </div>
  );
}
