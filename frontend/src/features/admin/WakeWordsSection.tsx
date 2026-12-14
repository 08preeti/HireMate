"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Field, Input, SectionCard, Toggle } from "@/components/admin/portal/PortalUI";
import { toast } from "@/components/ui/Toast";
import { PLATFORM_REFRESH_EVENT } from "@/lib/platformEvents";
import { adminPortalRequest } from "@/services/adminApi";
import type { WakeWord } from "@/services/wakeWords";

type Row = WakeWord & { file?: File };
const EMPTY: Row = { id: "", phrase: "", sensitivity: 0.5, active: true, version: 0, compatible: true };

const readFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Could not read the file"));
    r.readAsDataURL(file);
  });

export default function WakeWordsSection() {
  const [rows, setRows] = useState<Row[]>([]);
  const [draft, setDraft] = useState<Row>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState("");

  const load = useCallback(async () => {
    const res = await adminPortalRequest<{ data: Row[] }>("GET", "/wake-words");
    setRows(res.data);
  }, []);

  const run = async (task: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await task();
      if (done) {
        await load();
        window.dispatchEvent(new Event(PLATFORM_REFRESH_EVENT));
        toast(done);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Request failed", "error");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void run(load);
  }, [load]);

  const save = (row: Row) =>
    run(async () => {
      await adminPortalRequest(row.id ? "PATCH" : "POST", row.id ? `/wake-words/${row.id}` : "/wake-words", {
        phrase: row.phrase,
        sensitivity: row.sensitivity,
        active: row.active,
        ...(row.file ? { file: { filename: row.file.name, data: await readFile(row.file) } } : {}),
      });
      if (!row.id) setDraft(EMPTY);
    }, "Wake word saved.");

  const renderRow = (row: Row, change: (patch: Partial<Row>) => void) => (
    <div key={row.id || `new-${rows.length}`} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Wake word">
          <Input value={row.phrase} maxLength={40} onChange={(e) => change({ phrase: e.target.value })} />
        </Field>
        <Field label="Sensitivity (0 to 1)">
          <Input type="number" min={0} max={1} step={0.05} value={row.sensitivity} onChange={(e) => change({ sensitivity: Number(e.target.value) })} />
        </Field>
        <Field label={row.id ? "Replace .onnx model" : "openWakeWord .onnx model"}>
          <input type="file" accept=".onnx" className="text-xs" onChange={(e) => change({ file: e.target.files?.[0] })} />
        </Field>
      </div>
      {row.id && !row.compatible && <p className="mt-2 text-xs text-danger-600">Old model format. Upload an .onnx model.</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <Toggle label="Active" description="Offered to users" checked={row.active} onChange={(active) => change({ active })} />
        <div className="flex gap-2">
          <Button size="sm" loading={busy} onClick={() => void save(row)}>
            {row.id ? "Save" : "Add wake word"}
          </Button>
          {row.id ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-danger-600 hover:bg-danger-50"
              disabled={busy}
              onClick={() =>
                confirmId === row.id
                  ? void run(() => adminPortalRequest("DELETE", `/wake-words/${row.id}`), "Wake word deleted.")
                  : setConfirmId(row.id)
              }
            >
              {confirmId === row.id ? "Confirm delete" : "Delete"}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <SectionCard title="Wake words" description="openWakeWord models for hands-free JARVIS. Saved separately from the settings below.">
      <div className="space-y-3">
        {rows.map((row) =>
          renderRow(row, (patch) => setRows((all) => all.map((r) => (r.id === row.id ? { ...r, ...patch } : r)))),
        )}
        {renderRow(draft, (patch) => setDraft((d) => ({ ...d, ...patch })))}
      </div>
    </SectionCard>
  );
}