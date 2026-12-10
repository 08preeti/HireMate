import api from "./api";
import { API_URL } from "@/config/env";
import { getToken } from "@/lib/session";
import type {
  AcceptJobResponse,
  Application,
  Job,
  ProfileVerificationSummary,
  VerificationDocMeta,
  Worker,
  WorkerAvailability,
} from "@/types";

// Every call here is worker-only; the backend rejects any other role.
export const getWorkerProfile = (id: string): Promise<Worker> =>
  api.get<Worker>(`/api/workers/profile/${id}`, true);

export const updateWorkerProfile = (
  id: string,
  body: {
    name?: string;
    skills?: string;
    location?: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
    gender?: "male" | "female" | "";
    about?: string;
    experienceYears?: number | null;
    experienceDetails?: string;
    serviceAreas?: string[];
    availability?: WorkerAvailability;
    governmentIdType?: string;
    governmentIdNumber?: string;
  },
  /** Pass a token only right after sign-in, before the session is stored. */
  token?: string,
): Promise<Worker> =>
  api.put<Worker>(`/api/workers/update/${id}`, body, token ?? true);

export const getMyJobs = (phone: string): Promise<Application[]> =>
  api.get<Application[]>(
    `/api/workers/my-jobs/${encodeURIComponent(phone)}`,
    true,
  );

export const getJobAlerts = (lat: number, lng: number): Promise<Job[]> =>
  api.get<Job[]>(`/api/workers/job-alerts?lat=${lat}&lng=${lng}`, true);

export const getJobHistory = (workerId: string): Promise<Application[]> =>
  api.get<Application[]>(`/api/workers/job-history/${workerId}`, true);

export const acceptJob = (
  workerId: string,
  jobId: string,
): Promise<AcceptJobResponse> =>
  api.post<AcceptJobResponse>(
    "/api/workers/accept-job",
    { workerId, jobId },
    true,
  );

export const updateWorkerLocation = (
  workerId: string,
  lat: number,
  lng: number,
): Promise<{ message?: string }> =>
  api.post("/api/workers/update-location", { workerId, lat, lng }, true);

export const getWorkerVerification = (): Promise<ProfileVerificationSummary> =>
  api.get<ProfileVerificationSummary>("/api/workers/verification", true);

export const uploadWorkerVerificationDoc = (body: {
  docType: string;
  title: string;
  fileDataUrl: string;
  filename?: string;
}): Promise<VerificationDocMeta> =>
  api.post<VerificationDocMeta>("/api/workers/verification/documents", body, true);

export const deleteWorkerVerificationDoc = (docId: string): Promise<{ deleted: boolean; id: string }> =>
  api.delete<{ deleted: boolean; id: string }>(`/api/workers/verification/documents/${encodeURIComponent(docId)}`, true);

export const submitWorkerVerification = (): Promise<ProfileVerificationSummary> =>
  api.post<ProfileVerificationSummary>("/api/workers/verification/submit", {}, true);

export async function fetchUserVerificationDocBlobUrl(urlPath: string): Promise<string> {
  const token = getToken();
  const fullUrl = /^https?:/i.test(urlPath) ? urlPath : `${API_URL}${urlPath}`;
  const res = await fetch(fullUrl, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Could not load document (${res.status})`);
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
