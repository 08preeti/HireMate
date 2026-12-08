"use client";

import { FiAlertCircle, FiClock } from "react-icons/fi";
import { useEmployerT } from "@/i18n/employerText";
import type { Job } from "@/types";

/** Shows the owner why a job is not visible to workers. Renders nothing for approved jobs. */
export default function JobModerationBanner({ job }: { job: Pick<Job, "moderationStatus" | "moderationReason"> }) {
  const { tr } = useEmployerT();
  const status = job.moderationStatus;
  if (status !== "pending" && status !== "rejected" && status !== "suspended") return null;

  const pending = status === "pending";
  const reason = job.moderationReason?.trim();
  return (
    <div
      role="status"
      className={`rounded-lg border p-3 text-[13px] ${
        pending ? "border-amber-200 bg-amber-50 text-amber-900" : "border-rose-200 bg-rose-50 text-rose-900"
      }`}
    >
      <div className="flex items-center gap-1.5 font-semibold">
        {pending ? <FiClock /> : <FiAlertCircle />}
        {tr(`mod_${status}_title`)}
      </div>
      <p className="m-0 mt-1">{tr(`mod_${status}_body`)}</p>
      {!pending && reason && (
        <p className="m-0 mt-2 whitespace-pre-wrap break-words">
          <b>{tr("mod_reason")}:</b> {reason}
        </p>
      )}
      {!pending && <p className="m-0 mt-2 text-[12.5px] opacity-80">{tr("mod_contact")}</p>}
    </div>
  );
}
