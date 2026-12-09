"use client";

import { FiAlertCircle, FiCheckCircle, FiClock } from "react-icons/fi";
import type { EmployerAccount } from "@/types";

/**
 * Shows the employer's approval state on the dashboard.
 * Active employers who are not verified see nothing (the normal state when
 * approval is switched off), and suspended ones are handled elsewhere.
 */
export default function EmployerStatusBanner({ account }: { account?: EmployerAccount | null }) {
  if (!account) return null;

  if (account.status === "pending")
    return (
      <div role="status" className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4">
        <FiClock className="mt-0.5 shrink-0 text-amber-600" size={18} />
        <div>
          <p className="m-0 text-[14px] font-semibold text-amber-900">Waiting for admin approval</p>
          <p className="m-0 mt-0.5 text-[13px] text-amber-800">
            You can look around, but you cannot post jobs until our team approves your account. We will notify you here.
          </p>
        </div>
      </div>
    );

  if (account.status === "rejected")
    return (
      <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-5 py-4">
        <FiAlertCircle className="mt-0.5 shrink-0 text-rose-600" size={18} />
        <div>
          <p className="m-0 text-[14px] font-semibold text-rose-900">Your account was not approved</p>
          <p className="m-0 mt-0.5 text-[13px] text-rose-800">
            Reason: {account.rejectionReason || "not given"}. You cannot post jobs. Contact support if you think this is a mistake.
          </p>
        </div>
      </div>
    );

  if (account.status === "active" && account.verified)
    return (
      <div role="status" className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3">
        <FiCheckCircle className="shrink-0 text-emerald-600" size={18} />
        <p className="m-0 text-[13.5px] font-medium text-emerald-900">Verified employer</p>
      </div>
    );

  return null;
}
