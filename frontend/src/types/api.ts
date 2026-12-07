import type { Application, EmployerJob, EmployerJobDetail, EmployerJobsSummary, Job } from "./domain";
import type { Employer, Worker } from "./auth";

export interface ApiErrorBody {
  message?: string;
  error?: string;
  /** "ACCOUNT_SUSPENDED" on a 403 for a suspended Worker/Employer (see lib/suspension.ts). */
  code?: string;
  /** Admin's suspension reason; only present with code ACCOUNT_SUSPENDED. */
  reason?: string;
  role?: string;
  /** Set by job validation: the input the message is about, and every failing input. */
  field?: string;
  errors?: Record<string, string>;
  lockedFields?: string[];
}

export interface EmployerLoginResponse extends ApiErrorBody {
  token: string;
  employer: Employer;
}

/** Register returns the same session fields as login, so a new employer lands on the dashboard. */
export interface EmployerRegisterResponse extends ApiErrorBody {
  success?: boolean;
  token?: string;
  employer?: Employer;
}

/** GET /api/auth/me — the role here is the one the server verified from the token. */
export type CurrentUserResponse =
  | { role: "worker"; user: Worker }
  | { role: "employer"; user: Employer };

export interface WorkerAuthResponse extends ApiErrorBody {
  token: string;
  worker: Worker;
  otp?: string;
}

export interface SendOtpResponse extends ApiErrorBody {
  success?: boolean;
  otp?: string;
}

export interface EmployerDashboardResponse {
  jobs?: EmployerJob[];
  totalJobs?: number;
  totalApplications?: number;
  stats?: EmployerJobsSummary;
}

export interface EmployerJobsResponse {
  jobs: EmployerJob[];
  summary: EmployerJobsSummary;
}

export interface JobChangeResponse {
  job: EmployerJobDetail;
  declined: number;
}

export interface ApplicationsResponse {
  applications?: Application[];
}

export interface ApplyResponse extends ApiErrorBody {
  success?: boolean;
  application?: Application;
}

export interface AcceptJobResponse extends ApiErrorBody {
  applicationId?: string;
}

export interface AiSuggestion {
  jobId?: string;
  title?: string;
  location?: string;
  salary?: number | string;
  paymentMethod?: string;
  matchScore?: number;
  reason?: string;
  tip?: string;
  isUrgent?: boolean;
}

export interface AiSuggestionsResponse extends ApiErrorBody {
  suggestions?: AiSuggestion[];
  summary?: string;
}

export interface AiTipsResponse {
  tips?: string[];
}

/** One row of the employer's "Workers" list. */
export interface WorkerListItem {
  _id: string;
  name: string;
  phone?: string;
  skills?: string;
  location?: string;
  /** Optional; used to pick the male/female cartoon. */
  gender?: "male" | "female" | "";
  rating?: number;
  totalReviews?: number;
  createdAt?: string;
  /** On the way / on site for a job right now. */
  busy: boolean;
}

export interface WorkersListResponse {
  total: number;
  workers: WorkerListItem[];
}
