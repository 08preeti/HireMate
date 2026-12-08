"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { ApiError } from "@/services/api";
import { submitReport, type ReportTargetType } from "@/services/reports";

const REASONS: Record<ReportTargetType, string[]> = {
  worker: ["Did not show up", "Rude or unsafe behaviour", "Asked for money or advance", "Fake or misleading profile", "Other"],
  employer: ["Did not pay", "Unsafe work conditions", "Asked for money or advance", "Fake or misleading company", "Other"],
  job: ["Fake or misleading job", "Asked for money or advance", "Wrong pay or details", "Unsafe work", "Other"],
};

interface ReportDialogProps {
  open: boolean;
  targetType: ReportTargetType;
  targetId: string;
  /** Shown in the heading, e.g. the worker's name. */
  targetName: string;
  onClose: () => void;
}

/** One report form for any target. The person reported is never told who reported them. */
export default function ReportDialog({ open, targetType, targetId, targetName, onClose }: ReportDialogProps) {
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const { role } = useAuth();
  const myReportsHref = role === "employer" ? "/employer-reports" : "/my-reports";

  useEffect(() => {
    if (open) return;
    setReason("");
    setDetails("");
    setError("");
    setReference("");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const submit = async () => {
    if (!reason) return setError("Please choose a reason.");
    setBusy(true);
    setError("");
    try {
      const text = details.trim() ? `${reason}: ${details.trim()}` : reason;
      const receipt = await submitReport({ targetType, targetId, reason: text });
      setReference(receipt.reference);
    } catch (err) {
      // 409 (already reported) and 429 (too many) carry a readable message from the server.
      setError(err instanceof ApiError ? err.message : "Could not submit the report. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-[rgba(11,27,61,0.5)] p-5" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[420px] rounded-2xl bg-white p-6 shadow-[0_20px_50px_rgba(11,27,61,0.3)]"
      >
        {reference ? (
          <div className="text-center">
            <h3 id="report-title" className="m-0 text-[18px] font-bold text-[#0b1b3d]">Report submitted</h3>
            <p className="mb-0 mt-2 text-[14.5px] leading-relaxed text-[#5b6a88]">
              Our team will review it. Your reference is <strong>{reference}</strong>. We will notify you when it is closed.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <button type="button" onClick={onClose} className="cursor-pointer rounded-lg border border-[#dde4f0] bg-white px-4 py-2.5 text-[14px] font-medium text-[#0b1b3d]">
                Done
              </button>
              <Link href={myReportsHref} className="rounded-lg bg-[#1f6bff] px-4 py-2.5 text-[14px] font-semibold text-white no-underline hover:bg-[#1859d6]">
                View my reports
              </Link>
            </div>
          </div>
        ) : (
          <>
            <h3 id="report-title" className="m-0 text-[18px] font-bold text-[#0b1b3d]">Report {targetName}</h3>
            <p className="mb-3 mt-1 text-[13px] text-[#5b6a88]">Only our review team sees your report. They are not told who reported them.</p>
            <div className="flex flex-col gap-2">
              {REASONS[targetType].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={`cursor-pointer rounded-[10px] border-[1.5px] px-3.5 py-2.5 text-left text-[14px] ${reason === r ? "border-[#d6203a] bg-red-50 font-semibold text-[#d6203a]" : "border-[#dde4f0] bg-white text-[#0b1b3d]"}`}
                >
                  {reason === r ? "● " : "○ "}
                  {r}
                </button>
              ))}
            </div>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={800}
              rows={3}
              placeholder="Add details (optional)"
              className="mt-3 box-border w-full rounded-[10px] border-[1.5px] border-[#dde4f0] p-3 text-[14px]"
            />
            {error && <p role="alert" className="mb-0 mt-2 text-[13px] font-medium text-[#d6203a]">{error}</p>}
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={onClose} disabled={busy} className="cursor-pointer rounded-lg border border-[#dde4f0] bg-white px-4 py-2.5 text-[14px] font-medium text-[#0b1b3d] disabled:opacity-50">
                Cancel
              </button>
              <button type="button" onClick={submit} disabled={busy || !reason} className="cursor-pointer rounded-lg bg-[#d6203a] px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-[#b4233a] disabled:cursor-not-allowed disabled:opacity-60">
                {busy ? "…" : "Submit report"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
