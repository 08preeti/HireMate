import type { Employer, VerificationStatus, Worker } from "@/types";

export interface VerificationGateNotice {
  role: "worker" | "employer";
  status: VerificationStatus;
  submitted: boolean;
  hasDocuments: boolean;
  rejectionReason?: string;
  notes?: string;
  missingFields?: string[];
}

type Listener = (notice: VerificationGateNotice) => void;

const listeners = new Set<Listener>();

export function publishVerificationGate(notice: VerificationGateNotice): void {
  listeners.forEach((listener) => listener(notice));
}

export function subscribeVerificationGate(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isClientAccountVerified(
  user: Worker | Employer | null | undefined,
  role: "worker" | "employer" | null | undefined,
): boolean {
  if (!user || !role) return true;
  if (role === "employer") {
    const emp = user as Employer;
    if (emp.status === "pending" || emp.status === "rejected" || emp.status === "suspended") {
      return false;
    }
    if (emp.verificationStatus && emp.verificationStatus !== "approved") {
      return false;
    }
    return emp.verified === true || !emp.verificationStatus;
  }
  const w = user as Worker;
  if (w.verificationStatus && w.verificationStatus !== "approved") {
    return false;
  }
  return w.verified === true || !w.verificationStatus;
}

export function noticeFromSessionUser(
  user: Worker | Employer,
  role: "worker" | "employer",
): VerificationGateNotice {
  const status: VerificationStatus =
    role === "employer" && (user as Employer).status === "rejected"
      ? "rejected"
      : user.verificationStatus || "pending";
  return {
    role,
    status,
    submitted: Boolean((user as { verificationSubmittedAt?: string }).verificationSubmittedAt),
    hasDocuments: Boolean((user as { verificationSubmittedAt?: string }).verificationSubmittedAt),
    rejectionReason: status === "rejected" ? user.rejectionReason || "" : "",
    notes: user.verificationNotes || "",
    missingFields: Array.isArray(user.verificationMissingFields) ? user.verificationMissingFields : [],
  };
}
