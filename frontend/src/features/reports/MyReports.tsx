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
  getMyReport,
  getMyReports,
  getReportsAboutMe,
  type MyReport,
  type MyReportStatus,
  type ReportAboutMe,
} from "@/services/reports";

const STATUS_TONE: Record<MyReportStatus, string> = {
  open: "bg-blue-50 text-blue-700 border-blue-200",
  under_review: "bg-amber-50 text-amber-700 border-amber-200",
  resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-slate-100 text-slate-600 border-slate-200",
};

const NOTICE_TONE: Record<ReportAboutMe["notices"][number]["kind"], string> = {
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  suspended: "border-rose-200 bg-rose-50 text-rose-900",
  job_suspended: "border-rose-200 bg-rose-50 text-rose-900",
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
        className="cursor-pointer rounded-xl border border-[#d6deec] bg-white px-5 py-2.5 text-[14px] font-semibold text-[#0b1b3d] hover:bg-[#f3f6fb] disabled:opacity-60"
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
                  <p className="m-0 text-[12px] font-semibold uppercase tracking-wide text-[#8a96ae]">
                    {L(
                      "You reported",
                      "आपने रिपोर्ट किया",
                      "तुम्ही तक्रार केली",
                    )}
                  </p>
                  <p className="mb-0 mt-0.5 flex items-center gap-2 text-[16px] font-semibold text-[#0b1b3d]">
                    <FiFlag
                      aria-hidden="true"
                      className="shrink-0 text-[#d6203a]"
                    />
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
                <span
                  className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold ${STATUS_TONE[r.status]}`}
                >
                  {statusText(r.status)}
                </span>
              </div>

              <div className="mt-3 rounded-lg bg-[#f7f9fd] p-3">
                <p className="m-0 text-[12px] font-semibold text-[#5b6a88]">
                  {L("Reason", "कारण", "कारण")}
                </p>
                <p className="mb-0 mt-1 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#0b1b3d]">
                  {r.description}
                </p>
              </div>

              <button
                type="button"
                onClick={() => void toggle(r.id)}
                aria-expanded={isOpen}
                className="mt-3 inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-[13.5px] font-semibold text-[#1a4fc4] hover:underline"
              >
                {isOpen ? (
                  <FiChevronUp aria-hidden="true" />
                ) : (
                  <FiChevronDown aria-hidden="true" />
                )}
                {L("Updates", "अपडेट", "अपडेट")}
              </button>

              {isOpen && (
                <ol className="mb-0 mt-3 space-y-3 border-l-2 border-[#e6ecf5] pl-4">
                  {!detail ? (
                    <li className="text-[13.5px] text-[#5b6a88]">
                      {L("Loading…", "लोड हो रहा है…", "लोड होत आहे…")}
                    </li>
                  ) : (
                    (detail.updates ?? []).map((u, i) => (
                      <li
                        key={`${u.status}-${i}`}
                        className="text-[13.5px] text-[#0b1b3d]"
                      >
                        <span className="font-medium">
                          {updateText(u.status, u.label)}
                        </span>
                        <span className="block text-[12px] text-[#5b6a88]">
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

  const noticeLabel = (k: ReportAboutMe["notices"][number]["kind"]) =>
    ({
      warning: L("Warning", "चेतावनी", "इशारा"),
      suspended: L("Account suspended", "खाता निलंबित", "खाते निलंबित"),
      job_suspended: L("Job suspended", "नौकरी निलंबित", "नोकरी निलंबित"),
      outcome: L("Outcome", "नतीजा", "निकाल"),
    })[k];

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
      <p className="m-0 rounded-lg border border-[#e6ecf5] bg-white px-4 py-3 text-[13.5px] text-[#5b6a88]">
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
                <p className="m-0 text-[12px] font-semibold uppercase tracking-wide text-[#8a96ae]">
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
                  <p className="mb-0 mt-0.5 flex items-center gap-2 text-[16px] font-semibold text-[#0b1b3d]">
                    <FiFlag
                      aria-hidden="true"
                      className="shrink-0 text-[#d6203a]"
                    />
                    <span className="min-w-0 break-words">
                      {r.subjectLabel || subjectText("job")}
                      <span className="ml-2 rounded-md bg-[#f3f6fb] px-2 py-0.5 align-middle text-[12px] font-medium text-[#5b6a88]">
                        {subjectText("job")}
                      </span>
                    </span>
                  </p>
                )}
                <p className="mb-0 mt-1 text-[12.5px] text-[#5b6a88]">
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
              <p className="m-0 text-[12px] font-semibold text-[#5b6a88]">
                {L("Reported for", "रिपोर्ट का कारण", "तक्रारीचे कारण")}
              </p>
              <p className="mb-0 mt-1 break-words text-[14px] leading-relaxed text-[#0b1b3d]">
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
                  </li>
                ))}
              </ul>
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
      <div role="tablist" className="flex gap-2 border-b border-[#e6ecf5]">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px cursor-pointer border-0 border-b-2 bg-transparent px-4 py-2.5 text-[14px] font-semibold ${
              tab === t.key
                ? "border-[#1a4fc4] text-[#1a4fc4]"
                : "border-transparent text-[#5b6a88] hover:text-[#0b1b3d]"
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
