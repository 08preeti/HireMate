"use client";

import { useMemo, useState } from "react";
import {
  FiCalendar,
  FiCheckCircle,
  FiClock,
  FiCreditCard,
  FiMapPin,
  FiUser,
  FiXCircle,
} from "react-icons/fi";
import TranslatedText from "@/components/ui/TranslatedText";
import {
  EmptyPanel,
  ErrorPanel,
  LoadingCards,
  PageContainer,
  PageHeader,
  Stars,
} from "@/components/worker/WorkerUi";
import { useL } from "@/hooks/useL";
import { paymentMethodLabel } from "@/i18n/formatters";
import {
  byLatest,
  completedAtOf,
  eventAt,
  inr,
  isCompleted,
  jobLocationOf,
  jobTitleOf,
  salaryOf,
  statusLabel,
  workDateOf,
} from "@/lib/workerApplications";
import type { Application } from "@/types";
import ApplicationDetailsModal from "./applications/ApplicationDetailsModal";
import { useWorkerApplications } from "./useApplicationActions";

type Filter = "all" | "completed" | "cancelled";

const wasHired = (a: Application) => !!eventAt(a, "confirmed");
const isEndedAfterHire = (a: Application) =>
  (a.status === "cancelled" || a.status === "withdrawn") && wasHired(a);

export default function WorkHistory() {
  const { L, language } = useL();
  const state = useWorkerApplications();
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Application | null>(null);
  const records = useMemo(
    () =>
      state.apps
        .filter((a) => isCompleted(a) || isEndedAfterHire(a))
        .sort(byLatest),
    [state.apps],
  );
  const visible = records.filter((a) =>
    filter === "all"
      ? true
      : filter === "completed"
        ? isCompleted(a)
        : !isCompleted(a),
  );
  const openApp = open
    ? (state.apps.find((a) => a._id === open._id) ?? open)
    : null;
  const locale =
    language === "hi" ? "hi-IN" : language === "mr" ? "mr-IN" : "en-GB";

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: L("All", "सभी", "सर्व") },
    { key: "completed", label: L("Completed", "पूर्ण", "पूर्ण") },
    { key: "cancelled", label: L("Cancelled", "रद्द", "रद्द") },
  ];

  return (
    <PageContainer>
      <PageHeader
        title={L("Work History", "कार्य इतिहास", "कामाचा इतिहास")}
        subtitle={L(
          "Work you have finished or that was cancelled, with payment and reviews.",
          "आपका पूरा या रद्द हुआ काम, भुगतान और समीक्षा।",
          "तुमचे पूर्ण किंवा रद्द झालेले काम, पेमेंट आणि पुनरावलोकन.",
        )}
      />
      {state.loading ? (
        <LoadingCards count={2} />
      ) : state.error ? (
        <ErrorPanel
          message={L(
            "Could not load your work history.",
            "कार्य इतिहास लोड नहीं हो सका।",
            "कामाचा इतिहास लोड करता आला नाही.",
          )}
          onRetry={state.reload}
        />
      ) : records.length === 0 ? (
        <EmptyPanel
          message={L(
            "No completed jobs yet.",
            "अभी तक कोई काम पूरा नहीं हुआ।",
            "अजून कोणतेही काम पूर्ण झालेले नाही.",
          )}
          hint={L(
            "Finished jobs and their reviews will appear here.",
            "पूरे किए काम और उनकी समीक्षा यहाँ दिखेगी।",
            "पूर्ण झालेली कामे आणि त्यांचे पुनरावलोकन येथे दिसेल.",
          )}
          actionHref="/active-work"
          actionLabel={L(
            "Go to active work",
            "सक्रिय काम देखें",
            "सक्रिय कामे पहा",
          )}
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-2" role="tablist">
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={`cursor-pointer rounded-full border px-4 py-2 text-[13.5px] font-medium transition-colors ${filter === f.key ? "border-[var(--w-accent)] bg-[image:var(--w-btn-primary)] text-white shadow-[var(--w-btn-shadow)]" : "hm-worker-glass-subtle text-[var(--w-text-secondary)] hover:bg-[var(--w-surface-hover)]"}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {visible.length === 0 ? (
            <div className="hm-worker-glass rounded-2xl border-dashed border-[var(--w-border-dashed)] px-6 py-10 text-center text-[14.5px] text-[var(--w-text-muted)]">
              {L(
                "No records in this group.",
                "इस समूह में कोई रिकॉर्ड नहीं।",
                "या गटात कोणतीही नोंद नाही.",
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {visible.map((a) => {
                const done = isCompleted(a);
                const finishedAt = completedAtOf(a);
                return (
                  <article
                    key={a._id}
                    className="hm-worker-glass rounded-2xl p-5 sm:p-6 transition-colors hover:border-[var(--w-border-strong)]"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="m-0 text-[19px] font-semibold text-[var(--w-text)]">
                          {jobTitleOf(a, language)}
                        </h3>
                        <span
                          className={`mt-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-medium ${done ? "border-[var(--w-success-border)] bg-[var(--w-success-bg)] text-[var(--w-success-text)]" : "border-[var(--w-border)] bg-[var(--w-surface-subtle)] text-[var(--w-text-muted)]"}`}
                        >
                          {done ? (
                            <FiCheckCircle size={13} aria-hidden="true" />
                          ) : (
                            <FiXCircle size={13} aria-hidden="true" />
                          )}{" "}
                          {statusLabel(a, L)}
                        </span>
                      </div>
                      <div className="text-right">
                        <div className="text-[24px] font-bold leading-none text-[var(--w-text)]">
                          {inr(salaryOf(a))}
                        </div>
                        {a.job?.paymentMethod && (
                          <div className="mt-1.5 text-[12.5px] text-[var(--w-text-muted)]">
                            {paymentMethodLabel(a.job.paymentMethod, language)}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 grid gap-x-6 gap-y-2 text-[14px] text-[var(--w-text-secondary)] sm:grid-cols-2">
                      <div className="flex items-center gap-2">
                        <FiUser
                          size={15}
                          className="shrink-0 text-[var(--w-text-muted)]"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {a.job?.companyName || "—"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <FiMapPin
                          size={15}
                          className="shrink-0 text-[#e11d48]"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {jobLocationOf(a, language) || "—"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <FiCalendar
                          size={15}
                          className="shrink-0 text-[var(--w-text-muted)]"
                          aria-hidden="true"
                        />
                        <span>
                          {L("Work date", "काम की तिथि", "कामाची तारीख")}:{" "}
                          {workDateOf(a, language) || "—"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <FiCreditCard
                          size={15}
                          className="shrink-0 text-[var(--w-text-muted)]"
                          aria-hidden="true"
                        />
                        <span>
                          {L("Payment", "भुगतान", "पेमेंट")}: {inr(salaryOf(a))}
                        </span>
                      </div>
                      {done && finishedAt && (
                        <div className="flex items-center gap-2">
                          <FiClock
                            size={15}
                            className="shrink-0 text-[var(--w-text-muted)]"
                            aria-hidden="true"
                          />
                          <span>
                            {L("Completed", "पूरा हुआ", "पूर्ण झाले")}:{" "}
                            {new Date(finishedAt).toLocaleString(locale, {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      )}
                    </div>

                    {done ? (
                      <div className="hm-worker-glass-subtle mt-4 rounded-xl px-5 py-4">
                        <div className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-[var(--w-text-muted)]">
                          {L(
                            "Rating you received",
                            "आपको मिली रेटिंग",
                            "तुम्हाला मिळालेले रेटिंग",
                          )}
                        </div>
                        {(a.rating ?? 0) > 0 ? (
                          <>
                            <Stars value={a.rating!} size={18} />
                            {a.review && (
                              <p className="m-0 mt-1.5 text-[14px] italic text-[var(--w-text-secondary)]">
                                &ldquo;
                                <TranslatedText text={a.review} />
                                &rdquo;
                              </p>
                            )}
                          </>
                        ) : (
                          <span className="text-[13.5px] text-[var(--w-text-dim)]">
                            {L(
                              "Not rated yet",
                              "अभी रेटिंग नहीं",
                              "अजून रेटिंग नाही",
                            )}
                          </span>
                        )}
                      </div>
                    ) : (
                      a.cancellationReason && (
                        <p className="m-0 mt-4 rounded-xl border border-[var(--w-border)] bg-[var(--w-surface-subtle)] px-5 py-3 text-[14px] text-[var(--w-text-secondary)]">
                          {L("Reason", "कारण", "कारण")}: {a.cancellationReason}
                        </p>
                      )
                    )}

                    <div className="mt-4 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setOpen(a)}
                        className="hm-worker-glass-subtle cursor-pointer rounded-lg px-4 py-2.5 text-[14px] font-medium text-[var(--w-text)] hover:bg-[var(--w-surface-hover)]"
                      >
                        {L("View details", "विवरण देखें", "तपशील पहा")}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
      <ApplicationDetailsModal app={openApp} onClose={() => setOpen(null)} />
      {state.dialog}
    </PageContainer>
  );
}
