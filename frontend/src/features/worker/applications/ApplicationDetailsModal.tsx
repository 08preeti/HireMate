"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { FiX } from "react-icons/fi";
import ApplicationTimeline from "@/components/ui/ApplicationTimeline";
import TranslatedText from "@/components/ui/TranslatedText";
import { Stars } from "@/components/worker/WorkerUi";
import { useL } from "@/hooks/useL";
import { paymentMethodLabel } from "@/i18n/formatters";
import {
  GROUP_STYLE,
  completedAtOf,
  dateOf,
  groupOf,
  inr,
  jobLocationOf,
  jobTitleOf,
  offerDateOf,
  salaryOf,
  scheduleOf,
  statusLabel,
  timelineLabel,
  timelineOf,
  workDateOf,
} from "@/lib/workerApplications";
import type { Application } from "@/types";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-[var(--w-divider)] py-2.5 text-[14px] last:border-b-0">
      <dt className="text-[var(--w-text-muted)]">{label}</dt>
      <dd className="m-0 max-w-[65%] text-right font-medium text-[var(--w-text)]">
        {children}
      </dd>
    </div>
  );
}

export default function ApplicationDetailsModal({
  app,
  onClose,
}: {
  app: Application | null;
  onClose: () => void;
}) {
  const { L, language } = useL();

  useEffect(() => {
    if (!app) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [app, onClose]);

  if (!app) return null;
  const style = GROUP_STYLE[groupOf(app)];
  const job = app.job;
  const available = job?.availablePositions;
  const total = job?.vacancies;
  const description = job?.description?.[language] || job?.description?.en;
  const offerDate = offerDateOf(app);

  return (
    <div
      className="fixed inset-0 z-[9997] flex items-end justify-center bg-[rgba(27,26,63,0.5)] sm:items-center sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-detail-title"
        onClick={(e) => e.stopPropagation()}
        className="hm-worker-glass-strong max-h-[90vh] w-full max-w-[520px] overflow-y-auto rounded-t-2xl p-6 text-[var(--w-text)] shadow-[0_14px_40px_rgba(0,0,0,0.35)] sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="app-detail-title"
              className="m-0 text-[20px] font-bold text-[var(--w-text)]"
            >
              {jobTitleOf(app, language)}
            </h2>
            <span
              className={`mt-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-medium ${style.badge}`}
            >
              <span className={`h-2 w-2 rounded-full ${style.dot}`} />
              {statusLabel(app, L)}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={L("Close", "बंद करें", "बंद करा")}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--w-border)] bg-[var(--w-surface-subtle)] text-[var(--w-text)] hover:bg-[var(--w-surface-hover)]"
          >
            <FiX size={18} aria-hidden="true" />
          </button>
        </div>

        <dl className="mb-0 mt-4">
          <Row label={L("Employer", "नियोक्ता", "मालक")}>
            {job?.companyName || "—"}
          </Row>
          {job?.contactInfo && (
            <Row label={L("Employer phone", "नियोक्ता फ़ोन", "मालक फोन")}>
              <a
                href={`tel:${job.contactInfo}`}
                className="text-[var(--w-accent-text)] no-underline"
              >
                {job.contactInfo}
              </a>
            </Row>
          )}
          {description && (
            <Row label={L("Job description", "काम का विवरण", "कामाचे वर्णन")}>
              {description}
            </Row>
          )}
          <Row label={L("Location", "स्थान", "ठिकाण")}>
            {jobLocationOf(app, language) || "—"}
          </Row>
          <Row label={L("Payment", "भुगतान", "पेमेंट")}>
            {inr(salaryOf(app))}
            {job?.paymentMethod
              ? ` • ${paymentMethodLabel(job.paymentMethod, language)}`
              : ""}
          </Row>
          {workDateOf(app, language) && (
            <Row label={L("Work date", "काम की तिथि", "कामाची तारीख")}>
              {workDateOf(app, language)}
            </Row>
          )}
          {scheduleOf(app) && (
            <Row label={L("Work schedule", "काम का समय", "कामाची वेळ")}>
              {scheduleOf(app)}
            </Row>
          )}
          {completedAtOf(app) && (
            <Row
              label={L(
                "Completed on",
                "पूरा होने की तिथि",
                "पूर्ण झाल्याची तारीख",
              )}
            >
              {new Date(completedAtOf(app)!).toLocaleString(
                language === "hi"
                  ? "hi-IN"
                  : language === "mr"
                    ? "mr-IN"
                    : "en-GB",
                {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                },
              )}
            </Row>
          )}
          {app.cancellationReason && (
            <Row
              label={L(
                "Cancellation reason",
                "रद्द करने का कारण",
                "रद्द करण्याचे कारण",
              )}
            >
              {app.cancellationReason}
            </Row>
          )}
          {app.completionRejection?.reason &&
            app.status === "arrived" &&
            !app.completionRequestedAt && (
              <Row
                label={L(
                  "Employer did not accept completion",
                  "नियोक्ता ने पूरा होना स्वीकार नहीं किया",
                  "मालकाने पूर्णत्व स्वीकारले नाही",
                )}
              >
                {app.completionRejection.reason}
              </Row>
            )}
          {offerDate && (
            <Row label={L("Offer received", "ऑफर मिली", "ऑफर मिळाली")}>
              {dateOf(offerDate, language)}
            </Row>
          )}
          {typeof total === "number" && (
            <Row label={L("Vacancies", "रिक्तियां", "जागा")}>
              {available ?? total} / {total}{" "}
              {L("available", "उपलब्ध", "उपलब्ध")}
            </Row>
          )}
          <Row label={L("Applied on", "आवेदन तिथि", "अर्जाची तारीख")}>
            {dateOf(app.createdAt, language) || "—"}
          </Row>
          <Row label={L("Last updated", "अंतिम अपडेट", "शेवटचा बदल")}>
            {dateOf(app.updatedAt, language) || "—"}
          </Row>
          {app.message && (
            <Row label={L("Your message", "आपका संदेश", "तुमचा संदेश")}>
              {app.message}
            </Row>
          )}
          {(app.rating ?? 0) > 0 && (
            <Row
              label={L(
                "Rating you received",
                "आपको मिली रेटिंग",
                "तुम्हाला मिळालेले रेटिंग",
              )}
            >
              <Stars value={app.rating!} />
            </Row>
          )}
          {app.review && (
            <Row
              label={L(
                "Review you received",
                "आपको मिली समीक्षा",
                "तुम्हाला मिळालेले पुनरावलोकन",
              )}
            >
              <TranslatedText text={app.review} />
            </Row>
          )}
        </dl>

        <h3 className="mb-3 mt-5 text-[12.5px] font-bold uppercase tracking-wider text-[var(--w-text-muted)]">
          {L("Application timeline", "आवेदन की समयरेखा", "अर्जाची टाइमलाइन")}
        </h3>
        <ApplicationTimeline
          locale={
            language === "hi" ? "hi-IN" : language === "mr" ? "mr-IN" : "en-GB"
          }
          rows={timelineOf(app).map((t, i) => ({
            key: `${t.event}-${i}`,
            label: `${timelineLabel(t.event, L)}${t.note ? `: ${t.note}` : ""}`,
            at: t.at,
            tone: t.event,
          }))}
        />

        {!job?.contactInfo && (app.status ?? "pending") === "pending" && (
          <p className="mb-0 mt-3 text-[12.5px] text-[var(--w-text-muted)]">
            {L(
              "The employer's phone number is shown once they accept your application.",
              "नियोक्ता के स्वीकार करने पर उनका फ़ोन नंबर दिखेगा।",
              "मालकाने स्वीकारल्यावर त्यांचा फोन नंबर दिसेल.",
            )}
          </p>
        )}

        {job?._id && (
          <Link
            href={`/jobs/${job._id}`}
            className="hm-worker-btn-primary mt-5 block rounded-xl py-3 text-center text-[14px] font-semibold text-white no-underline transition-all"
          >
            {L("Open job page", "काम का पेज खोलें", "कामाचे पान उघडा")}
          </Link>
        )}
      </div>
    </div>
  );
}
