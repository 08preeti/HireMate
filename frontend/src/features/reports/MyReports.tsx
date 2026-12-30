"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FiChevronDown, FiChevronUp, FiFlag } from "react-icons/fi";
import {
  CARD,
  EmptyPanel,
  ErrorPanel,
  LoadingCards,
  PageHeader,
} from "@/components/worker/WorkerUi";
import { NOTIFICATION_EVENT } from "@/lib/notificationEvents";
import { useL } from "@/hooks/useL";
import {
  MAX_REPORT_EVIDENCE,
  REPORT_DETAILS_MAX,
  SUBJECT_REPLY_MAX,
  addReportDetails,
  getMyReport,
  getMyReports,
  getReportsAboutMe,
  markReportedJobFixed,
  readEvidenceFile,
  replyToReportAboutMe,
  requestReportReReview,
  withdrawMyReport,
  type EvidenceAttachmentInput,
  type MyReport,
  type MyReportStatus,
  type ReportAboutMe,
} from "@/services/reports";
import {
  APPEAL_MAX_CHARS,
  APPEAL_MIN_CHARS,
  submitAppeal,
} from "@/services/appeals";
import EvidenceThumbnails from "@/components/ui/EvidenceThumbnails";

const STATUS_TONE: Record<MyReportStatus, string> = {
  open: "bg-indigo-50 text-indigo-700 border-indigo-200",
  under_review: "bg-amber-50 text-amber-700 border-amber-200",
  resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-slate-100 text-slate-600 border-slate-200",
};

const NOTICE_TONE: Record<ReportAboutMe["notices"][number]["kind"], string> = {
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  suspended: "border-rose-200 bg-rose-50 text-rose-900",
  job_suspended: "border-rose-200 bg-rose-50 text-rose-900",
  disclosure: "border-indigo-200 bg-indigo-50 text-indigo-900",
  ask_side: "border-indigo-200 bg-indigo-50 text-indigo-900",
  outcome: "border-slate-200 bg-slate-50 text-slate-700",
};

const LOCALE = { en: "en-IN", hi: "hi-IN", mr: "mr-IN" } as const;

type Tab = "filed" | "about-me";

/** Shared helpers: localised labels, dates, and a paginated loader that refreshes on notifications. */
function useReportText() {
  const { L, language } = useL();

  const statusText = (
    s: MyReportStatus,
    perspective: "reporter" | "reported" = "reporter",
  ) =>
    perspective === "reported"
      ? {
          open: L("Received", "प्राप्त", "प्राप्त"),
          under_review: L("Under review", "समीक्षा में", "पुनरावलोकनात"),
          resolved: L("Resolved", "सुलझाई गई", "निकाली"),
          rejected: L(
            "Closed, no action",
            "बंद, कोई कार्रवाई नहीं",
            "बंद, कारवाई नाही",
          ),
        }[s]
      : {
          open: L("Submitted", "भेजी गई", "पाठवली"),
          under_review: L("Under review", "समीक्षा में", "पुनरावलोकनात"),
          resolved: L("Resolved", "सुलझाई गई", "निकाली"),
          rejected: L("Closed", "बंद", "बंद"),
        }[s];

  const subjectText = (t: string) =>
    ({
      job: L("Job", "नौकरी", "नोकरी"),
      worker: L("Worker", "कामगार", "कामगार"),
      employer: L("Employer", "नियोक्ता", "मालक"),
      application: L("Application", "आवेदन", "अर्ज"),
    })[t] ?? t;

  const categoryText = (c: string) =>
    ({
      payment: L("Payment", "भुगतान", "पेमेंट"),
      safety: L("Safety", "सुरक्षा", "सुरक्षा"),
      harassment: L("Harassment", "उत्पीड़न", "छळ"),
      fraud: L("Fraud", "धोखाधड़ी", "फसवणूक"),
      no_show: L("No-show", "उपस्थित नहीं हुआ", "गैरहजर"),
      misconduct: L("Misconduct", "दुर्व्यवहार", "गैरवर्तन"),
      job_content: L("Job content", "नौकरी की जानकारी", "नोकरीची माहिती"),
      asking_for_money: L("Asked for money", "पैसे माँगे", "पैसे मागितले"),
      fake_job: L(
        "Fake or misleading job",
        "फर्जी या भ्रामक नौकरी",
        "बनावट किंवा दिशाभूल करणारी नोकरी",
      ),
      wrong_info: L("Wrong information", "गलत जानकारी", "चुकीची माहिती"),
      spam: L("Spam", "स्पैम", "स्पॅम"),
      other: L("Other", "अन्य", "इतर"),
    })[c] ?? c;

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString(LOCALE[language] ?? "en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

  return { L, statusText, subjectText, categoryText, fmt };
}

function usePagedReports<T extends { id: string }>(
  fetchPage: (
    page: number,
  ) => Promise<{ reports: T[]; hasMore: boolean; openCount: number }>,
) {
  const [rows, setRows] = useState<T[]>([]);
  const [openCount, setOpenCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  const load = useCallback(async (nextPage: number, quiet = false) => {
    const mine = ++seq.current;
    if (!quiet) setLoading(true);
    setFailed(false);
    try {
      const data = await fetchRef.current(nextPage);
      if (mine !== seq.current) return;
      setRows((prev) =>
        nextPage === 1
          ? data.reports
          : [
              ...prev,
              ...data.reports.filter((r) => !prev.some((x) => x.id === r.id)),
            ],
      );
      setPage(nextPage);
      setHasMore(data.hasMore);
      setOpenCount(data.openCount);
    } catch (err) {
      console.error(err);
      if (mine === seq.current) setFailed(true);
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(1);
  }, [load]);

  // A live notification can mean a status change: refresh quietly.
  useEffect(() => {
    const refresh = () => void load(1, true);
    window.addEventListener(NOTIFICATION_EVENT, refresh);
    return () => window.removeEventListener(NOTIFICATION_EVENT, refresh);
  }, [load]);

  return { rows, openCount, page, hasMore, loading, failed, load };
}

function LoadMore({
  show,
  loading,
  onClick,
  label,
}: {
  show: boolean;
  loading: boolean;
  onClick: () => void;
  label: string;
}) {
  if (!show) return null;
  return (
    <div className="text-center">
      <button
        type="button"
        onClick={onClick}
        disabled={loading}
        className="cursor-pointer rounded-xl border border-[#e1e2f5] bg-white px-5 py-2.5 text-[14px] font-semibold text-[#1b1a3f] hover:bg-[#f2f2fd] disabled:opacity-60"
      >
        {label}
      </button>
    </div>
  );
}

/** Reports I filed: who I reported, why, and what happened. */
function FiledReports() {
  const { L, statusText, subjectText, fmt } = useReportText();
  const { rows, page, hasMore, loading, failed, load } =
    usePagedReports<MyReport>(getMyReports);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, MyReport>>({});
  const [activeAction, setActiveAction] = useState<{
    id: string;
    kind: "details" | "withdraw" | "rereview";
  } | null>(null);
  const [actionText, setActionText] = useState("");
  const [actionPhotos, setActionPhotos] = useState<EvidenceAttachmentInput[]>(
    [],
  );
  const [actionError, setActionError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Notifications can change a timeline: drop cached details so the next open is fresh.
  useEffect(() => {
    const clear = () => setDetails({});
    window.addEventListener(NOTIFICATION_EVENT, clear);
    return () => window.removeEventListener(NOTIFICATION_EVENT, clear);
  }, []);

  const updateText = (status: MyReportStatus, fallback: string) =>
    ({
      open: L("Report submitted", "रिपोर्ट भेजी गई", "तक्रार पाठवली"),
      under_review: L(
        "Our team started reviewing your report",
        "हमारी टीम ने आपकी रिपोर्ट की समीक्षा शुरू की",
        "आमच्या टीमने तुमच्या तक्रारीचे पुनरावलोकन सुरू केले",
      ),
      resolved: L(
        "Your report was reviewed and resolved",
        "आपकी रिपोर्ट की समीक्षा हुई और उसका समाधान हुआ",
        "तुमच्या तक्रारीचे पुनरावलोकन होऊन निराकरण झाले",
      ),
      rejected: L(
        "Your report was reviewed and closed with no action",
        "आपकी रिपोर्ट की समीक्षा हुई और बिना कार्रवाई के बंद की गई",
        "तुमच्या तक्रारीचे पुनरावलोकन होऊन कारवाईशिवाय बंद केली",
      ),
    })[status] ?? fallback;

  const toggle = async (id: string) => {
    if (expanded === id) return setExpanded(null);
    setExpanded(id);
    if (details[id]) return;
    try {
      const { report } = await getMyReport(id);
      setDetails((prev) => ({ ...prev, [id]: report }));
    } catch (err) {
      console.error(err);
    }
  };

  const openAction = (
    id: string,
    kind: "details" | "withdraw" | "rereview",
  ) => {
    setActiveAction((cur) =>
      cur?.id === id && cur.kind === kind ? null : { id, kind },
    );
    setActionText("");
    setActionPhotos([]);
    setActionError("");
  };

  const pickDetailPhotos = async (
    files: FileList | null,
    existingCount: number,
  ) => {
    if (!files || !files.length) return;
    setActionError("");
    const room = Math.max(
      0,
      MAX_REPORT_EVIDENCE - existingCount - actionPhotos.length,
    );
    if (files.length > room) {
      setActionError(
        L(
          `You can attach up to ${MAX_REPORT_EVIDENCE} photos per report.`,
          `आप प्रति रिपोर्ट अधिकतम ${MAX_REPORT_EVIDENCE} फ़ोटो जोड़ सकते हैं।`,
          `तुम्ही एका तक्रारीत कमाल ${MAX_REPORT_EVIDENCE} फोटो जोडू शकता.`,
        ),
      );
    }
    const next: EvidenceAttachmentInput[] = [];
    for (const file of Array.from(files).slice(0, room)) {
      try {
        next.push(await readEvidenceFile(file));
      } catch (err) {
        setActionError(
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
    if (next.length) setActionPhotos((prev) => [...prev, ...next]);
  };

  const submitReporterAction = async (
    id: string,
    kind: "details" | "withdraw" | "rereview",
  ) => {
    const trimmed = actionText.trim();
    if (kind === "details" && trimmed.length < 3 && actionPhotos.length === 0) {
      setActionError(
        L(
          "Please write at least 3 characters or attach a photo.",
          "कृपया कम से कम 3 अक्षर लिखें या फ़ोटो जोड़ें।",
          "कृपया किमान 3 अक्षरे लिहा किंवा फोटो जोडा.",
        ),
      );
      return;
    }
    setSubmitting(true);
    setActionError("");
    try {
      const res =
        kind === "details"
          ? await addReportDetails(
              id,
              trimmed,
              actionPhotos.length ? actionPhotos : undefined,
            )
          : kind === "withdraw"
            ? await withdrawMyReport(id, trimmed || undefined)
            : await requestReportReReview(id, trimmed || undefined);
      setDetails((prev) => ({ ...prev, [id]: res.report }));
      setActiveAction(null);
      setActionText("");
      setActionPhotos([]);
      await load(1, true);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : L(
              "Action failed. Please try again.",
              "कार्रवाई विफल रही। पुनः प्रयास करें।",
              "कृती अयशस्वी झाली. पुन्हा प्रयत्न करा.",
            ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && rows.length === 0) return <LoadingCards count={3} />;
  if (failed && rows.length === 0)
    return (
      <ErrorPanel
        message={L(
          "Could not load your reports.",
          "आपकी रिपोर्ट लोड नहीं हो सकीं।",
          "तुमच्या तक्रारी लोड करता आल्या नाहीत.",
        )}
        onRetry={() => load(1)}
      />
    );
  if (rows.length === 0)
    return (
      <EmptyPanel
        message={L(
          "You have not filed any reports.",
          "आपने कोई रिपोर्ट दर्ज नहीं की है।",
          "तुम्ही कोणतीही तक्रार केलेली नाही.",
        )}
        hint={L(
          "If something looks wrong on a job or profile, use the Report option there.",
          "किसी नौकरी या प्रोफ़ाइल में कुछ गलत लगे तो वहाँ रिपोर्ट विकल्प का उपयोग करें।",
          "एखाद्या नोकरीत किंवा प्रोफाइलमध्ये काही चुकीचे वाटल्यास तिथला रिपोर्ट पर्याय वापरा.",
        )}
      />
    );

  return (
    <>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {rows.map((r) => {
          const isOpen = expanded === r.id;
          const detail = details[r.id];
          return (
            <li key={r.id} className={`${CARD} p-4 sm:p-5`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="m-0 text-[12px] font-semibold uppercase tracking-wide text-[#8f93b5]">
                    {L(
                      "You reported",
                      "आपने रिपोर्ट किया",
                      "तुम्ही तक्रार केली",
                    )}
                  </p>
                  <p className="mb-0 mt-0.5 flex items-center gap-2 text-[16px] font-semibold text-[#1b1a3f]">
                    <FiFlag
                      aria-hidden="true"
                      className="shrink-0 text-[#d6203a]"
                    />
                    <span className="min-w-0 break-words">
                      {r.subjectLabel || subjectText(r.subjectType)}
                      <span className="ml-2 rounded-md bg-[#f2f2fd] px-2 py-0.5 align-middle text-[12px] font-medium text-[#666b8f]">
                        {subjectText(r.subjectType)}
                      </span>
                    </span>
                  </p>
                  <p className="mb-0 mt-1 text-[12.5px] text-[#666b8f]">
                    {r.reference} · {fmt(r.submittedAt)}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold ${STATUS_TONE[r.status]}`}
                >
                  {statusText(r.status)}
                </span>
              </div>

              <div className="mt-3 rounded-lg bg-[#f7f9fd] p-3">
                <p className="m-0 text-[12px] font-semibold text-[#666b8f]">
                  {L("Reason", "कारण", "कारण")}
                </p>
                <p className="mb-0 mt-1 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#1b1a3f]">
                  {r.description}
                </p>
                <EvidenceThumbnails attachments={r.attachments} mode="user" />
              </div>

              {r.outcomeMessage && (
                <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                  <p className="m-0 text-[12px] font-semibold text-emerald-800">
                    {L("Outcome", "नतीजा", "निकाल")}
                  </p>
                  <p className="mb-0 mt-1 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-emerald-950">
                    {r.outcomeMessage}
                  </p>
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void toggle(r.id)}
                  aria-expanded={isOpen}
                  className="inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-[13.5px] font-semibold text-[#4338ca] hover:underline"
                >
                  {isOpen ? (
                    <FiChevronUp aria-hidden="true" />
                  ) : (
                    <FiChevronDown aria-hidden="true" />
                  )}
                  {L("Updates", "अपडेट", "अपडेट")}
                </button>
                {!r.isClosed && (
                  <>
                    <button
                      type="button"
                      onClick={() => openAction(r.id, "details")}
                      className="cursor-pointer rounded-lg border border-[#e1e2f5] bg-white px-3 py-1 text-[12.5px] font-semibold text-[#1b1a3f] hover:bg-[#f2f2fd]"
                    >
                      {L("Add details", "विवरण जोड़ें", "तपशील जोडा")}
                    </button>
                    <button
                      type="button"
                      onClick={() => openAction(r.id, "withdraw")}
                      className="cursor-pointer rounded-lg border border-rose-200 bg-white px-3 py-1 text-[12.5px] font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      {L("Withdraw", "वापस लें", "मागे घ्या")}
                    </button>
                  </>
                )}
                {r.canRequestReReview && (
                  <button
                    type="button"
                    onClick={() => openAction(r.id, "rereview")}
                    className="cursor-pointer rounded-lg border border-amber-200 bg-amber-50 px-3 py-1 text-[12.5px] font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    {L(
                      "Request re-review",
                      "पुनः समीक्षा का अनुरोध",
                      "पुन्हा पुनरावलोकनाची विनंती",
                    )}
                  </button>
                )}
                {r.reReviewRequestedAt && (
                  <span className="text-[12px] font-medium text-amber-700">
                    {L(
                      "Re-review requested",
                      "पुनः समीक्षा अनुरोधित",
                      "पुन्हा पुनरावलोकनाची विनंती केली",
                    )}
                  </span>
                )}
              </div>

              {activeAction?.id === r.id && (
                <div className="mt-3 space-y-2 rounded-lg border border-[#e1e2f5] bg-[#f7f9fd] p-3">
                  <label className="block text-[12.5px] font-semibold text-[#1b1a3f]">
                    {activeAction.kind === "details"
                      ? L(
                          "Add details (visible to admins only)",
                          "अतिरिक्त विवरण जोड़ें (केवल एडमिन को दिखेगा)",
                          "अधिक तपशील जोडा (फक्त अ‍ॅडमिनना दिसेल)",
                        )
                      : activeAction.kind === "withdraw"
                        ? L(
                            "Withdraw report (optional reason)",
                            "रिपोर्ट वापस लें (वैकल्पिक कारण)",
                            "तक्रार मागे घ्या (पर्यायी कारण)",
                          )
                        : L(
                            "Reason for re-review (optional)",
                            "पुनः समीक्षा का कारण (वैकल्पिक)",
                            "पुन्हा पुनरावलोकनाचे कारण (पर्यायी)",
                          )}
                  </label>
                  <textarea
                    rows={3}
                    maxLength={REPORT_DETAILS_MAX}
                    value={actionText}
                    onChange={(e) => setActionText(e.target.value)}
                    className="w-full rounded-lg border border-[#e1e2f5] bg-white px-3 py-2 text-[13.5px] text-[#1b1a3f]"
                  />
                  {activeAction.kind === "details" && (
                    <div className="space-y-2">
                      {(r.attachments?.length ?? 0) + actionPhotos.length <
                        MAX_REPORT_EVIDENCE && (
                        <label className="inline-block cursor-pointer rounded-lg border border-[#e1e2f5] bg-white px-3 py-1 text-[12px] font-semibold text-[#4338ca] hover:bg-[#f2f2fd]">
                          {L(
                            "Attach photos (JPG/PNG/WebP)",
                            "फ़ोटो जोड़ें (JPG/PNG/WebP)",
                            "फोटो जोडा (JPG/PNG/WebP)",
                          )}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                            className="hidden"
                            onChange={(e) => {
                              void pickDetailPhotos(
                                e.target.files,
                                r.attachments?.length ?? 0,
                              );
                              e.target.value = "";
                            }}
                          />
                        </label>
                      )}
                      {actionPhotos.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {actionPhotos.map((p, idx) => (
                            <div
                              key={`${p.name}-${idx}`}
                              className="relative h-14 w-16 overflow-hidden rounded-lg border border-[#e1e2f5]"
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
                                  setActionPhotos((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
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
                  )}
                  {actionError && (
                    <p className="m-0 text-[12.5px] font-medium text-rose-700">
                      {actionError}
                    </p>
                  )}
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setActiveAction(null)}
                      className="cursor-pointer rounded-lg border border-[#e1e2f5] bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#666b8f]"
                    >
                      {L("Cancel", "रद्द करें", "रद्द करा")}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        void submitReporterAction(r.id, activeAction.kind)
                      }
                      className="cursor-pointer rounded-lg border-0 bg-[#4338ca] px-3.5 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-60"
                    >
                      {submitting
                        ? L("Saving…", "सहेजा जा रहा है…", "जतन करत आहे…")
                        : activeAction.kind === "withdraw"
                          ? L(
                              "Confirm withdraw",
                              "वापस लेने की पुष्टि करें",
                              "मागे घेण्याची पुष्टी करा",
                            )
                          : L("Submit", "सबमिट करें", "सबमिट करा")}
                    </button>
                  </div>
                </div>
              )}

              {isOpen && (
                <ol className="mb-0 mt-3 space-y-3 border-l-2 border-[#e9eaf8] pl-4">
                  {!detail ? (
                    <li className="text-[13.5px] text-[#666b8f]">
                      {L("Loading…", "लोड हो रहा है…", "लोड होत आहे…")}
                    </li>
                  ) : (
                    (detail.updates ?? []).map((u, i) => (
                      <li
                        key={`${u.status}-${i}`}
                        className="text-[13.5px] text-[#1b1a3f]"
                      >
                        <span className="font-medium">
                          {updateText(u.status, u.label)}
                        </span>
                        <span className="block text-[12px] text-[#666b8f]">
                          {fmt(u.at)}
                        </span>
                      </li>
                    ))
                  )}
                </ol>
              )}
            </li>
          );
        })}
      </ul>
      <LoadMore
        show={hasMore}
        loading={loading}
        onClick={() => void load(page + 1)}
        label={L("Load more", "और देखें", "अधिक पहा")}
      />
    </>
  );
}

/** Reports other people filed about me (or one of my jobs). The reporter is never shown. */
function ReportsAboutMe() {
  const { L, statusText, subjectText, categoryText, fmt } = useReportText();
  const { rows, page, hasMore, loading, failed, load } =
    usePagedReports<ReportAboutMe>(getReportsAboutMe);
  const [activeAction, setActiveAction] = useState<{
    id: string;
    kind: "reply" | "fixed" | "appeal_warning" | "appeal_job";
  } | null>(null);
  const [text, setText] = useState("");
  const [actionError, setActionError] = useState("");
  const [appealSuccess, setAppealSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const noticeLabel = (k: ReportAboutMe["notices"][number]["kind"]) =>
    ({
      warning: L("Warning", "चेतावनी", "इशारा"),
      suspended: L("Account suspended", "खाता निलंबित", "खाते निलंबित"),
      job_suspended: L("Job suspended", "नौकरी निलंबित", "नोकरी निलंबित"),
      disclosure: L("Notice", "सूचना", "सूचना"),
      ask_side: L("Team question", "टीम का प्रश्न", "टीमचा प्रश्न"),
      outcome: L("Outcome", "नतीजा", "निकाल"),
    })[k];

  const openAction = (
    r: ReportAboutMe,
    kind: "reply" | "fixed" | "appeal_warning" | "appeal_job",
  ) => {
    setActiveAction((cur) =>
      cur?.id === r.id && cur.kind === kind ? null : { id: r.id, kind },
    );
    setText(kind === "reply" && r.reply?.text ? r.reply.text : "");
    setActionError("");
    setAppealSuccess(null);
  };

  const submitAboutMeAction = async (
    id: string,
    kind: "reply" | "fixed" | "appeal_warning" | "appeal_job",
  ) => {
    const trimmed = text.trim();
    const min =
      kind === "appeal_warning" || kind === "appeal_job"
        ? APPEAL_MIN_CHARS
        : kind === "reply"
          ? 5
          : 3;
    if (trimmed.length < min) {
      setActionError(
        L(
          `Write at least ${min} characters.`,
          `कम से कम ${min} अक्षर लिखें।`,
          `किमान ${min} अक्षरे लिहा.`,
        ),
      );
      return;
    }
    setSubmitting(true);
    setActionError("");
    try {
      if (kind === "reply") {
        await replyToReportAboutMe(id, trimmed);
      } else if (kind === "fixed") {
        await markReportedJobFixed(id, trimmed);
      } else {
        const res = await submitAppeal(trimmed, {
          kind: kind === "appeal_warning" ? "warning" : "job_suspension",
          reportId: id,
        });
        setAppealSuccess(
          L(
            `Appeal submitted (${res.appeal.reference}).`,
            `अपील भेज दी गई (${res.appeal.reference})।`,
            `अपील पाठवली (${res.appeal.reference}).`,
          ),
        );
      }
      setActiveAction(null);
      setText("");
      await load(1, true);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : L(
              "Could not save. Please try again.",
              "सहेजा नहीं जा सका। पुनः प्रयास करें।",
              "जतन करता आले नाही. पुन्हा प्रयत्न करा.",
            ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && rows.length === 0) return <LoadingCards count={2} />;
  if (failed && rows.length === 0)
    return (
      <ErrorPanel
        message={L(
          "Could not load reports about you.",
          "आपके बारे में रिपोर्ट लोड नहीं हो सकीं।",
          "तुमच्याबद्दलच्या तक्रारी लोड करता आल्या नाहीत.",
        )}
        onRetry={() => load(1)}
      />
    );
  if (rows.length === 0)
    return (
      <EmptyPanel
        message={L(
          "No one has reported you.",
          "किसी ने आपकी रिपोर्ट नहीं की है।",
          "कोणीही तुमची तक्रार केलेली नाही.",
        )}
        hint={L(
          "If someone reports you or one of your jobs, it will appear here.",
          "यदि कोई आपकी या आपकी किसी नौकरी की रिपोर्ट करता है, तो वह यहाँ दिखेगी।",
          "कोणी तुमची किंवा तुमच्या नोकरीची तक्रार केल्यास ती इथे दिसेल.",
        )}
      />
    );

  return (
    <>
      <p className="m-0 rounded-lg border border-[#e9eaf8] bg-white px-4 py-3 text-[13.5px] text-[#666b8f]">
        {L(
          "The person who reported you is never shown. Our team reviews each report and may contact you or take action.",
          "रिपोर्ट करने वाले का नाम कभी नहीं दिखाया जाता। हमारी टीम हर रिपोर्ट की समीक्षा करती है और आपसे संपर्क या कार्रवाई कर सकती है।",
          "तक्रार करणाऱ्याचे नाव कधीही दाखवले जात नाही. आमची टीम प्रत्येक तक्रार तपासते आणि तुमच्याशी संपर्क किंवा कारवाई करू शकते.",
        )}
      </p>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {rows.map((r) => (
          <li key={r.id} className={`${CARD} p-4 sm:p-5`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="m-0 text-[12px] font-semibold uppercase tracking-wide text-[#8f93b5]">
                  {r.subjectType === "job"
                    ? L(
                        "Your job was reported",
                        "आपकी नौकरी की रिपोर्ट हुई",
                        "तुमच्या नोकरीची तक्रार झाली",
                      )
                    : L(
                        "You were reported",
                        "आपकी रिपोर्ट की गई",
                        "तुमची तक्रार झाली",
                      )}
                </p>
                {r.subjectType === "job" && (
                  <p className="mb-0 mt-0.5 flex items-center gap-2 text-[16px] font-semibold text-[#1b1a3f]">
                    <FiFlag
                      aria-hidden="true"
                      className="shrink-0 text-[#d6203a]"
                    />
                    <span className="min-w-0 break-words">
                      {r.subjectLabel || subjectText("job")}
                      <span className="ml-2 rounded-md bg-[#f2f2fd] px-2 py-0.5 align-middle text-[12px] font-medium text-[#666b8f]">
                        {subjectText("job")}
                      </span>
                    </span>
                  </p>
                )}
                <p className="mb-0 mt-1 text-[12.5px] text-[#666b8f]">
                  {r.reference} · {fmt(r.submittedAt)}
                </p>
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold ${STATUS_TONE[r.status]}`}
              >
                {statusText(r.status, "reported")}
              </span>
            </div>

            <div className="mt-3 rounded-lg bg-[#f7f9fd] p-3">
              <p className="m-0 text-[12px] font-semibold text-[#666b8f]">
                {L("Reported for", "रिपोर्ट का कारण", "तक्रारीचे कारण")}
              </p>
              <p className="mb-0 mt-1 break-words text-[14px] leading-relaxed text-[#1b1a3f]">
                {categoryText(r.category)}
                {r.subjectLabel ? ` · ${r.subjectLabel}` : ""}
              </p>
            </div>

            {r.notices.length > 0 && (
              <ul className="mb-0 mt-3 flex list-none flex-col gap-2 p-0">
                {r.notices.map((n, i) => (
                  <li
                    key={`${n.kind}-${i}`}
                    className={`rounded-lg border px-3 py-2.5 text-[13.5px] ${NOTICE_TONE[n.kind]}`}
                  >
                    <span className="font-semibold">{noticeLabel(n.kind)}</span>
                    <span className="ml-2 text-[12px] opacity-70">
                      {fmt(n.at)}
                    </span>
                    <span className="mt-0.5 block whitespace-pre-wrap break-words">
                      {n.message}
                    </span>
                    {n.canAppeal &&
                      (n.kind === "warning" || n.kind === "job_suspended") && (
                        <button
                          type="button"
                          onClick={() =>
                            openAction(
                              r,
                              n.kind === "warning"
                                ? "appeal_warning"
                                : "appeal_job",
                            )
                          }
                          className="mt-2 cursor-pointer rounded-md border border-current/30 bg-white/80 px-2.5 py-1 text-[12px] font-semibold hover:bg-white"
                        >
                          {L(
                            "Appeal this action",
                            "इस कार्रवाई के खिलाफ अपील करें",
                            "या कारवाईविरुद्ध अपील करा",
                          )}
                        </button>
                      )}
                  </li>
                ))}
              </ul>
            )}

            {r.reply && (
              <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50/60 p-3 text-[13.5px]">
                <p className="m-0 text-[12px] font-semibold text-indigo-900">
                  {L("Your reply", "आपका जवाब", "तुमचे उत्तर")}
                  <span className="ml-2 font-normal opacity-75">
                    {fmt(r.reply.updatedAt || r.reply.createdAt)}
                  </span>
                </p>
                <p className="mb-0 mt-1 whitespace-pre-wrap break-words text-[#1b1a3f]">
                  {r.reply.text}
                </p>
              </div>
            )}

            {r.jobFixedAt && (
              <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-[13.5px]">
                <p className="m-0 text-[12px] font-semibold text-emerald-900">
                  {L(
                    "Marked job fixed",
                    "नौकरी ठीक होने की सूचना भेजी गई",
                    "नोकरी दुरुस्त केल्याचे कळवले",
                  )}
                  <span className="ml-2 font-normal opacity-75">
                    {fmt(r.jobFixedAt)}
                  </span>
                </p>
                {r.jobFixedNote && (
                  <p className="mb-0 mt-1 whitespace-pre-wrap break-words text-[#1b1a3f]">
                    {r.jobFixedNote}
                  </p>
                )}
              </div>
            )}

            {!r.isClosed && (
              <div className="mt-3 flex flex-wrap gap-2">
                {r.status === "under_review" &&
                  (!r.reply || r.reply.canEdit) && (
                    <button
                      type="button"
                      onClick={() => openAction(r, "reply")}
                      className="cursor-pointer rounded-lg border border-[#e1e2f5] bg-white px-3 py-1 text-[12.5px] font-semibold text-[#4338ca] hover:bg-[#f2f2fd]"
                    >
                      {r.reply
                        ? L(
                            "Edit reply",
                            "जवाब संपादित करें",
                            "उत्तर संपादित करा",
                          )
                        : L("Reply", "जवाब दें", "उत्तर द्या")}
                    </button>
                  )}
                {r.subjectType === "job" && (
                  <button
                    type="button"
                    onClick={() => openAction(r, "fixed")}
                    className="cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-[12.5px] font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    {L(
                      "Mark fixed",
                      "ठीक किया गया चिह्नित करें",
                      "दुरुस्त केले म्हणून नोंदवा",
                    )}
                  </button>
                )}
              </div>
            )}

            {activeAction?.id === r.id && (
              <div className="mt-3 space-y-2 rounded-lg border border-[#e1e2f5] bg-[#f7f9fd] p-3">
                <label className="block text-[12.5px] font-semibold text-[#1b1a3f]">
                  {activeAction.kind === "reply"
                    ? L(
                        "Share your side with our review team (max 1000 chars; 1 edit within 24h)",
                        "समीक्षा टीम के साथ अपना पक्ष साझा करें (अधिकतम 1000 अक्षर; 24 घंटे में 1 संपादन)",
                        "पुनरावलोकन टीमसोबत तुमची बाजू मांडा (कमाल 1000 अक्षरे; 24 तासांत 1 बदल)",
                      )
                    : activeAction.kind === "fixed"
                      ? L(
                          "Describe what you fixed on the job",
                          "नौकरी में क्या ठीक किया गया है, यह लिखें",
                          "नोकरीत काय दुरुस्त केले आहे ते लिहा",
                        )
                      : L(
                          "Explain why this action should be reversed (at least 20 characters)",
                          "बताएँ कि यह कार्रवाई क्यों वापस ली जानी चाहिए (कम से कम 20 अक्षर)",
                          "ही कारवाई का मागे घ्यावी हे स्पष्ट करा (किमान 20 अक्षरे)",
                        )}
                </label>
                <textarea
                  rows={3}
                  maxLength={
                    activeAction.kind === "appeal_warning" ||
                    activeAction.kind === "appeal_job"
                      ? APPEAL_MAX_CHARS
                      : SUBJECT_REPLY_MAX
                  }
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  className="w-full rounded-lg border border-[#e1e2f5] bg-white px-3 py-2 text-[13.5px] text-[#1b1a3f]"
                />
                {actionError && (
                  <p className="m-0 text-[12.5px] font-medium text-rose-700">
                    {actionError}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setActiveAction(null)}
                    className="cursor-pointer rounded-lg border border-[#e1e2f5] bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#666b8f]"
                  >
                    {L("Cancel", "रद्द करें", "रद्द करा")}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void submitAboutMeAction(r.id, activeAction.kind)
                    }
                    className="cursor-pointer rounded-lg border-0 bg-[#4338ca] px-3.5 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-60"
                  >
                    {submitting
                      ? L("Saving…", "सहेजा जा रहा है…", "जतन करत आहे…")
                      : L("Submit", "सबमिट करें", "सबमिट करा")}
                  </button>
                </div>
              </div>
            )}
            {appealSuccess && (
              <p className="mb-0 mt-2 text-[12.5px] font-medium text-emerald-700">
                {appealSuccess}
              </p>
            )}
          </li>
        ))}
      </ul>
      <LoadMore
        show={hasMore}
        loading={loading}
        onClick={() => void load(page + 1)}
        label={L("Load more", "और देखें", "अधिक पहा")}
      />
    </>
  );
}

/** "My reports": reports I filed, and reports filed about me. Opens on the right tab from a notification. */
export default function MyReports() {
  const { L } = useL();
  const [tab, setTab] = useState<Tab>("filed");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "about-me")
      setTab("about-me");
  }, []);

  const tabs: { key: Tab; label: string }[] = [
    {
      key: "filed",
      label: L("Reports I filed", "मेरी दर्ज रिपोर्ट", "मी केलेल्या तक्रारी"),
    },
    {
      key: "about-me",
      label: L(
        "Reports about me",
        "मेरे बारे में रिपोर्ट",
        "माझ्याबद्दलच्या तक्रारी",
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-[900px] space-y-6 px-4 py-7 sm:px-6 lg:px-8">
      <PageHeader
        title={L("My reports", "मेरी रिपोर्ट", "माझ्या तक्रारी")}
        subtitle={L(
          "Reports you filed, and reports others filed about you.",
          "आपकी दर्ज रिपोर्ट और आपके बारे में दूसरों की रिपोर्ट।",
          "तुम्ही केलेल्या आणि तुमच्याबद्दल इतरांनी केलेल्या तक्रारी.",
        )}
      />
      <div role="tablist" className="flex gap-2 border-b border-[#e9eaf8]">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px cursor-pointer border-0 border-b-2 bg-transparent px-4 py-2.5 text-[14px] font-semibold ${
              tab === t.key
                ? "border-[#4338ca] text-[#4338ca]"
                : "border-transparent text-[#666b8f] hover:text-[#1b1a3f]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "filed" ? <FiledReports /> : <ReportsAboutMe />}
    </div>
  );
}
