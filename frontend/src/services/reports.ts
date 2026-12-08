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
