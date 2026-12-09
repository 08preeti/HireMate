import api from "./api";
import { API_URL } from "@/config/env";
import { getToken } from "@/lib/session";

export type ReportTargetType = "job" | "worker" | "employer";

export interface ReportReceipt {
  success: boolean;
  message: string;
  reference: string;
}

/** What a person can file a report under. The server checks the category fits the target. */
export type ReportCategory =
  | "payment"
  | "safety"
  | "harassment"
  | "fraud"
  | "asking_for_money"
  | "fake_job"
  | "wrong_info"
  | "spam"
  | "no_show"
  | "misconduct"
  | "job_content"
  | "other";

/** Longest report text the server accepts. Keep equal to REPORT_REASON_MAX in backend/src/utils/reportRules.js. */
export const REPORT_REASON_MAX = 1000;
export const REPORT_DETAILS_MAX = 1000;
export const SUBJECT_REPLY_MAX = 1000;
export const MAX_REPORT_EVIDENCE = 3;
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;

export interface EvidenceAttachmentInput {
  name: string;
  dataUrl: string;
}

export interface EvidenceAttachment {
  id?: string;
  name: string;
  url: string;
}

/** Workers report a job or employer; employers report a worker or job. The server enforces this. */
export const submitReport = (body: {
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  category?: ReportCategory;
  attachments?: EvidenceAttachmentInput[];
}): Promise<ReportReceipt> => api.post<ReportReceipt>("/api/reports", body, true);

export type MyReportStatus = "open" | "under_review" | "resolved" | "rejected";

export interface MyReportUpdate {
  status: MyReportStatus;
  label: string;
  at: string;
}

export interface MyReport {
  id: string;
  reference: string;
  status: MyReportStatus;
  statusLabel: string;
  isClosed: boolean;
  category: string;
  subjectType: ReportTargetType | "application";
  subjectLabel: string;
  description: string;
  outcome?: string;
  outcomeMessage?: string;
  withdrawnAt?: string | null;
  reReviewRequestedAt?: string | null;
  canRequestReReview?: boolean;
  attachments?: EvidenceAttachment[];
  submittedAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  /** Only on the detail response. Generic status history: never admin notes or names. */
  updates?: MyReportUpdate[];
}

export interface MyReportsResponse {
  reports: MyReport[];
  total: number;
  openCount: number;
  page: number;
  hasMore: boolean;
}

/** The signed-in worker's or employer's own reports and where each one stands. */
export const getMyReports = (page = 1, limit = 20): Promise<MyReportsResponse> =>
  api.get<MyReportsResponse>(`/api/reports/mine?page=${page}&limit=${limit}`, true);

export const getMyReport = (id: string): Promise<{ report: MyReport }> =>
  api.get<{ report: MyReport }>(`/api/reports/mine/${encodeURIComponent(id)}`, true);

export interface ReportAboutMe {
  id: string;
  reference: string;
  status: MyReportStatus;
  statusLabel: string;
  isClosed: boolean;
  /** "job" = one of your jobs was reported; otherwise your own account. */
  subjectType: ReportTargetType | "application";
  subjectLabel: string;
  /** Category of the report. The reporter's own words and identity are never included. */
  category: string;
  submittedAt: string;
  resolvedAt: string | null;
  notices: { kind: "warning" | "suspended" | "job_suspended" | "disclosure" | "ask_side" | "outcome"; message: string; at: string; canAppeal?: boolean }[];
  reply?: {
    text: string;
    createdAt: string;
    updatedAt: string;
    editCount: number;
    canEdit: boolean;
  } | null;
  jobFixedAt?: string | null;
  jobFixedNote?: string;
}

export interface ReportsAboutMeResponse {
  reports: ReportAboutMe[];
  total: number;
  openCount: number;
  page: number;
  hasMore: boolean;
}

/** Reports other people filed about the signed-in account (or one of its jobs). */
export const getReportsAboutMe = (page = 1, limit = 20): Promise<ReportsAboutMeResponse> =>
  api.get<ReportsAboutMeResponse>(`/api/reports/about-me?page=${page}&limit=${limit}`, true);

export const addReportDetails = (
  id: string,
  text: string,
  attachments?: EvidenceAttachmentInput[],
): Promise<{ success: boolean; report: MyReport }> =>
  api.post(`/api/reports/mine/${encodeURIComponent(id)}/details`, { text, attachments }, true);

export function readEvidenceFile(file: File): Promise<EvidenceAttachmentInput> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return Promise.reject(new Error("Only JPG, PNG, or WebP photos are allowed."));
  }
  if (file.size > MAX_EVIDENCE_BYTES) {
    return Promise.reject(new Error("Each photo must be 5 MB or smaller."));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve({ name: file.name, dataUrl: reader.result });
      else reject(new Error("Could not read photo."));
    };
    reader.onerror = () => reject(new Error("Could not read photo."));
    reader.readAsDataURL(file);
  });
}

export async function fetchEvidenceBlobUrl(url: string, mode: "user" | "admin"): Promise<string> {
  const fullUrl = url.startsWith("http") ? url : `${API_URL}${url}`;
  const headers: Record<string, string> = {};
  if (mode === "user") {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(fullUrl, {
    headers,
    credentials: mode === "admin" ? "include" : "omit",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Could not load photo (${res.status})`);
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export const withdrawMyReport = (id: string, reason?: string): Promise<{ success: boolean; report: MyReport }> =>
  api.post(`/api/reports/mine/${encodeURIComponent(id)}/withdraw`, { reason }, true);

export const requestReportReReview = (id: string, reason?: string): Promise<{ success: boolean; report: MyReport }> =>
  api.post(`/api/reports/mine/${encodeURIComponent(id)}/re-review`, { reason }, true);

export const replyToReportAboutMe = (id: string, text: string): Promise<{ success: boolean; report: ReportAboutMe }> =>
  api.post(`/api/reports/about-me/${encodeURIComponent(id)}/reply`, { text }, true);

export const markReportedJobFixed = (id: string, note: string): Promise<{ success: boolean; report: ReportAboutMe }> =>
  api.post(`/api/reports/about-me/${encodeURIComponent(id)}/fixed`, { note }, true);
