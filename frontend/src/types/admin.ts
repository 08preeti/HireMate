// Types for the Super Admin portal. Kept separate from Worker / Employer auth types.
export type AdminAccountType = "super_admin" | "staff_admin";
export type AdminStatus = "active" | "disabled";

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  accountType: AdminAccountType;
  status: AdminStatus;
  permissions: string[];
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

/** A completed sign-in / session refresh. Tokens live in HttpOnly cookies and never appear here. */
export interface AdminSessionPayload {
  stage: "authenticated";
  admin: AdminUser;
  csrfToken: string;
  accessTokenExpiresAt: string;
  remainingRecoveryCodes?: number;
  recoveryCodes?: string[];
}

/** Password was correct, but a second factor (or first-time MFA enrolment) is still needed. */
export interface AdminChallengePayload {
  stage: "mfa_required" | "mfa_setup_required";
  challengeToken: string;
}

export type AdminLoginResponse = AdminSessionPayload | AdminChallengePayload;

export interface AdminMfaSetupBegin {
  secret: string;
  otpauthUri: string;
}

export interface AdminSessionInfo {
  id: string;
  ip?: string;
  userAgent?: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

export interface AdminActivityItem {
  event: string;
  reason?: string;
  ip?: string;
  userAgent?: string;
  createdAt: string;
}

export interface AdminDashboardSummary {
  totals: { workers: number; employers: number; jobs: number; applications: number };
  generatedAt: string;
}

export interface AdminDashboardTotals {
  workers: number;
  employers: number;
  jobs: number;
  applications: number;
  activeWork: number;
  completedWork: number;
}

export interface AdminRecentWorker {
  id: string;
  name: string;
  phone: string;
  location: string;
  createdAt: string;
}

export interface AdminRecentEmployer {
  id: string;
  companyName: string;
  email: string;
  createdAt: string;
}

export interface AdminRecentJob {
  id: string;
  title: string;
  companyName: string;
  location: string;
  salary: number;
  salaryUnit: "hour" | "day" | "week" | "month" | null;
  status: "active" | "closed" | "filled" | "completed";
  createdAt: string;
}

export interface AdminRecentApplication {
  id: string;
  workerName: string;
  jobTitle: string;
  companyName: string;
  status: string;
  createdAt: string;
}

export interface AdminDashboardOverview {
  totals: AdminDashboardTotals;
  recent: {
    workers: AdminRecentWorker[];
    employers: AdminRecentEmployer[];
    jobs: AdminRecentJob[];
    applications: AdminRecentApplication[];
  };
  generatedAt: string;
}

export interface AdminWorkerListItem {
  id: string;
  name: string;
  phone: string;
  skills: string[];
  location: string;
  gender: string;
  rating: number;
  totalReviews: number;
  experienceYears: number | null;
  isAvailable: boolean;
  applicationCount: number;
  createdAt: string;
}

export interface AdminPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AdminWorkerList {
  workers: AdminWorkerListItem[];
  pagination: AdminPagination;
}

export type AdminWorkerSort = "newest" | "oldest" | "rating" | "experience" | "name";

export interface AdminWorkerQuery {
  page?: number;
  limit?: number;
  search?: string;
  skill?: string;
  location?: string;
  availability?: "" | "available" | "unavailable";
  minRating?: number | "";
  minExperience?: number | "";
  sort?: AdminWorkerSort;
}

export interface AdminWorkerApplication {
  id: string;
  jobId: string | null;
  jobTitle: string;
  companyName: string;
  location: string;
  salary: number | null;
  salaryUnit: "hour" | "day" | "week" | "month" | null;
  status: string;
  rating: number | null;
  review: string;
  appliedAt: string;
  completedAt: string | null;
}

export interface AdminWorkerDetail {
  worker: {
    id: string;
    name: string;
    phone: string;
    gender: string;
    location: string;
    about: string;
    skills: string[];
    experienceYears: number | null;
    experienceDetails: string;
    serviceAreas: string[];
    availability: { isAvailable: boolean; days: string[]; from: string; to: string };
    rating: number;
    totalReviews: number;
    createdAt: string;
    updatedAt: string;
  };
  stats: {
    totalApplications: number;
    activeWork: number;
    completedWork: number;
    byStatus: Record<string, number>;
  };
  applications: AdminWorkerApplication[];
  historyTruncated: boolean;
}

export interface AdminEmployerListItem {
  id: string;
  companyName: string;
  email: string;
  jobCount: number;
  activeJobs: number;
  applicationCount: number;
  completedWork: number;
  createdAt: string;
}

export interface AdminEmployerList {
  employers: AdminEmployerListItem[];
  pagination: AdminPagination;
}

export type AdminEmployerSort = "newest" | "oldest" | "name" | "email";

export interface AdminEmployerQuery {
  page?: number;
  limit?: number;
  search?: string;
  jobActivity?: "" | "with_jobs" | "no_jobs";
  registeredFrom?: string;
  registeredTo?: string;
  sort?: AdminEmployerSort;
}

export interface AdminEmployerDetail {
  employer: {
    id: string;
    companyName: string;
    email: string;
    contactInfos: string[];
    cities: string[];
    registeredAt: string;
    updatedAt: string;
  };
  stats: {
    totalJobs: number;
    jobsByStatus: Record<string, number>;
    totalApplications: number;
    applicationsByStatus: Record<string, number>;
    activeWork: number;
    completedWork: number;
    rating: { average: number; count: number };
  };
  jobs: {
    id: string;
    title: string;
    location: string;
    salary: number | null;
    salaryUnit: "hour" | "day" | "week" | "month" | null;
    status: string;
    vacancies: number;
    filledPositions: number;
    applicationCount: number;
    createdAt: string;
  }[];
  applications: {
    id: string;
    workerId: string | null;
    workerName: string;
    jobTitle: string;
    status: string;
    appliedAt: string;
  }[];
  completedWork: {
    id: string;
    workerId: string | null;
    workerName: string;
    jobTitle: string;
    completedAt: string | null;
    workerRating: number | null;
    employerRating: number | null;
  }[];
  reviews: {
    id: string;
    workerName: string;
    jobTitle: string;
    rating: number;
    review: string;
    ratedAt: string | null;
  }[];
  truncated: { jobs: boolean; applications: boolean; completedWork: boolean };
}

// ---- Job management (read-only) ----

export type AdminJobStatus = "active" | "filled" | "closed" | "completed";
export type AdminJobType = "one_day" | "multi_day" | "part_time" | "full_time" | "contract";
export type AdminSalaryUnit = "hour" | "day" | "week" | "month";
export type AdminJobSort = "newest" | "oldest" | "salary_high" | "salary_low" | "title";

export interface AdminJobListItem {
  id: string;
  title: string;
  companyName: string;
  employer: { id: string | null; companyName: string };
  category: string;
  location: string;
  city: string;
  salary: number | null;
  salaryUnit: AdminSalaryUnit | null;
  jobType: AdminJobType | null;
  vacancies: number;
  filledPositions: number;
  status: AdminJobStatus;
  isUrgent: boolean;
  applicationCount: number;
  createdAt: string;
}

export interface AdminJobList {
  jobs: AdminJobListItem[];
  pagination: AdminPagination;
}

export interface AdminJobQuery {
  page?: number;
  limit?: number;
  search?: string;
  status?: "" | AdminJobStatus;
  jobType?: "" | AdminJobType;
  category?: string;
  employerId?: string;
  postedFrom?: string;
  postedTo?: string;
  sort?: AdminJobSort;
}

export interface AdminJobFilterOptions {
  categories: string[];
}

export interface AdminJobDetail {
  job: {
    id: string;
    title: string;
    description: string;
    summary: string;
    category: string;
    skills: string;
    skillList: string[];
    jobType: AdminJobType | null;
    experience: string;
    isUrgent: boolean;
    photoCount: number;
    location: {
      label: string;
      addressLine: string;
      city: string;
      state: string;
      postalCode: string;
      latitude: number | null;
      longitude: number | null;
    };
    pay: {
      salary: number | null;
      salaryUnit: AdminSalaryUnit | null;
      paymentMethod: string;
      paymentDetails: string;
      overtimeRate: number;
    };
    schedule: {
      startDate: string | null;
      shift: "day" | "night" | "half" | null;
      workSchedule: string;
      duration: string;
    };
    positions: { vacancies: number; filled: number; available: number };
    contactInfo: string;
    workInstructions: string;
    gateNote: string;
    perks: string[];
    lifecycle: {
      status: AdminJobStatus;
      createdAt: string;
      updatedAt: string;
      closedAt: string | null;
      completedAt: string | null;
      revision: number;
    };
  };
  employer: {
    id: string | null;
    companyName: string;
    email: string;
    registeredAt: string | null;
    totalJobs: number;
    exists: boolean;
  };
  applications: {
    total: number;
    pending: number;
    reserved: number;
    confirmed: number;
    inProgress: number;
    completed: number;
    confirmedWorkers: number;
    declined: number;
    rejected: number;
    withdrawn: number;
    cancelled: number;
    ended: number;
    byStatus: Record<string, number>;
  };
}

// ---- Application management (read-only) ----

export type AdminApplicationStatus =
  | "pending"
  | "declined"
  | "accepted"
  | "confirmed"
  | "rejected"
  | "on_the_way"
  | "arrived"
  | "completed"
  | "withdrawn"
  | "cancelled";

export type AdminApplicationSort = "newest" | "oldest" | "updated";

export interface AdminApplicationListItem {
  id: string;
  status: AdminApplicationStatus;
  job: { id: string | null; title: string };
  worker: { id: string | null; name: string };
  employer: { id: string | null; companyName: string };
  /** Employer's rating of the worker (1–5), if given. */
  rating: number | null;
  /** Worker's rating of the employer (1–5), if given. */
  employerRating: number | null;
  appliedAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface AdminApplicationList {
  applications: AdminApplicationListItem[];
  pagination: AdminPagination;
}

export interface AdminApplicationQuery {
  page?: number;
  limit?: number;
  search?: string;
  status?: "" | AdminApplicationStatus;
  jobId?: string;
  employerId?: string;
  workerId?: string;
  appliedFrom?: string;
  appliedTo?: string;
  reviews?: "" | "rated" | "unrated";
  sort?: AdminApplicationSort;
}

export type AdminTimelineEvent =
  | "submitted"
  | "reviewed"
  | "accepted"
  | "declined"
  | "confirmed"
  | "rejected"
  | "withdrawn"
  | "cancelled"
  | "on_the_way"
  | "arrived"
  | "completion_requested"
  | "completion_rejected"
  | "completed";

export interface AdminApplicationTimelineEntry {
  event: AdminTimelineEvent;
  at: string;
  by: "worker" | "employer";
  note: string;
  /** True when an older record had no stored timeline and this entry was derived from its creation date. */
  derived: boolean;
}

export interface AdminApplicationReview {
  rating: number | null;
  review: string;
  ratedAt: string | null;
}

export interface AdminApplicationDetail {
  application: {
    id: string;
    status: AdminApplicationStatus;
    isCompleted: boolean;
    applicantName: string;
    applicantContact: string;
    message: string;
    appliedAt: string;
    updatedAt: string;
    completionRequestedAt: string | null;
    completionRejection: { reason: string; at: string | null } | null;
    completedAt: string | null;
    cancellationReason: string;
    locationConsent: { given: boolean; at: string | null };
  };
  timeline: AdminApplicationTimelineEntry[];
  worker: {
    id: string | null;
    exists: boolean;
    name: string;
    phone: string;
    location: string;
    gender: string;
    skills: string[];
    experienceYears: number | null;
    rating: number;
    totalReviews: number;
    registeredAt: string | null;
  };
  employer: {
    id: string | null;
    exists: boolean;
    companyName: string;
    email: string;
    registeredAt: string | null;
  };
  job: {
    id: string | null;
    exists: boolean;
    title: string;
    category: string;
    location: string;
    city: string;
    salary: number | null;
    salaryUnit: AdminSalaryUnit | null;
    jobType: AdminJobType | null;
    startDate: string | null;
    vacancies: number;
    filledPositions: number;
    status: AdminJobStatus | null;
    postedAt: string | null;
  };
  reviews: {
    /** Written by the employer about the worker. */
    ofWorker: AdminApplicationReview | null;
    /** Written by the worker about the employer. */
    ofEmployer: AdminApplicationReview | null;
  };
}
