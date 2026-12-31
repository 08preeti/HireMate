"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { ApiError } from "@/services/api";
import { useL } from "@/hooks/useL";
import {
  MAX_REPORT_EVIDENCE,
  REPORT_REASON_MAX,
  readEvidenceFile,
  submitReport,
  type EvidenceAttachmentInput,
  type ReportCategory,
  type ReportTargetType,
} from "@/services/reports";

interface ReasonOption {
  /** English text saved with the report, so the review team always reads one language. */
  en: string;
  hi: string;
  mr: string;
  /** Sets the report's priority and review deadline on the server. */
  category: ReportCategory;
}

const MONEY: ReasonOption = {
  en: "Asked for money or advance",
  hi: "पैसे या एडवांस माँगा",
  mr: "पैसे किंवा आगाऊ रक्कम मागितली",
  category: "asking_for_money",
};
const HARASSMENT: ReasonOption = {
  en: "Harassment or abusive behaviour",
  hi: "उत्पीड़न या अपमानजनक व्यवहार",
  mr: "छळ किंवा अपमानास्पद वर्तन",
  category: "harassment",
};
const OTHER: ReasonOption = {
  en: "Other",
  hi: "अन्य",
  mr: "इतर",
  category: "other",
};

// Each reason is tied to a category the server accepts for that kind of target.
const REASONS: Record<ReportTargetType, ReasonOption[]> = {
  worker: [
    {
      en: "Did not show up",
      hi: "आए नहीं",
      mr: "आले नाहीत",
      category: "no_show",
    },
    HARASSMENT,
    {
      en: "Unsafe behaviour",
      hi: "असुरक्षित व्यवहार",
      mr: "असुरक्षित वर्तन",
      category: "safety",
    },
    MONEY,
    {
      en: "Fake or misleading profile",
      hi: "फर्जी या भ्रामक प्रोफ़ाइल",
      mr: "बनावट किंवा दिशाभूल करणारे प्रोफाइल",
      category: "fraud",
    },
    OTHER,
  ],
  employer: [
    {
      en: "Did not pay",
      hi: "भुगतान नहीं किया",
      mr: "पैसे दिले नाहीत",
      category: "payment",
    },
    {
      en: "Unsafe work conditions",
      hi: "असुरक्षित काम की स्थिति",
      mr: "असुरक्षित कामाची परिस्थिती",
      category: "safety",
    },
    HARASSMENT,
    MONEY,
    {
      en: "Fake or misleading company",
      hi: "फर्जी या भ्रामक कंपनी",
      mr: "बनावट किंवा दिशाभूल करणारी कंपनी",
      category: "fraud",
    },
    OTHER,
  ],
  job: [
    {
      en: "Fake or misleading job",
      hi: "फर्जी या भ्रामक नौकरी",
      mr: "बनावट किंवा दिशाभूल करणारी नोकरी",
      category: "fake_job",
    },
    MONEY,
    {
      en: "Wrong pay or details",
      hi: "गलत वेतन या जानकारी",
      mr: "चुकीचा पगार किंवा माहिती",
      category: "wrong_info",
    },
    {
      en: "Unsafe work",
      hi: "असुरक्षित काम",
      mr: "असुरक्षित काम",
      category: "safety",
    },
    {
      en: "Spam or duplicate posting",
      hi: "स्पैम या दोहराई गई पोस्टिंग",
      mr: "स्पॅम किंवा पुनरावृत्त पोस्टिंग",
      category: "spam",
    },
    OTHER,
  ],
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
export default function ReportDialog({
  open,
  targetType,
  targetId,
  targetName,
  onClose,
}: ReportDialogProps) {
  const { L } = useL();
  const [reason, setReason] = useState<ReasonOption | null>(null);
  const [details, setDetails] = useState("");
  const [photos, setPhotos] = useState<EvidenceAttachmentInput[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const { role } = useAuth();
  const myReportsHref =
    role === "employer" ? "/employer-reports" : "/my-reports";

  useEffect(() => {
    if (open) return;
    setReason(null);
    setDetails("");
    setPhotos([]);
    setError("");
    setReference("");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && !busy && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  // The saved text is "<reason>: <details>", so the details get what is left of the server's limit.
  const detailsMax = Math.max(
    0,
    REPORT_REASON_MAX - (reason ? reason.en.length + 2 : 0),
  );

  const pickPhotos = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setError("");
    const room = MAX_REPORT_EVIDENCE - photos.length;
    if (files.length > room) {
      setError(
        L(
          `You can attach up to ${MAX_REPORT_EVIDENCE} photos.`,
          `आप अधिकतम ${MAX_REPORT_EVIDENCE} फ़ोटो जोड़ सकते हैं।`,
          `तुम्ही जास्तीत जास्त ${MAX_REPORT_EVIDENCE} फोटो जोडू शकता.`,
        ),
      );
    }
    const next: EvidenceAttachmentInput[] = [];
    for (const file of Array.from(files).slice(0, room)) {
      try {
        next.push(await readEvidenceFile(file));
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : L(
                "Could not read photo.",
                "फ़ोटो नहीं पढ़ा जा सका।",
                "फोटो वाचता आला नाही.",
              ),
        );
      }
    }
    if (next.length) setPhotos((prev) => [...prev, ...next]);
  };

  const submit = async () => {
    if (!reason)
      return setError(
        L("Please choose a reason.", "कृपया कारण चुनें।", "कृपया कारण निवडा."),
      );
    setBusy(true);
    setError("");
    try {
      // Switching to a longer reason after typing could push the text past the limit, so trim to fit.
      const extra = details
        .trim()
        .slice(0, Math.max(0, REPORT_REASON_MAX - reason.en.length - 2))
        .trim();
      const text = extra ? `${reason.en}: ${extra}` : reason.en;
      const receipt = await submitReport({
        targetType,
        targetId,
        reason: text,
        category: reason.category,
        ...(photos.length ? { attachments: photos } : {}),
      });
      setReference(receipt.reference);
    } catch (err) {
      // 409 (already reported) and 429 (too many) carry a readable message from the server.
      setError(
        err instanceof ApiError
          ? err.message
          : L(
              "Could not submit the report. Please try again.",
              "रिपोर्ट नहीं भेजी जा सकी। कृपया फिर कोशिश करें।",
              "तक्रार पाठवता आली नाही. कृपया पुन्हा प्रयत्न करा.",
            ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-[rgba(11,27,61,0.5)] p-5"
      onClick={() => !busy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[420px] rounded-2xl bg-white p-6 shadow-[0_20px_50px_rgba(11,27,61,0.3)]"
      >
        {reference ? (
          <div className="text-center">
            <h3
              id="report-title"
              className="m-0 text-[18px] font-bold text-[#0b1b3d]"
            >
              {L("Report submitted", "रिपोर्ट भेज दी गई", "तक्रार पाठवली")}
            </h3>
            <p className="mb-0 mt-2 text-[14.5px] leading-relaxed text-[#5b6a88]">
              {L(
                "Our team will review it. Your reference is",
                "हमारी टीम इसकी समीक्षा करेगी। आपका संदर्भ नंबर है",
                "आमची टीम तिचे पुनरावलोकन करेल. तुमचा संदर्भ क्रमांक",
              )}{" "}
              <strong>{reference}</strong>.{" "}
              {L(
                "We will notify you when it is closed.",
                "बंद होने पर हम आपको बताएँगे।",
                "बंद झाल्यावर आम्ही तुम्हाला कळवू.",
              )}
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-lg border border-[#dde4f0] bg-white px-4 py-2.5 text-[14px] font-medium text-[#0b1b3d]"
              >
                {L("Done", "ठीक है", "ठीक आहे")}
              </button>
              <Link
                href={myReportsHref}
                className="rounded-lg bg-[#1f6bff] px-4 py-2.5 text-[14px] font-semibold text-white no-underline hover:bg-[#1859d6]"
              >
                {L(
                  "View my reports",
                  "मेरी रिपोर्ट देखें",
                  "माझ्या तक्रारी पहा",
                )}
              </Link>
            </div>
          </div>
        ) : (
          <>
            <h3
              id="report-title"
              className="m-0 text-[18px] font-bold text-[#0b1b3d]"
            >
              {L("Report", "रिपोर्ट करें:", "तक्रार करा:")} {targetName}
            </h3>
            <p className="mb-3 mt-1 text-[13px] text-[#5b6a88]">
              {L(
                "Only our review team sees your report. They are not told who reported them.",
                "आपकी रिपोर्ट सिर्फ़ हमारी समीक्षा टीम देखती है। जिनकी रिपोर्ट की गई है उन्हें नहीं बताया जाता कि किसने की।",
                "तुमची तक्रार फक्त आमची पुनरावलोकन टीम पाहते. ज्यांची तक्रार केली त्यांना कोणी केली हे सांगितले जात नाही.",
              )}
            </p>
            <div className="flex flex-col gap-2">
              {REASONS[targetType].map((r) => (
                <button
                  key={r.en}
                  type="button"
                  onClick={() => setReason(r)}
                  aria-pressed={reason?.en === r.en}
                  className={`cursor-pointer rounded-[10px] border-[1.5px] px-3.5 py-2.5 text-left text-[14px] ${reason?.en === r.en ? "border-[#d6203a] bg-red-50 font-semibold text-[#d6203a]" : "border-[#dde4f0] bg-white text-[#0b1b3d]"}`}
                >
                  {reason?.en === r.en ? "● " : "○ "}
                  {L(r.en, r.hi, r.mr)}
                </button>
              ))}
            </div>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={detailsMax}
              rows={3}
              placeholder={L(
                "Add details (optional)",
                "विवरण जोड़ें (वैकल्पिक)",
                "तपशील जोडा (पर्यायी)",
              )}
              className="mt-3 box-border w-full rounded-[10px] border-[1.5px] border-[#dde4f0] p-3 text-[14px]"
            />
            <p
              className="mb-0 mt-1 text-right text-[12px] text-[#8a96ae]"
              aria-live="polite"
            >
              {details.length}/{detailsMax}
            </p>
            <div className="mt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[12.5px] font-medium text-[#5b6a88]">
                  {L(
                    `Evidence photos (optional, max ${MAX_REPORT_EVIDENCE}, JPG/PNG/WebP)`,
                    `सबूत फ़ोटो (वैकल्पिक, अधिकतम ${MAX_REPORT_EVIDENCE})`,
                    `पुराव्याचे फोटो (पर्यायी, कमाल ${MAX_REPORT_EVIDENCE})`,
                  )}
                </label>
                {photos.length < MAX_REPORT_EVIDENCE && (
                  <label className="cursor-pointer rounded-lg border border-[#dde4f0] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#1a4fc4] hover:bg-[#f3f6fb]">
                    {L("Add photos", "फ़ोटो जोड़ें", "फोटो जोडा")}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        void pickPhotos(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </div>
              {photos.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {photos.map((p, idx) => (
                    <div
                      key={`${p.name}-${idx}`}
                      className="relative h-14 w-16 overflow-hidden rounded-lg border border-[#dde4f0]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        loading="lazy"
                        decoding="async"
                        src={p.dataUrl}
                        alt={p.name}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPhotos((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove photo"
                        className="absolute right-0.5 top-0.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border-0 bg-black/70 text-[10px] text-white"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {error && (
              <p
                role="alert"
                className="mb-0 mt-2 text-[13px] font-medium text-[#d6203a]"
              >
                {error}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="cursor-pointer rounded-lg border border-[#dde4f0] bg-white px-4 py-2.5 text-[14px] font-medium text-[#0b1b3d] disabled:opacity-50"
              >
                {L("Cancel", "रद्द करें", "रद्द करा")}
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={busy || !reason}
                className="cursor-pointer rounded-lg bg-[#d6203a] px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-[#b4233a] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy
                  ? "…"
                  : L("Submit report", "रिपोर्ट भेजें", "तक्रार पाठवा")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
