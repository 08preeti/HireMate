import api from "./api";

export type ReportTargetType = "job" | "worker" | "employer";

export interface ReportReceipt {
  success: boolean;
  message: string;
  reference: string;
}

/** Workers report a job or employer; employers report a worker or job. The server enforces this. */
export const submitReport = (body: { targetType: ReportTargetType; targetId: string; reason: string }): Promise<ReportReceipt> =>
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
