"use client";

import Link from "next/link";
import { FiCalendar, FiCreditCard, FiMapPin, FiUser } from "react-icons/fi";
import { useL } from "@/hooks/useL";
import { paymentMethodLabel } from "@/i18n/formatters";
import {
  GROUP_STYLE,
  canWithdraw,
  dateOf,
  groupOf,
  inr,
  isCompleted,
  jobLocationOf,
  jobTitleOf,
  salaryOf,
  statusLabel,
} from "@/lib/workerApplications";
import type { WorkerApplications } from "../useApplicationActions";
import type { Application } from "@/types";

interface Props {
  app: Application;
  actions: Pick<
    WorkerApplications,
    "busyId" | "withdraw" | "confirmOffer" | "rejectOffer"
  >;
  onOpen: (a: Application) => void;
}

export default function ApplicationCard({ app, actions, onOpen }: Props) {
  const { L, language } = useL();
  const group = groupOf(app);
  const style = GROUP_STYLE[group];
  const busy = actions.busyId === app._id;
  const title = jobTitleOf(app, language);
  const location = jobLocationOf(app, language);
  const employer = app.job?.companyName;
  const method = app.job?.paymentMethod;

  return (
    <article
      id={`app-${app._id}`}
      className="hm-worker-glass overflow-hidden rounded-2xl transition-colors hover:border-[var(--w-border-strong)]"
    >
      <div className={`h-[4px] w-full ${style.bar}`} />
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="m-0 text-[19px] font-semibold text-[var(--w-text)]">
              {title || L("Job removed", "काम हटाया गया", "काम काढले")}
            </h3>
            <span
              className={`mt-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-medium ${style.badge}`}
            >
              <span className={`h-2 w-2 rounded-full ${style.dot}`} />
              {statusLabel(app, L)}
            </span>
          </div>
          <div className="text-right">
            <div className="text-[24px] font-bold leading-none text-[var(--w-text)]">
              {inr(salaryOf(app))}
            </div>
            {method && (
              <div className="mt-1.5 text-[12.5px] text-[var(--w-text-muted)]">
                {paymentMethodLabel(method, language)}
              </div>
            )}
          </div>
        </div>

        <dl className="mb-0 mt-4 grid gap-x-6 gap-y-2 text-[14px] text-[var(--w-text-secondary)] sm:grid-cols-2">
          <div className="flex items-center gap-2">
            <FiUser
              size={15}
              className="shrink-0 text-[var(--w-text-muted)]"
              aria-hidden="true"
            />
            <dt className="sr-only">{L("Employer", "नियोक्ता", "मालक")}</dt>
            <dd className="m-0 truncate">{employer || "—"}</dd>
          </div>
          <div className="flex items-center gap-2">
            <FiMapPin
              size={15}
              className="shrink-0 text-[#e11d48]"
              aria-hidden="true"
            />
            <dt className="sr-only">{L("Location", "स्थान", "ठिकाण")}</dt>
            <dd className="m-0 truncate">{location || "—"}</dd>
          </div>
          <div className="flex items-center gap-2">
            <FiCreditCard
              size={15}
              className="shrink-0 text-[var(--w-text-muted)]"
              aria-hidden="true"
            />
            <dt className="sr-only">{L("Payment", "भुगतान", "पेमेंट")}</dt>
            <dd className="m-0">
              {inr(salaryOf(app))}
              {method ? ` • ${paymentMethodLabel(method, language)}` : ""}
            </dd>
          </div>
          <div className="flex items-center gap-2">
            <FiCalendar
              size={15}
              className="shrink-0 text-[var(--w-text-muted)]"
              aria-hidden="true"
            />
            <dt className="sr-only">
              {L("Applied on", "आवेदन तिथि", "अर्जाची तारीख")}
            </dt>
            <dd className="m-0">
              {L("Applied", "आवेदन", "अर्ज")}{" "}
              {dateOf(app.createdAt, language) || "—"}
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-[var(--w-divider)] pt-4">
          {canWithdraw(app) && group !== "offers" && (
            <button
              type="button"
              onClick={() => actions.withdraw(app)}
              disabled={busy}
              className="cursor-pointer bg-transparent px-2 py-2 text-[14px] font-medium text-[var(--w-text-secondary)] hover:text-[var(--w-danger-text)] disabled:opacity-50"
            >
              {L("Withdraw", "वापस लें", "मागे घ्या")}
            </button>
          )}
          {group === "offers" && (
            <>
              <button
                type="button"
                onClick={() => actions.rejectOffer(app)}
                disabled={busy}
                className="cursor-pointer rounded-lg border border-[var(--w-danger-border)] bg-[var(--w-danger-bg)] px-4 py-2.5 text-[14px] font-semibold text-[var(--w-danger-text)] hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {L("Reject offer", "ऑफर अस्वीकार करें", "ऑफर नाकारा")}
              </button>
              <button
                type="button"
                onClick={() => actions.confirmOffer(app)}
                disabled={busy}
                className="cursor-pointer rounded-lg bg-[#059669] px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {L("Confirm offer", "ऑफर पक्का करें", "ऑफर निश्चित करा")}
              </button>
            </>
          )}
          {app.job?._id && !isCompleted(app) && (
            <Link
              href={`/jobs/${app.job._id}`}
              className="hm-worker-glass-subtle rounded-lg px-4 py-2.5 text-[14px] font-medium text-[var(--w-text)] no-underline hover:bg-[var(--w-surface-hover)]"
            >
              {L("View job", "काम देखें", "काम पहा")}
            </Link>
          )}
          <button
            type="button"
            onClick={() => onOpen(app)}
            className="hm-worker-btn-primary cursor-pointer rounded-xl px-4 py-2.5 text-[14px] font-semibold text-white transition-all"
          >
            {L("View details", "विवरण देखें", "तपशील पहा")}
          </button>
        </div>
      </div>
    </article>
  );
}
