export type PortalPermission =
  | "dashboard.view"
  | "admins.manage"
  | "users.view"
  | "users.manage"
  | "users.export"
  | "jobs.view"
  | "jobs.manage"
  | "jobs.export"
  | "applications.view"
  | "work.view"
  | "reports.manage"
  | "announcements.manage"
  | "analytics.view"
  | "jarvis.view"
  | "settings.manage"
  | "audit.view";

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface Paginated<T> {
  success: true;
  data: T[];
  pagination: Pagination;
}

export interface ApiEnvelope<T> {
  success: true;
  data: T;
  message?: string;
}

export type PortalWorkerStatus = "active" | "suspended";
export type PortalEmployerStatus = "active" | "pending" | "rejected" | "suspended";
export type PortalVerificationStatus =
  | "pending"
  | "more_info_requested"
  | "approved"
  | "rejected";

export interface PortalVerificationDoc {
  id: string;
  docType: string;
  title: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  status: "submitted" | "approved" | "reupload_requested";
  reviewNote?: string;
  uploadedAt: string;
  url: string;
}

export interface PortalVerificationHistory {
  event: string;
  status: string;
  note?: string;
  missingFields?: string[];
  actorType?: string;
  actorName?: string;
  at: string;
}

export interface PortalVerificationDetail {
  status: PortalVerificationStatus;
  verified: boolean;
  submittedAt: string | null;
  reviewedAt: string | null;
  rejectionReason: string;
  notes: string;
  missingFields: string[];
  completeness: {
    percent: number;
    readyForVerification: boolean;
    missingRequired: { key: string; label: string }[];
    missingOptional: { key: string; label: string }[];
    checks: { key: string; label: string; required: boolean; done: boolean }[];
  };
  documents: PortalVerificationDoc[];
  history: PortalVerificationHistory[];
}
export type PortalAuditType = "action" | "view" | "export";
export type PortalModerationStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "suspended";
export type PortalJobLifecycle = "open" | "closed" | "filled";
export type PortalApplicationStatus =
  | "pending"
  | "shortlisted"
  | "hired"
  | "rejected"
  | "withdrawn";
export type PortalWorkStatus =
  | "not_started"
  | "active"
  | "completed"
  | "cancelled";
export type PortalReportStatus =
  | "open"
  | "under_review"
  | "resolved"
  | "rejected";
export type PortalReportPriority = "low" | "medium" | "high" | "critical";
export type PortalAnnouncementStatus =
  | "draft"
  | "scheduled"
  | "published"
  | "archived";
export type PortalAudience = "workers" | "employers" | "all";

export interface PortalApplicationSummary {
  id: string;
  status: PortalApplicationStatus;
  originalStatus: string;
  workStatus: PortalWorkStatus;
  appliedAt: string | null;
  workStartedAt?: string | null;
  workCompletedAt?: string | null;
  workCancelledAt?: string | null;
  worker: PortalWorkerSummary | null;
  employer: PortalEmployerSummary | null;
  job: PortalJobSummary | null;
  timeline: { label: string; detail?: string; at?: string; actor: string }[];
  coverNote: string;
  workNotes: string;
  workerRating: number | null;
  workerReview: string;
  employerRating: number | null;
  employerReview: string;
}

export interface PortalWorkerSummary {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  address?: string;
  pincode?: string;
  governmentIdType?: string;
  governmentIdMasked?: string;
  skills: string[];
  experienceYears: number;
  availability: "available" | "unavailable";
  bio: string;
  status: PortalWorkerStatus;
  verified?: boolean;
  verificationStatus?: PortalVerificationStatus;
  verificationSubmittedAt?: string | null;
  verificationReviewedAt?: string | null;
  rejectionReason?: string;
  rating: number;
  reviewCount: number;
  completedJobs: number;
  registeredAt: string;
  suspensionReason: string;
  suspendedAt: string | null;
}

export interface PortalEmployerSummary {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  industry: string;
  city: string;
  state: string;
  address?: string;
  pincode?: string;
  governmentIdType?: string;
  governmentIdMasked?: string;
  website: string;
  companySize: string;
  about: string;
  status: PortalEmployerStatus;
  rating: number;
  reviewCount: number;
  verified: boolean;
  verificationStatus?: PortalVerificationStatus;
  verificationSubmittedAt?: string | null;
  verificationReviewedAt?: string | null;
  rejectionReason?: string;
  registeredAt: string;
  suspensionReason: string;
  suspendedAt: string | null;
}

export interface PortalJobSummary {
  id: string;
  title: string;
  description: string;
  category: string;
  location: string;
  salaryMin: number;
  salaryMax: number;
  salaryPeriod: string;
  jobType: string;
  skills?: string[];
  vacancies: number;
  lifecycleStatus: PortalJobLifecycle;
  moderationStatus: PortalModerationStatus;
  moderationReason?: string;
  moderatedAt?: string | null;
  moderatedBy?: { name: string; email: string };
  postedAt: string;
  expiresAt: string | null;
  applicationCount: number;
  employer: PortalEmployerSummary | null;
}

/** Reports filed against an account (for a job report: against the job's owner). */
export interface PortalAccountReports {
  total: number;
  open: number;
  items: {
    id: string;
    reference: string;
    status: PortalReportStatus;
    category: string;
    subjectType: "worker" | "employer" | "job" | "application";
    subjectLabel: string;
    priority: PortalReportPriority;
    submittedAt: string;
  }[];
}

export interface PortalStrikesSummary {
  activeCount: number;
  reviewFlag: boolean;
  items: {
    id: string;
    reportRef: string;
    reason: string;
    createdAt: string;
    expiresAt: string;
  }[];
}

export interface PortalReporterStanding {
  total90d: number;
  dismissed90d: number;
  dismissedPct: number;
  serialReporterFlag: boolean;
}

export interface PortalReportFlag {
  type: "serial_reporter" | "possible_retaliation";
  at: string;
  detail: string;
}

export interface PortalWorkerDetail extends PortalWorkerSummary {
  suspendedUntil?: string | null;
  experienceDetails?: string;
  serviceAreas?: string[];
  strikes?: PortalStrikesSummary;
  reportingActivity?: PortalReporterStanding;
  reports?: PortalAccountReports;
  verification?: PortalVerificationDetail;
  applications?: PortalApplicationSummary[];
  workHistory?: PortalWorkRecord[];
  stats?: {
    totalApplications: number;
    activeWork: number;
    completedWork: number;
    byStatus: Record<string, number>;
  };
  applicationStats?: Record<string, number>;
  jobCount?: number;
}

export interface PortalEmployerDetail extends PortalEmployerSummary {
  suspendedUntil?: string | null;
  strikes?: PortalStrikesSummary;
  reportingActivity?: PortalReporterStanding;
  reports?: PortalAccountReports;
  verification?: PortalVerificationDetail;
  jobs?: PortalJobSummary[];
  applications?: PortalApplicationSummary[];
  completedWork?: number;
  jobStats?: Record<string, number>;
  stats?: {
    totalJobs: number;
    activeJobs: number;
    totalApplications: number;
    completedWork: number;
    byStatus: Record<string, number>;
  };
}

export interface PortalJobDetail extends PortalJobSummary {
  applications?: PortalApplicationSummary[];
  stats?: {
    totalApplications: number;
    pending: number;
    hired: number;
    rejected: number;
    withdrawn: number;
  };
}

export interface PortalWorkRecord {
  id: string;
  workStatus: Exclude<PortalWorkStatus, "not_started">;
  workStartedAt?: string | null;
  workCompletedAt?: string | null;
  workCancelledAt?: string | null;
  appliedAt?: string | null;
  worker: Partial<PortalWorkerSummary> | null;
  employer: Partial<PortalEmployerSummary> | null;
  job: Partial<PortalJobSummary> | null;
  timeline?: { label: string; detail?: string; at?: string; actor: string }[];
  workNotes?: string;
  workerRating?: number | null;
  workerReview?: string;
  readOnly?: true;
}

export type PortalReportType = "report" | "appeal";

export interface PortalAppealInfo {
  kind?: "account_suspension" | "warning" | "job_suspension";
  accountType: "worker" | "employer";
  accountId: string;
  sourceReportId?: string | null;
  sourceReportRef?: string;
  jobId?: string | null;
  suspendedAt: string | null;
  decision: "approved" | "denied" | null;
  decidedAt: string | null;
  decisionNote: string;
}

/** Counts for the sidebar. A key is present only when the admin may open that screen. */
export interface PortalBadges {
  reports?: number;
  employers?: number;
  jobs?: number;
}

export type BulkEntity = "workers" | "employers" | "jobs";
export type BulkActionName = "approve" | "suspend";

export interface BulkResult {
  bulkId: string;
  entity: BulkEntity;
  action: BulkActionName;
  requested: number;
  succeeded: number;
  failed: number;
  results: { id: string; ok: boolean; error?: string }[];
}

export interface PortalReportSubject {
  kind: "worker" | "employer" | "job" | "application";
  account: {
    type: "worker" | "employer";
    id: string;
    name: string;
    contactName?: string;
    phone: string;
    email: string;
    location: string;
    status: string;
    suspensionReason: string;
    suspendedAt: string | null;
    suspendedUntil?: string | null;
    strikeCount?: number;
    strikeReviewFlag?: boolean;
    strikes?: PortalStrikesSummary["items"];
    pastActions?: { reportRef: string; kind: string; at: string }[];
    suggestedRung?: string;
    rating: number;
    completedJobs?: number;
    verified?: boolean;
    joinedAt: string;
    profilePath: string;
  } | null;
  job: {
    id: string;
    title: string;
    moderationStatus: string;
    lifecycleStatus: string;
    postedAt: string;
    profilePath: string;
  } | null;
  history: {
    id: string;
    reference: string;
    status: string;
    category: string;
    subjectType: string;
    subjectLabel: string;
    submittedAt: string;
  }[];
  totalOtherReports: number;
}

export type PortalReportAction = "warn" | "suspend_account" | "suspend_job";

export interface PortalReport {
  id: string;
  type: PortalReportType;
  appeal?: PortalAppealInfo;
  reference: string;
  category: string;
  reporterType: "worker" | "employer";
  reporterId?: string;
  reporterName: string;
  reporterEmail: string;
  reporterPhone?: string;
  /** The reported party: profile, history of other reports against them. Absent on appeals. */
  subject?: PortalReportSubject;
  subjectType: "worker" | "employer" | "job" | "application";
  subjectId: string;
  subjectLabel: string;
  description: string;
  attachments: { name: string; url: string }[];
  status: PortalReportStatus;
  priority: PortalReportPriority;
  /** Review deadline (24h critical, 48h high, 3 days medium, 7 days low). */
  dueAt?: string | null;
  /** Still open or under review after its deadline. */
  isOverdue?: boolean;
  isEscalated?: boolean;
  escalatedAt?: string | null;
  escalatedByName?: string;
  escalationReason?: string;
  isDisclosed?: boolean;
  reporterOutcomeMessage?: string;
  subjectOutcomeMessage?: string;
  outcome?: string;
  withdrawnAt?: string | null;
  reReviewRequestedAt?: string | null;
  reReviewReason?: string;
  subjectReply?: {
    text: string;
    createdAt: string;
    updatedAt: string;
    editCount: number;
  } | null;
  subjectJobFixedAt?: string | null;
  subjectJobFixedNote?: string;
  flags?: PortalReportFlag[];
  reporterStanding?: PortalReporterStanding;
  /** Where it is in its life: submitted, under_review, appeal_window or closed. */
  stage?: "submitted" | "under_review" | "appeal_window" | "closed";
  closedAt?: string | null;
  appealDeadline?: string | null;
  assignedTo?: { name: string; email: string };
  assignedToName: string;
  resolution: string;
  notes: { note: string; authorName: string; createdAt: string }[];
  timeline: { action: string; detail?: string; actor: string; at: string }[];
  submittedAt: string;
  resolvedAt: string | null;
  noteCount: number;
}

export interface PortalAnnouncement {
  id: string;
  title: string;
  body: string;
  audience: PortalAudience;
  status: PortalAnnouncementStatus;
  priority: "normal" | "important" | "urgent";
  scheduledAt: string | null;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: { name: string; email: string };
  delivery: {
    status: "not_sent" | "sent" | "failed";
    message?: string;
    attemptedAt?: string;
  };
}

export interface PortalAuditLog {
  id: string;
  adminId?: string;
  actorName: string;
  actorEmail: string;
  action: string;
  module: string;
  targetType: string;
  targetId: string;
  targetLabel: string;
  /** "action" for changes (also for old rows), "view" for reads, "export" for downloads. */
  type?: PortalAuditType;
  details?: Record<string, unknown>;
  /** Changed fields only, secrets already redacted by the server. */
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  ip: string;
  userAgent: string;
  occurredAt: string;
}

export interface PortalSettings {
  id: string;
  platform: {
    name: string;
    supportEmail: string;
    timezone: string;
    maintenanceMode: boolean;
    maintenanceMessage: string;
  };
  jobCategories: {
    name: string;
    slug: string;
    type?: string;
    active: boolean;
    imageUrl?: string | null;
    imageVersion?: number | null;
  }[];
  languages: string[];
  notifications: {
    emailEnabled: boolean;
    smsEnabled: boolean;
    announcementDigest: boolean;
    moderationAlerts: boolean;
  };
  moderation: {
    autoApproveJobs: boolean;
    requireReasonForSuspension: boolean;
    requireApprovalForNewEmployers: boolean;
    defaultReportPriority: PortalReportPriority;
    reportDeadlineHours?: {
      critical: number;
      high: number;
      medium: number;
      low: number;
    };
    appealWindowDays?: number;
    serialReporterMinReports?: number;
    serialReporterDismissedPct?: number;
  };
  jarvis: {
    enabled: boolean;
    voiceEnabled: boolean;
    languages: string[];
    analyticsRetentionDays: number;
    allowConversationReview: boolean;
  };
  security: {
    sessionHours: number;
    enforceMfaForAdmins: boolean;
    passwordMinLength: number;
    maxLoginAttemptsPer15Minutes: number;
  };
  updatedAt: string;
}

export interface PortalAdmin {
  id: string;
  name: string;
  email: string;
  role: "super_admin" | "staff_admin";
  accountType: "super_admin" | "staff_admin";
  permissions: string[];
  status: "active" | "deactivated";
  rawStatus: string;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  activeSessions: number;
}

export interface PortalAccount {
  id: string;
  name: string;
  email: string;
  accountType: "super_admin" | "staff_admin";
  status: string;
  permissions: string[];
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface TrendPoint {
  date: string;
  value: number;
}

export interface PortalDashboard {
  rangeDays: number;
  generatedAt: string;
  stats: {
    totalWorkers: number;
    totalEmployers: number;
    totalJobs: number;
    activeJobs: number;
    pendingJobs: number;
    totalApplications: number;
    pendingApplications: number;
    activeWork: number;
    completedWork: number;
    suspendedAccounts: number;
    suspendedWorkers: number;
    suspendedEmployers: number;
  };
  trends: {
    workers: TrendPoint[];
    employers: TrendPoint[];
    jobs: TrendPoint[];
    applications: TrendPoint[];
  };
  growth: { date: string; workers: number; employers: number; jobs: number }[];
  categories: { name: string; value: number }[];
  workBreakdown: { name: string; value: number }[];
  topLocations: { name: string; value: number }[];
  recent: {
    workers: PortalWorkerSummary[];
    employers: PortalEmployerSummary[];
    jobs: PortalJobSummary[];
    applications: PortalApplicationSummary[];
    activities: PortalAuditLog[];
  };
  demoData: false;
}

export interface PortalAnalytics {
  range: { from: string; to: string; days: number };
  series: {
    workers: TrendPoint[];
    employers: TrendPoint[];
    jobs: TrendPoint[];
    applications: TrendPoint[];
    growth: {
      date: string;
      workers: number;
      employers: number;
      jobs: number;
    }[];
  };
  categories: { name: string; value: number }[];
  locations: { name: string; value: number }[];
  applicationFunnel: { name: string; value: number }[];
  workStatuses: { name: string; value: number }[];
  conversion: {
    totalApplications: number;
    hired: number;
    hiredRate: number;
    workStarted: number;
    completed: number;
    completionRate: number;
  };
  revenue: { available: false; message: string };
  demoData: false;
}

export interface PortalJarvis {
  rangeDays: number;
  privacy: {
    aggregateOnly: boolean;
    conversationContentExposed: boolean;
    note: string;
  };
  summary: {
    totalInteractions: number;
    failedRequests: number;
    successRate: number;
    avgResponseMs: number;
    minResponseMs: number;
    maxResponseMs: number;
  };
  daily: { date: string; interactions: number }[];
  languages: { name: string; value: number }[];
  userTypes: { name: string; value: number }[];
  inputModes: { name: string; value: number }[];
  intents: { name: string; value: number; successRate: number }[];
  recentFailures: {
    intent: string;
    language: string;
    userType: string;
    inputMode: string;
    errorCode?: string;
    occurredAt: string;
    responseTimeMs: number;
  }[];
  historical?: { conversations: number; assistantMessages: number };
  telemetryCoverage?: { eventsRecorded: number; note: string };
  demoData: false;
}

export interface PortalAuditOptions {
  types?: PortalAuditType[];
  modules: string[];
  actions: string[];
  admins: { id: string; name: string; email: string }[];
}
