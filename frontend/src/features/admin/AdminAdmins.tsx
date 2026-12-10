"use client";

import { useEffect, useMemo, useState } from "react";
import {
  FiActivity,
  FiEdit2,
  FiKey,
  FiPlus,
  FiSearch,
  FiShield,
  FiSlash,
  FiUserCheck,
  FiUserX,
} from "react-icons/fi";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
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
import { portalAdminsApi, type AdminRolePreset } from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type { PortalAdmin, PortalAuditLog } from "@/types/adminPortal";

const PAGE_SIZE = 20;

const PERMISSION_LABELS: Record<string, string> = {
  "dashboard.view": "Dashboard",
  "admins.manage": "Manage staff admins",
  "users.view": "View workers & employers",
  "users.manage": "Suspend & reactivate users",
  "users.export": "Export workers & employers (CSV)",
  "jobs.view": "View jobs",
  "jobs.manage": "Moderate jobs",
  "jobs.export": "Export jobs (CSV)",
  "applications.view": "View applications",
  "work.view": "View work records",
  "reports.manage": "Manage reports",
  "announcements.manage": "Manage announcements",
  "analytics.view": "View analytics",
  "jarvis.view": "View JARVIS telemetry",
  "settings.manage": "Manage platform settings",
  "audit.view": "View audit logs",
};

const permissionLabel = (permission: string) => PERMISSION_LABELS[permission] || permission;

interface CreateForm {
  name: string;
  email: string;
  password: string;
  permissions: string[];
}

interface EditForm {
  name: string;
  email: string;
  permissions: string[];
}

const EMPTY_CREATE: CreateForm = { name: "", email: "", password: "", permissions: [] };

export default function AdminAdmins() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateForm>(EMPTY_CREATE);
  const [editing, setEditing] = useState<PortalAdmin | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({ name: "", email: "", permissions: [] });
  const [resetting, setResetting] = useState<PortalAdmin | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmToggle, setConfirmToggle] = useState<PortalAdmin | null>(null);
  const [activity, setActivity] = useState<PortalAdmin | null>(null);
  const [activityRows, setActivityRows] = useState<PortalAuditLog[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const debounced = useDebouncedValue(search);

  const { data, loading, error, reload } = useAsyncData(
    () => portalAdminsApi.list({ page, limit: PAGE_SIZE, search: debounced, status }),
    [page, debounced, status],
  );
  const { data: permMeta } = useAsyncData(() => portalAdminsApi.permissions(), []);
  const permissions = permMeta?.data;
  const presets = useMemo<AdminRolePreset[]>(
    () =>
      permMeta?.presets?.length
        ? permMeta.presets
        : [
            { key: "moderator", label: "Moderator", permissions: ["reports.manage"] },
            { key: "admin", label: "Admin", permissions: ["reports.manage", "users.manage", "jobs.manage"] },
          ],
    [permMeta],
  );

  useEffect(() => {
    if (editing) {
      setEditForm({ name: editing.name, email: editing.email, permissions: [...editing.permissions] });
    }
  }, [editing]);

  const openCreate = () => {
    setCreateForm(EMPTY_CREATE);
    setCreateOpen(true);
  };

  const togglePermission = (list: string[], permission: string) =>
    list.includes(permission) ? list.filter((item) => item !== permission) : [...list, permission];

  const create = async () => {
    if (createForm.name.trim().length < 2) {
      toast("Enter the admin's full name.", "error");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(createForm.email.trim())) {
      toast("Enter a valid email address.", "error");
      return;
    }
    if (createForm.password.length < 12) {
      toast("Password must be at least 12 characters.", "error");
      return;
    }
    setSaving(true);
    try {
      await portalAdminsApi.create({
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        password: createForm.password,
        permissions: createForm.permissions,
      });
      toast("Staff admin created.");
      setCreateOpen(false);
      await reload();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not create admin", "error");
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    if (editForm.name.trim().length < 2) {
      toast("Enter the admin's full name.", "error");
      return;
    }
    setSaving(true);
    try {
      await portalAdminsApi.update(editing.id, {
        name: editForm.name.trim(),
        email: editForm.email.trim(),
        permissions: editForm.permissions,
      });
      toast("Staff admin updated.");
      setEditing(null);
      await reload();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not update admin", "error");
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async () => {
    if (!confirmToggle) return;
    setSaving(true);
    try {
      await portalAdminsApi.toggle(confirmToggle.id);
      toast(confirmToggle.status === "active" ? "Staff admin deactivated and sessions revoked." : "Staff admin reactivated.");
      setConfirmToggle(null);
      await reload();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not change admin status", "error");
    } finally {
      setSaving(false);
    }
  };

  const revokeSessions = async (admin: PortalAdmin) => {
    setRevoking(admin.id);
    try {
      await portalAdminsApi.revokeSessions(admin.id);
      toast("All sessions revoked.");
      await reload();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not revoke sessions", "error");
    } finally {
      setRevoking(null);
    }
  };

  const resetPassword = async () => {
    if (!resetting) return;
    if (newPassword.length < 12) {
      toast("Password must be at least 12 characters.", "error");
      return;
    }
    setSaving(true);
    try {
      await portalAdminsApi.resetPassword(resetting.id, newPassword);
      toast("Password reset and sessions revoked.");
      setResetting(null);
      setNewPassword("");
      await reload();
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not reset password", "error");
    } finally {
      setSaving(false);
    }
  };

  const openActivity = async (admin: PortalAdmin) => {
    setActivity(admin);
    setActivityLoading(true);
    setActivityRows([]);
    try {
      const response = await portalAdminsApi.activity(admin.id, { limit: 25 });
      setActivityRows(response.data);
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : "Could not load activity", "error");
    } finally {
      setActivityLoading(false);
    }
  };

  const catalogue = useMemo(() => permissions ?? [], [permissions]);

  const columns: Column<PortalAdmin>[] = [
    {
      key: "admin",
      header: "Administrator",
      render: (row) => (
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
            {row.name?.slice(0, 2).toUpperCase() || "AD"}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-medium text-slate-900">{row.name}</span>
              {row.accountType === "super_admin" && <FiShield className="shrink-0 text-brand-600" size={13} />}
            </div>
            <div className="truncate text-[11px] text-slate-500">{row.email}</div>
          </div>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (row) => (
        <Badge tone={row.accountType === "super_admin" ? "brand" : "neutral"}>
          {row.accountType === "super_admin" ? "Super Admin" : "Staff Admin"}
        </Badge>
      ),
    },
    {
      key: "permissions",
      header: "Permissions",
      render: (row) =>
        row.accountType === "super_admin" ? (
          <span className="text-xs text-slate-500">All permissions</span>
        ) : row.permissions.length ? (
          <span className="text-xs text-slate-600">{row.permissions.length} granted</span>
        ) : (
          <span className="text-xs text-warning-600">No access</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <Badge tone={row.status === "active" ? "success" : "danger"}>{titleCase(row.status)}</Badge>
      ),
    },
    {
      key: "sessions",
      header: "Sessions",
      align: "right",
      render: (row) => <span className="text-xs text-slate-600">{row.activeSessions}</span>,
    },
    {
      key: "login",
      header: "Last login",
      render: (row) => <span className="text-xs text-slate-500">{row.lastLoginAt ? formatDateTime(row.lastLoginAt) : "Never"}</span>,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (row) => {
        if (row.accountType === "super_admin") {
          return <span className="text-[11px] text-slate-400">Protected</span>;
        }
        return (
          <div className="flex flex-wrap justify-end gap-1">
            <Button size="sm" variant="ghost" icon={<FiEdit2 size={13} />} onClick={() => setEditing(row)}>
              Edit
            </Button>
            <Button size="sm" variant="ghost" icon={<FiActivity size={13} />} onClick={() => void openActivity(row)}>
              Activity
            </Button>
            <Button size="sm" variant="ghost" icon={<FiKey size={13} />} onClick={() => { setResetting(row); setNewPassword(""); }}>
              Reset
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon={<FiUserX size={13} />}
              loading={revoking === row.id}
              onClick={() => void revokeSessions(row)}
            >
              Revoke
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className={row.status === "active" ? "text-danger-600 hover:bg-danger-50" : "text-success-700 hover:bg-success-50"}
              icon={row.status === "active" ? <FiSlash size={13} /> : <FiUserCheck size={13} />}
              onClick={() => setConfirmToggle(row)}
            >
              {row.status === "active" ? "Deactivate" : "Activate"}
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title="Staff admins"
        description="Super Admin only. Create staff accounts, grant granular permissions, revoke sessions and reset passwords. Super Admin accounts are protected."
        actions={
          <Button icon={<FiPlus size={15} />} onClick={openCreate}>
            New staff admin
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
                placeholder="Name or email"
                className="pl-9"
              />
            </div>
          </Field>
          <Field label="Status">
            <Select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="deactivated">Deactivated</option>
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
          empty={<p className="px-5 py-12 text-center text-sm text-slate-500">No administrators match these filters.</p>}
        />

        {data && data.pagination.total > 0 && (
          <Pagination page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} limit={data.pagination.limit} onPage={setPage} />
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New staff admin"
        description="Staff admins can only do what their permissions allow."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button loading={saving} onClick={create}>
              Create admin
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name">
              <Input value={createForm.name} maxLength={80} onChange={(event) => setCreateForm({ ...createForm, name: event.target.value })} />
            </Field>
            <Field label="Email">
              <Input type="email" value={createForm.email} maxLength={254} onChange={(event) => setCreateForm({ ...createForm, email: event.target.value })} />
            </Field>
          </div>
          <Field label="Temporary password" hint="At least 12 characters with upper-case, lower-case, a number and a symbol.">
            <Input type="password" value={createForm.password} onChange={(event) => setCreateForm({ ...createForm, password: event.target.value })} />
          </Field>
          <PresetBar
            presets={presets}
            selected={createForm.permissions}
            onSelect={(perms) => setCreateForm({ ...createForm, permissions: perms })}
          />
          <PermissionPicker
            catalogue={catalogue.length ? catalogue : Object.keys(PERMISSION_LABELS)}
            selected={createForm.permissions}
            onToggle={(permission) => setCreateForm({ ...createForm, permissions: togglePermission(createForm.permissions, permission) })}
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit staff admin"
        description={editing ? `${editing.email} · changes are audited` : undefined}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </Button>
            <Button loading={saving} onClick={saveEdit}>
              Save changes
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name">
              <Input value={editForm.name} maxLength={80} onChange={(event) => setEditForm({ ...editForm, name: event.target.value })} />
            </Field>
            <Field label="Email">
              <Input type="email" value={editForm.email} maxLength={254} onChange={(event) => setEditForm({ ...editForm, email: event.target.value })} />
            </Field>
          </div>
          <PresetBar
            presets={presets}
            selected={editForm.permissions}
            onSelect={(perms) => setEditForm({ ...editForm, permissions: perms })}
          />
          <PermissionPicker
            catalogue={catalogue.length ? catalogue : Object.keys(PERMISSION_LABELS)}
            selected={editForm.permissions}
            onToggle={(permission) => setEditForm({ ...editForm, permissions: togglePermission(editForm.permissions, permission) })}
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(resetting)}
        onClose={() => setResetting(null)}
        title="Reset password"
        description={resetting ? `Set a new password for ${resetting.name}. All their sessions will be revoked.` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetting(null)} disabled={saving}>
              Cancel
            </Button>
            <Button loading={saving} onClick={resetPassword}>
              Reset password
            </Button>
          </>
        }
      >
        <Field label="New password" hint="At least 12 characters with upper-case, lower-case, a number and a symbol.">
          <Input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
        </Field>
      </Modal>

      <Modal
        open={Boolean(activity)}
        onClose={() => setActivity(null)}
        title={`Activity · ${activity?.name || ""}`}
        description="Recent actions recorded in the immutable audit log"
        size="lg"
      >
        {activityLoading ? (
          <LoadingBlock rows={6} />
        ) : activityRows.length ? (
          <ul className="divide-y divide-slate-100">
            {activityRows.map((row) => (
              <li key={row.id} className="py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-800">{titleCase(row.action)}</span>
                  <span className="text-[11px] text-slate-500">{formatDateTime(row.occurredAt)}</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {titleCase(row.module)} · {row.targetLabel || row.targetType || "—"} {row.ip ? `· ${row.ip}` : ""}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ErrorState message="No activity recorded for this administrator yet." />
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        onClose={() => setConfirmToggle(null)}
        onConfirm={toggleStatus}
        loading={saving}
        title={confirmToggle?.status === "active" ? "Deactivate admin" : "Activate admin"}
        description={
          confirmToggle?.status === "active"
            ? `Deactivate ${confirmToggle?.name}? They will be signed out immediately and cannot sign in until reactivated.`
            : `Reactivate ${confirmToggle?.name}? They will be able to sign in again with their existing password.`
        }
        confirmLabel={confirmToggle?.status === "active" ? "Deactivate" : "Activate"}
        tone={confirmToggle?.status === "active" ? "danger" : "primary"}
      />
    </div>
  );
}

function PresetBar({
  presets,
  selected,
  onSelect,
}: {
  presets: AdminRolePreset[];
  selected: string[];
  onSelect: (permissions: string[]) => void;
}) {
  const isSame = (a: string[], b: string[]) =>
    a.length === b.length && a.every((p) => b.includes(p));
  return (
    <div>
      <div className="mb-1.5 text-xs font-medium text-slate-700">Role presets</div>
      <div className="flex flex-wrap gap-2">
        {presets.map((preset) => {
          const active = isSame(selected, preset.permissions);
          return (
            <button
              key={preset.key}
              type="button"
              onClick={() => onSelect([...preset.permissions])}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "border-brand-500 bg-brand-50 text-brand-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {preset.label}{" "}
              <span className="text-[11px] opacity-75">
                ({preset.key === "moderator" ? "reports only" : "reports + users + jobs"})
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PermissionPicker({
  catalogue,
  selected,
  onToggle,
}: {
  catalogue: string[];
  selected: string[];
  onToggle: (permission: string) => void;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-slate-700">Permissions</span>
        <span className="text-[11px] text-slate-400">{selected.length} selected</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {catalogue.map((permission) => (
          <label
            key={permission}
            className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs hover:bg-slate-25"
          >
            <input
              type="checkbox"
              className="mt-0.5"
              checked={selected.includes(permission)}
              onChange={() => onToggle(permission)}
            />
            <span>
              <span className="block font-medium text-slate-700">{permissionLabel(permission)}</span>
              <span className="block font-mono text-[10px] text-slate-400">{permission}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">
        Staff admins only see navigation they can access, and the server re-checks every permission on each request.
      </p>
    </div>
  );
}
