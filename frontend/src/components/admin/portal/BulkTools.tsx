"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FiDownload } from "react-icons/fi";
import {
  Button,
  Field,
  Modal,
  Textarea,
} from "@/components/admin/portal/PortalUI";
import { toast } from "@/components/ui/Toast";
import { refreshAdminBadges } from "@/hooks/useAdminBadges";
import { portalBulkApi, portalExportApi } from "@/services/adminPortalApi";
import type {
  BulkActionName,
  BulkEntity,
  BulkResult,
} from "@/types/adminPortal";

export function useRowSelection(resetKey: string) {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    setSelected(new Set());
  }, [resetKey]);

  const toggle = useCallback((key: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleAll = useCallback((keys: string[], select: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      for (const key of keys) {
        if (select) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }, []);

  const clear = useCallback(() => setSelected(new Set()), []);
  return { selected, toggle, toggleAll, clear };
}

const today = () => new Date().toISOString().slice(0, 10);

export function ExportButton({
  entity,
  query,
}: {
  entity: BulkEntity;
  query: Record<string, string | number | boolean | undefined | null>;
}) {
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const { page: _page, limit: _limit, ...filters } = query;
      const blob = await portalExportApi.download(entity, filters);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `hiremate-${entity}-${today()}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast("CSV downloaded.");
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : "Export failed",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      variant="secondary"
      size="sm"
      loading={busy}
      icon={<FiDownload size={14} />}
      onClick={run}
    >
      Export CSV
    </Button>
  );
}

export interface BulkActionDef {
  action: BulkActionName;
  label: string;
  variant: "success" | "danger" | "secondary";
}

export function BulkBar({
  count,
  actions,
  onAction,
  onClear,
}: {
  count: number;
  actions: BulkActionDef[];
  onAction: (action: BulkActionName) => void;
  onClear: () => void;
}) {
  if (count === 0) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-3 border-b border-brand-100 bg-brand-50 px-4 py-2.5"
      role="region"
      aria-label="Bulk actions"
    >
      <span className="text-sm font-medium text-brand-800">
        {count} selected
      </span>
      <div className="flex flex-wrap gap-2">
        {actions.map((item) => (
          <Button
            key={item.action}
            size="sm"
            variant={item.variant}
            onClick={() => onAction(item.action)}
          >
            {item.label}
          </Button>
        ))}
      </div>
      <button
        type="button"
        onClick={onClear}
        className="ml-auto text-xs font-medium text-slate-600 hover:text-slate-900"
      >
        Clear selection
      </button>
    </div>
  );
}

const NOUN: Record<BulkEntity, string> = {
  workers: "worker",
  employers: "employer",
  jobs: "job",
};

const COPY: Record<
  BulkEntity,
  Partial<
    Record<BulkActionName, { title: string; body: string; button: string }>
  >
> = {
  workers: {
    suspend: {
      title: "Suspend workers",
      body: "They are blocked from the platform until reactivated. Their data is kept, and they can submit an appeal.",
      button: "Suspend",
    },
  },
  employers: {
    approve: {
      title: "Approve employers",
      body: "Marks the selected employers as verified.",
      button: "Approve",
    },
    suspend: {
      title: "Suspend employers",
      body: "They are blocked from the platform until reactivated. Their data is kept, and they can submit an appeal.",
      button: "Suspend",
    },
  },
  jobs: {
    approve: {
      title: "Approve jobs",
      body: "The selected jobs become visible to workers.",
      button: "Approve",
    },
    suspend: {
      title: "Suspend jobs",
      body: "The selected jobs are hidden from workers. Lifecycle status is not changed.",
      button: "Suspend",
    },
  },
};

export function BulkDialog({
  entity,
  action,
  ids,
  labels,
  onClose,
  onDone,
}: {
  entity: BulkEntity;
  action: BulkActionName | null;
  ids: string[];
  labels: Record<string, string>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<BulkResult | null>(null);

  useEffect(() => {
    if (action) {
      setReason("");
      setConfirmed(false);
      setResult(null);
    }
  }, [action]);

  const copy = action ? COPY[entity][action] : undefined;
  const needsReason = action === "suspend";
  const reasonOk = !needsReason || reason.trim().length >= 5;
  const plural = ids.length === 1 ? NOUN[entity] : `${NOUN[entity]}s`;

  const failures = useMemo(
    () => result?.results.filter((row) => !row.ok) ?? [],
    [result],
  );

  const close = () => {
    if (saving) return;
    if (result) onDone();
    onClose();
  };

  const run = async () => {
    if (!action) return;
    setSaving(true);
    try {
      const response = await portalBulkApi.run(entity, {
        action,
        ids,
        reason: reason.trim(),
      });
      setResult(response.data);
      refreshAdminBadges();
      toast(response.message, response.data.failed ? "error" : undefined);
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : "Bulk action failed",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(action && copy)}
      onClose={close}
      title={result ? "Bulk action finished" : (copy?.title ?? "")}
      description={
        result
          ? undefined
          : `${ids.length} ${plural} selected. ${copy?.body ?? ""}`
      }
      footer={
        result ? (
          <Button onClick={close}>Done</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={close} disabled={saving}>
              Cancel
            </Button>
            <Button
              variant={action === "suspend" ? "danger" : "success"}
              loading={saving}
              disabled={!confirmed || !reasonOk}
              onClick={run}
            >
              {copy?.button} {ids.length} {plural}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-3 text-sm">
          <p className="text-slate-700">
            <span className="font-semibold text-emerald-700">
              {result.succeeded} updated
            </span>
            {result.failed > 0 && (
              <span className="font-semibold text-rose-700">
                , {result.failed} not changed
              </span>
            )}
            . Each change has its own audit log entry.
          </p>
          {failures.length > 0 && (
            <ul className="max-h-56 space-y-1.5 overflow-y-auto rounded-lg border border-rose-100 bg-rose-50 p-3 text-xs text-rose-800">
              {failures.map((row) => (
                <li key={row.id}>
                  <span className="font-medium">
                    {labels[row.id] || row.id}
                  </span>
                  : {row.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <ul className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-slate-25 p-3 text-xs text-slate-700">
            {ids.map((id) => (
              <li key={id} className="truncate">
                {labels[id] || id}
              </li>
            ))}
          </ul>
          {needsReason && (
            <Field
              label="Reason"
              hint="Required. Saved on every item and in each audit log entry."
            >
              <Textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Why are these being suspended?"
              />
            </Field>
          )}
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>
              I confirm I want to {action} these {ids.length} {plural}.
            </span>
          </label>
        </div>
      )}
    </Modal>
  );
}
