import api from "./api";
import type { EmployerDashboardResponse, WorkersListResponse } from "@/types";

/** Employer-only. */
export const getEmployerDashboard = (): Promise<EmployerDashboardResponse> =>
  api.get<EmployerDashboardResponse>("/api/employer/dashboard", true);

/** Employer-only: every worker who has created a work profile, newest first. */
export const getWorkersList = (): Promise<WorkersListResponse> =>
  api.get<WorkersListResponse>("/api/employer/workers", true);
/** The company details an employer can edit (email is read-only). */
export interface EmployerProfileData {
  _id: string;
  companyName: string;
  email: string;
  contactName: string;
  phone: string;
  city: string;
  state: string;
  /** Profile photo as a data URL; "" when none. */
  photo: string;
}

export type EmployerProfileInput = Partial<
  Omit<EmployerProfileData, "_id" | "email">
>;

/** Employer-only: the signed-in employer's own company profile. */
export const getEmployerProfile = async (): Promise<EmployerProfileData> =>
  (await api.get<{ employer: EmployerProfileData }>("/api/employer/profile", true)).employer;

/** Employer-only: saves the sent fields and returns the saved profile. */
export const updateEmployerProfile = async (
  input: EmployerProfileInput,
): Promise<EmployerProfileData> =>
  (await api.put<{ employer: EmployerProfileData }>("/api/employer/profile", input, true)).employer;