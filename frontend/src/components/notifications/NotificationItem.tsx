"use client";

import type { ReactNode } from "react";
import {
  FiAlertCircle,
  FiBriefcase,
  FiCheckCircle,
  FiMapPin,
  FiNavigation,
  FiSend,
  FiStar,
  FiUserPlus,
  FiX,
  FiXCircle,
} from "react-icons/fi";
import type { AppNotification, NotificationType } from "@/types";
import { useLanguage } from "@/context/LanguageContext";
import { localizedNotification } from "@/i18n/notifications";

const ICONS: Record<NotificationType, { icon: ReactNode; tone: string }> = {
  job_match: { icon: <FiBriefcase />, tone: "bg-blue-50 text-blue-600" },
  application_submitted: {
    icon: <FiSend />,
    tone: "bg-indigo-50 text-indigo-600",
  },
  application_accepted: {
    icon: <FiCheckCircle />,
    tone: "bg-emerald-50 text-emerald-600",
  },
  application_declined: {
    icon: <FiXCircle />,
    tone: "bg-rose-50 text-rose-600",
  },
  application_completed: {
    icon: <FiCheckCircle />,
    tone: "bg-emerald-50 text-emerald-600",
  },
  new_application: { icon: <FiUserPlus />, tone: "bg-blue-50 text-blue-600" },
  worker_on_the_way: {
    icon: <FiNavigation />,
    tone: "bg-amber-50 text-amber-600",
  },
  worker_arrived: { icon: <FiMapPin />, tone: "bg-violet-50 text-violet-600" },
  worker_completed: {
    icon: <FiCheckCircle />,
    tone: "bg-emerald-50 text-emerald-600",
  },
  offer_confirmed: {
    icon: <FiCheckCircle />,
    tone: "bg-emerald-50 text-emerald-600",
  },
  offer_rejected: { icon: <FiXCircle />, tone: "bg-rose-50 text-rose-600" },
  application_withdrawn: {
    icon: <FiXCircle />,
    tone: "bg-amber-50 text-amber-600",
  },
  application_cancelled: {
    icon: <FiXCircle />,
    tone: "bg-rose-50 text-rose-600",
  },
  job_closed: { icon: <FiXCircle />, tone: "bg-rose-50 text-rose-600" },
  job_updated: { icon: <FiBriefcase />, tone: "bg-amber-50 text-amber-600" },
  job_filled: {
    icon: <FiCheckCircle />,
    tone: "bg-emerald-50 text-emerald-600",
  },
  completion_requested: {
    icon: <FiCheckCircle />,
    tone: "bg-violet-50 text-violet-600",
  },
  completion_approved: {
    icon: <FiCheckCircle />,
    tone: "bg-emerald-50 text-emerald-600",
  },
  completion_rejected: {
    icon: <FiAlertCircle />,
    tone: "bg-rose-50 text-rose-600",
  },
  review_received: { icon: <FiStar />, tone: "bg-amber-50 text-amber-600" },
  appeal_approved: {
    icon: <FiCheckCircle />,
    tone: "bg-emerald-50 text-emerald-600",
  },
  appeal_denied: { icon: <FiAlertCircle />, tone: "bg-rose-50 text-rose-600" },
  report_under_review: {
    icon: <FiAlertCircle />,
    tone: "bg-amber-50 text-amber-600",
  },
  report_resolved: {
    icon: <FiCheckCircle />,
    tone: "bg-emerald-50 text-emerald-600",
  },
  report_dismissed: {
    icon: <FiXCircle />,
    tone: "bg-slate-100 text-slate-600",
  },
  report_received: {
    icon: <FiAlertCircle />,
    tone: "bg-amber-50 text-amber-600",
  },
  report_warning: { icon: <FiAlertCircle />, tone: "bg-rose-50 text-rose-600" },
  report_outcome: {
    icon: <FiCheckCircle />,
    tone: "bg-slate-100 text-slate-600",
  },
  announcement: { icon: <FiAlertCircle />, tone: "bg-blue-50 text-blue-600" },
  job_moderated: {
    icon: <FiAlertCircle />,
    tone: "bg-amber-50 text-amber-600",
  },
  job_unavailable: { icon: <FiXCircle />, tone: "bg-rose-50 text-rose-600" },
  employer_approved: {
    icon: <FiCheckCircle />,
    tone: "bg-emerald-50 text-emerald-600",
  },
  employer_rejected: { icon: <FiXCircle />, tone: "bg-rose-50 text-rose-600" },
  verification_submitted: {
    icon: <FiSend />,
    tone: "bg-blue-50 text-blue-600",
  },
  verification_resubmitted: {
    icon: <FiSend />,
    tone: "bg-indigo-50 text-indigo-600",
  },
  verification_approved: {
    icon: <FiCheckCircle />,
    tone: "bg-emerald-50 text-emerald-600",
  },
  verification_rejected: {
    icon: <FiXCircle />,
    tone: "bg-rose-50 text-rose-600",
  },
  verification_more_info: {
    icon: <FiAlertCircle />,
    tone: "bg-amber-50 text-amber-600",
  },
};

function timeAgo(iso: string): string {
  const s = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000),
  );
  if (s < 60) return "now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  return new Date(iso).toLocaleDateString();
}

interface Props {
  notification: AppNotification;
  dismissLabel: string;
  onOpen: (n: AppNotification) => void;
  onDismiss: (n: AppNotification) => void;
  onMarkRead?: (n: AppNotification) => void;
  markReadLabel?: string;
  themed?: boolean;
}

export default function NotificationItem({
  notification: n,
  dismissLabel,
  onOpen,
  onDismiss,
  onMarkRead,
  markReadLabel,
  themed = false,
}: Props) {
  const { icon, tone } = ICONS[n.type] ?? ICONS.job_match;
  const { language } = useLanguage();
  const copy = localizedNotification(n, language);
  return (
    <li
      className={`group relative flex items-start gap-3 py-3 pl-4 pr-10 transition-colors ${
        themed
          ? `hover:bg-[var(--w-surface-hover)] ${n.isRead ? "" : "bg-[var(--w-accent-soft)]"}`
          : `hover:bg-slate-50 ${n.isRead ? "" : "bg-blue-50/60"}`
      }`}
    >
      <button
        type="button"
        onClick={() => onOpen(n)}
        className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-left"
      >
        <span
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[16px] ${
            themed
              ? "border border-[var(--w-accent-soft-border)] bg-[var(--w-accent-soft)] text-[var(--w-accent-text)]"
              : tone
          }`}
        >
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span
              className={`truncate text-[13.5px] ${themed ? "text-[var(--w-text)]" : "text-slate-900"} ${n.isRead ? "font-medium" : "font-bold"}`}
            >
              {copy.title}
            </span>
            <span
              className={`shrink-0 text-[11px] ${themed ? "text-[var(--w-text-dim)]" : "text-slate-400"}`}
            >
              {timeAgo(n.createdAt)}
            </span>
          </span>
          <span
            className={`mt-0.5 line-clamp-2 block text-[12.5px] leading-snug ${themed ? "text-[var(--w-text-muted)]" : "text-slate-600"}`}
          >
            {copy.message}
          </span>
        </span>
      </button>
      {!n.isRead && (
        <span
          className={`absolute right-4 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full ${themed ? "bg-[var(--w-accent)]" : "bg-blue-600"}`}
          aria-hidden="true"
        />
      )}
      {!n.isRead && onMarkRead && (
        <button
          type="button"
          onClick={() => onMarkRead(n)}
          className={`absolute bottom-2 right-3 cursor-pointer text-[11.5px] font-semibold hover:underline ${themed ? "text-[var(--w-accent-text)]" : "text-blue-600"}`}
        >
          {markReadLabel}
        </button>
      )}
      <button
        type="button"
        onClick={() => onDismiss(n)}
        aria-label={dismissLabel}
        className={`absolute right-2 top-2 hidden h-6 w-6 cursor-pointer items-center justify-center rounded-full group-hover:flex ${themed ? "text-[var(--w-text-dim)] hover:bg-[var(--w-surface-subtle)] hover:text-[var(--w-text)]" : "text-slate-400 hover:bg-slate-200 hover:text-slate-700"}`}
      >
        <FiX size={14} />
      </button>
    </li>
  );
}
