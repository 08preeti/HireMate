"use client";

import Link from "next/link";
import { FiAlertCircle, FiCheckCircle, FiClock } from "react-icons/fi";
import type { EmployerAccount } from "@/types";

/**
 * Shows the employer's verification & approval state on the dashboard.
 */
export default function EmployerStatusBanner({ account }: { account?: EmployerAccount | null }) {
  if (!account) return null;

  if (account.verificationStatus === "more_info_requested")
    return (
      <div role="alert" className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-orange-200/80 bg-orange-50/80 backdrop-blur-md px-5 py-4 shadow-sm">
        <div className="flex items-start gap-3">
          <FiAlertCircle className="mt-0.5 shrink-0 text-orange-600" size={18} />
          <div>
            <p className="m-0 text-[14px] font-semibold text-orange-950">More information required for verification</p>
            <p className="m-0 mt-0.5 text-[13px] text-orange-900">
              {account.verificationNotes || "Admin requested additional details or updated documents."}
              {account.verificationMissingFields?.length
                ? ` Missing: ${account.verificationMissingFields.join(", ")}.`
                : ""}
            </p>
          </div>
        </div>
        <Link
          href="/employer-profile#verification"
          className="rounded-lg bg-orange-600 px-3.5 py-2 text-[12.5px] font-semibold text-white no-underline hover:bg-orange-700"
        >
          Update &amp; resubmit
        </Link>
      </div>
    );

  if (account.status === "pending")
    return (
      <div role="status" className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/80 backdrop-blur-md px-5 py-4 shadow-sm">
        <div className="flex items-start gap-3">
          <FiClock className="mt-0.5 shrink-0 text-amber-600" size={18} />
          <div>
            <p className="m-0 text-[14px] font-semibold text-amber-900">
              {account.verificationSubmittedAt ? "Verification under review" : "Profile verification required"}
            </p>
            <p className="m-0 mt-0.5 text-[13px] text-amber-800">
              {account.verificationSubmittedAt
                ? "Your profile is currently under verification. Please wait while our Admin team reviews your details and documents."
                : "Please complete your business profile, address, government ID proof, and upload required documents to post jobs and hire workers."}
            </p>
          </div>
        </div>
        <Link
          href="/employer-profile#verification"
          className="rounded-lg bg-amber-600 px-3.5 py-2 text-[12.5px] font-semibold text-white no-underline hover:bg-amber-700"
        >
          {account.verificationSubmittedAt ? "View verification status" : "Complete verification"}
        </Link>
      </div>
    );

  if (account.status === "rejected" || account.verificationStatus === "rejected")
    return (
      <div role="alert" className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rose-200/80 bg-rose-50/80 backdrop-blur-md px-5 py-4 shadow-sm">
        <div className="flex items-start gap-3">
          <FiAlertCircle className="mt-0.5 shrink-0 text-rose-600" size={18} />
          <div>
            <p className="m-0 text-[14px] font-semibold text-rose-900">Your account was not approved</p>
            <p className="m-0 mt-0.5 text-[13px] text-rose-800">
              Reason: {account.rejectionReason || "not given"}. Correct your company details or documents and resubmit for review.
            </p>
          </div>
        </div>
        <Link
          href="/employer-profile#verification"
          className="rounded-lg bg-rose-600 px-3.5 py-2 text-[12.5px] font-semibold text-white no-underline hover:bg-rose-700"
        >
          Fix &amp; resubmit
        </Link>
      </div>
    );

  if (account.status === "active" && account.verified)
    return (
      <div role="status" className="flex items-center gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/80 backdrop-blur-md px-5 py-3 shadow-sm">
        <FiCheckCircle className="shrink-0 text-emerald-600" size={18} />
        <p className="m-0 text-[13.5px] font-medium text-emerald-900">Verified employer</p>
      </div>
    );

  return null;
}
