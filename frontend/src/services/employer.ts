import api from "./api";
import type {
  Employer,
  EmployerDashboardResponse,
  ProfileVerificationSummary,
  VerificationDocMeta,
  WorkersListResponse,
} from "@/types";

export type EmployerProfileData = Employer;

/** Employer-only. */
export const getEmployerDashboard = (): Promise<EmployerDashboardResponse> =>
  api.get<EmployerDashboardResponse>("/api/employer/dashboard", true);

/** Employer-only: every worker who has created a work profile, newest first. */
export const getWorkersList = (): Promise<WorkersListResponse> =>
  api.get<WorkersListResponse>("/api/employer/workers", true);

export const getEmployerProfile = async (): Promise<Employer> => {
  const res = await api.get<Employer & { employer?: Employer }>("/api/employer/profile", true);
  return res.employer ?? res;
};

export const updateEmployerProfile = async (body: {
  companyName?: string;
  contactName?: string;
  phone?: string;
  industry?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  website?: string;
  companySize?: string;
  about?: string;
  photo?: string;
  governmentIdType?: string;
  governmentIdNumber?: string;
}): Promise<Employer> => {
  const res = await api.put<Employer & { employer?: Employer }>("/api/employer/profile", body, true);
  return res.employer ?? res;
};

export const getEmployerVerification = (): Promise<ProfileVerificationSummary> =>
  api.get<ProfileVerificationSummary>("/api/employer/verification", true);

export const uploadEmployerVerificationDoc = (body: {
  docType: string;
  title: string;
  fileDataUrl: string;
  filename?: string;
}): Promise<VerificationDocMeta> =>
  api.post<VerificationDocMeta>("/api/employer/verification/documents", body, true);

export const deleteEmployerVerificationDoc = (docId: string): Promise<{ deleted: boolean; id: string }> =>
  api.delete<{ deleted: boolean; id: string }>(`/api/employer/verification/documents/${encodeURIComponent(docId)}`, true);

export const submitEmployerVerification = (): Promise<ProfileVerificationSummary> =>
  api.post<ProfileVerificationSummary>("/api/employer/verification/submit", {}, true);
