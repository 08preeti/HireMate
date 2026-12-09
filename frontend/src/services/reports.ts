import api from "./api";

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

/** Workers report a job or employer; employers report a worker or job. The server enforces this. */
export const submitReport = (body: { targetType: ReportTargetType; targetId: string; reason: string; category?: ReportCategory }): Promise<ReportReceipt> =>
  api.post<ReportReceipt>("/api/reports", body, true);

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
  notices: { kind: "warning" | "suspended" | "job_suspended" | "outcome"; message: string; at: string }[];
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
