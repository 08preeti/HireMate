"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FiChevronDown, FiChevronUp, FiFlag } from "react-icons/fi";
import { CARD, EmptyPanel, ErrorPanel, LoadingCards, PageHeader } from "@/components/worker/WorkerUi";
import { NOTIFICATION_EVENT } from "@/lib/notificationEvents";
import { useL } from "@/hooks/useL";
import { getMyReport, getMyReports, type MyReport, type MyReportStatus } from "@/services/reports";

const STATUS_TONE: Record<MyReportStatus, string> = {
  open: "bg-blue-50 text-blue-700 border-blue-200",
  under_review: "bg-amber-50 text-amber-700 border-amber-200",
  resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-slate-100 text-slate-600 border-slate-200",
};

const LOCALE = { en: "en-IN", hi: "hi-IN", mr: "mr-IN" } as const;

/** "My reports": every report this worker or employer filed, with its status and update history. */
export default function MyReports() {
  const { L, language } = useL();
  const [reports, setReports] = useState<MyReport[]>([]);
  const [openCount, setOpenCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, MyReport>>({});
  const seq = useRef(0);

  const statusText = (s: MyReportStatus) =>
    ({
      open: L("Submitted", "भेजी गई", "पाठवली"),
      under_review: L("Under review", "समीक्षा में", "पुनरावलोकनात"),
      resolved: L("Resolved", "सुलझाई गई", "निकाली"),
      rejected: L("Closed", "बंद", "बंद"),
    })[s];

  const subjectText = (t: string) =>
    ({
      job: L("Job", "नौकरी", "नोकरी"),
      worker: L("Worker", "कामगार", "कामगार"),
      employer: L("Employer", "नियोक्ता", "मालक"),
      application: L("Application", "आवेदन", "अर्ज"),
    })[t] ?? t;

  const updateText = (status: MyReportStatus, fallback: string) =>
    ({
      open: L("Report submitted", "रिपोर्ट भेजी गई", "तक्रार पाठवली"),
      under_review: L("Our team started reviewing your report", "हमारी टीम ने आपकी रिपोर्ट की समीक्षा शुरू की", "आमच्या टीमने तुमच्या तक्रारीचे पुनरावलोकन सुरू केले"),
      resolved: L("Your report was reviewed and resolved", "आपकी रिपोर्ट की समीक्षा हुई और उसका समाधान हुआ", "तुमच्या तक्रारीचे पुनरावलोकन होऊन निराकरण झाले"),
      rejected: L("Your report was reviewed and closed with no action", "आपकी रिपोर्ट की समीक्षा हुई और बिना कार्रवाई के बंद की गई", "तुमच्या तक्रारीचे पुनरावलोकन होऊन कारवाईशिवाय बंद केली"),
    })[status] ?? fallback;

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString(LOCALE[language] ?? "en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

  const load = useCallback(async (nextPage: number, quiet = false) => {
    const mine = ++seq.current;
    if (!quiet) setLoading(true);
    setFailed(false);
    try {
      const data = await getMyReports(nextPage);
      if (mine !== seq.current) return;
      setReports((prev) =>
        nextPage === 1 ? data.reports : [...prev, ...data.reports.filter((r) => !prev.some((x) => x.id === r.id))],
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

  // A report update arrives as a live notification: refresh the list and any open timeline.
  useEffect(() => {
    const onNotification = () => {
      void load(1, true);
      setDetails({});
    };
    window.addEventListener(NOTIFICATION_EVENT, onNotification);
    return () => window.removeEventListener(NOTIFICATION_EVENT, onNotification);
  }, [load]);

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

  return (
    <div className="mx-auto max-w-[900px] space-y-6 px-4 py-7 sm:px-6 lg:px-8">
      <PageHeader
        title={L("My reports", "मेरी रिपोर्ट", "माझ्या तक्रारी")}
        subtitle={
          openCount > 0
            ? L(`${openCount} still being reviewed`, `${openCount} की समीक्षा जारी है`, `${openCount} चे पुनरावलोकन सुरू आहे`)
            : L("Reports you filed and what happened to them.", "आपकी दर्ज की गई रिपोर्ट और उनका नतीजा।", "तुम्ही केलेल्या तक्रारी आणि त्यांचा निकाल.")
        }
      />

      {loading && reports.length === 0 ? (
        <LoadingCards count={3} />
      ) : failed && reports.length === 0 ? (
        <ErrorPanel message={L("Could not load your reports.", "आपकी रिपोर्ट लोड नहीं हो सकीं।", "तुमच्या तक्रारी लोड करता आल्या नाहीत.")} onRetry={() => load(1)} />
      ) : reports.length === 0 ? (
        <EmptyPanel
          message={L("You have not filed any reports.", "आपने कोई रिपोर्ट दर्ज नहीं की है।", "तुम्ही कोणतीही तक्रार केलेली नाही.")}
          hint={L("If something looks wrong on a job or profile, use the Report option there.", "किसी नौकरी या प्रोफ़ाइल में कुछ गलत लगे तो वहाँ रिपोर्ट विकल्प का उपयोग करें।", "एखाद्या नोकरीत किंवा प्रोफाइलमध्ये काही चुकीचे वाटल्यास तिथला रिपोर्ट पर्याय वापरा.")}
        />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {reports.map((r) => {
            const isOpen = expanded === r.id;
            const detail = details[r.id];
            return (
              <li key={r.id} className={`${CARD} p-4 sm:p-5`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="m-0 text-[12px] font-semibold uppercase tracking-wide text-[#8a96ae]">
                      {L("You reported", "आपने रिपोर्ट किया", "तुम्ही तक्रार केली")}
                    </p>
                    <p className="mb-0 mt-0.5 flex items-center gap-2 text-[16px] font-semibold text-[#0b1b3d]">
                      <FiFlag aria-hidden="true" className="shrink-0 text-[#d6203a]" />
                      <span className="min-w-0 break-words">
                        {r.subjectLabel || subjectText(r.subjectType)}
                        <span className="ml-2 rounded-md bg-[#f3f6fb] px-2 py-0.5 align-middle text-[12px] font-medium text-[#5b6a88]">
                          {subjectText(r.subjectType)}
                        </span>
                      </span>
                    </p>
                    <p className="mb-0 mt-1 text-[12.5px] text-[#5b6a88]">
                      {r.reference} · {fmt(r.submittedAt)}
                    </p>
                  </div>
                  <span className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold ${STATUS_TONE[r.status]}`}>
                    {statusText(r.status)}
                  </span>
                </div>

                <div className="mt-3 rounded-lg bg-[#f7f9fd] p-3">
                  <p className="m-0 text-[12px] font-semibold text-[#5b6a88]">{L("Reason", "कारण", "कारण")}</p>
                  <p className="mb-0 mt-1 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#0b1b3d]">{r.description}</p>
                </div>

                <button
                  type="button"
                  onClick={() => void toggle(r.id)}
                  aria-expanded={isOpen}
                  className="mt-3 inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-[13.5px] font-semibold text-[#1a4fc4] hover:underline"
                >
                  {isOpen ? <FiChevronUp aria-hidden="true" /> : <FiChevronDown aria-hidden="true" />}
                  {L("Updates", "अपडेट", "अपडेट")}
                </button>

                {isOpen && (
                  <ol className="mb-0 mt-3 space-y-3 border-l-2 border-[#e6ecf5] pl-4">
                    {!detail ? (
                      <li className="text-[13.5px] text-[#5b6a88]">{L("Loading…", "लोड हो रहा है…", "लोड होत आहे…")}</li>
                    ) : (
                      (detail.updates ?? []).map((u, i) => (
                        <li key={`${u.status}-${i}`} className="text-[13.5px] text-[#0b1b3d]">
                          <span className="font-medium">{updateText(u.status, u.label)}</span>
                          <span className="block text-[12px] text-[#5b6a88]">{fmt(u.at)}</span>
                        </li>
                      ))
                    )}
                  </ol>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {hasMore && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => void load(page + 1)}
            disabled={loading}
            className="cursor-pointer rounded-xl border border-[#d6deec] bg-white px-5 py-2.5 text-[14px] font-semibold text-[#0b1b3d] hover:bg-[#f3f6fb] disabled:opacity-60"
          >
            {L("Load more", "और देखें", "अधिक पहा")}
          </button>
        </div>
      )}
    </div>
  );
}
