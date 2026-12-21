"use client";

import { useEffect, type ReactNode } from "react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  busy?: boolean;
  themed?: boolean;
  children?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmDialog({ open, title, message, confirmLabel, cancelLabel, danger = false, busy = false, themed = false, children, onConfirm, onCancel }: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-[rgba(0,0,0,0.62)] p-5" onClick={() => !busy && onCancel()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[420px] rounded-2xl p-6 shadow-[0_20px_50px_rgba(0,0,0,0.35)] ${themed ? "border border-[var(--w-border-strong)] bg-[var(--w-surface-strong)] text-[var(--w-text)]" : "bg-white"}`}
      >
        <h3 id="confirm-title" className={`m-0 text-[18px] font-bold ${themed ? "text-[var(--w-text)]" : "text-[#0b1b3d]"}`}>{title}</h3>
        <p className={`mb-0 mt-2 text-[14.5px] leading-relaxed ${themed ? "text-[var(--w-text-muted)]" : "text-[#5b6a88]"}`}>{message}</p>
        {children}
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onCancel} disabled={busy} className={`cursor-pointer rounded-lg border px-4 py-2.5 text-[14px] font-medium disabled:cursor-not-allowed disabled:opacity-50 ${themed ? "border-[var(--w-border)] bg-[var(--w-surface-subtle)] text-[var(--w-text)] hover:bg-[var(--w-surface-hover)]" : "border-[#dde4f0] bg-white text-[#0b1b3d] hover:bg-[#f6f8fc]"}`}>
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`cursor-pointer rounded-lg px-4 py-2.5 text-[14px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60 ${danger ? "bg-[#d6203a] hover:bg-[#b4233a]" : themed ? "hm-worker-btn-primary" : "bg-[#1f6bff] hover:bg-[#1859d6]"}`}
          >
            {busy ? "…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
