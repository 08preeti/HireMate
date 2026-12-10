// Typed client for the hybrid Admin portal API (/api/admin/portal).
// All requests go through adminApi.ts so cookie/CSRF/refresh handling stays in one place.
import { adminPortalDownload, adminPortalRequest } from "./adminApi";
import type {
  ApiEnvelope,
  BulkActionName,
  BulkEntity,
  BulkResult,
  PortalBadges,
  Paginated,
  PortalAccount,
  PortalAdmin,
  PortalAnalytics,
  PortalAnnouncement,
  PortalAuditLog,
  PortalAuditOptions,
  PortalDashboard,
  PortalEmployerDetail,
  PortalEmployerStatus,
  PortalEmployerSummary,
  PortalJarvis,
  PortalJobDetail,
  PortalJobSummary,
  PortalReport,
  PortalReportAction,
  PortalSettings,
  PortalWorkRecord,
  PortalWorkerDetail,
  PortalWorkerSummary,
} from "@/types/adminPortal";

type QueryValue = string | number | boolean | undefined | null;

export function toQuery(query: Record<string, QueryValue> = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

const enc = (id: string) => encodeURIComponent(id);

export const portalBadgesApi = {
  get: () => adminPortalRequest<ApiEnvelope<PortalBadges>>("GET", "/badges"),
};

/** Bulk approve / suspend. Items succeed or fail independently; read `results`. */
export const portalBulkApi = {
  run: (entity: BulkEntity, input: { action: BulkActionName; ids: string[]; reason?: string }) =>
    adminPortalRequest<ApiEnvelope<BulkResult> & { message: string }>("POST", `/bulk/${entity}`, {
      ...input,
      confirmation: true,
    }),
};

/** CSV of the current filters (page / limit are ignored by the server). Needs users.export / jobs.export. */
export const portalExportApi = {
  download: (entity: BulkEntity, query: Record<string, QueryValue> = {}) =>
    adminPortalDownload(`/${entity}/export${toQuery(query)}`),
};

export const portalDashboardApi = {
  overview: (days = 30) =>
    adminPortalRequest<ApiEnvelope<PortalDashboard>>("GET", `/dashboard${toQuery({ days })}`),
};

export const portalAnalyticsApi = {
  get: (query: { from?: string; to?: string; days?: number }) =>
    adminPortalRequest<ApiEnvelope<PortalAnalytics>>("GET", `/analytics${toQuery(query)}`),
  download: (type: "workers" | "employers" | "jobs" | "applications", query: { from?: string; to?: string } = {}) =>
    adminPortalDownload(`/analytics/export${toQuery({ type, ...query })}`),
};

export const portalWorkersApi = {
  list: (query: Record<string, QueryValue> = {}) =>
    adminPortalRequest<Paginated<PortalWorkerSummary>>("GET", `/workers${toQuery(query)}`),
  get: (id: string) =>
    adminPortalRequest<ApiEnvelope<PortalWorkerDetail>>("GET", `/workers/${enc(id)}`),
  approve: (id: string, reason?: string) =>
    adminPortalRequest<ApiEnvelope<{ status: string; verificationStatus: string; verified: boolean }>>(
      "POST",
      `/workers/${enc(id)}/approve`,
      { reason },
    ),
  reject: (id: string, reason: string) =>
    adminPortalRequest<ApiEnvelope<{ status: string; verificationStatus: string; verified: boolean }>>(
      "POST",
      `/workers/${enc(id)}/reject`,
      { reason },
    ),
  requestInfo: (id: string, input: { message: string; missingFields?: string[]; reuploadDocIds?: string[] }) =>
    adminPortalRequest<ApiEnvelope<{ verificationStatus: string }>>(
      "POST",
      `/workers/${enc(id)}/request-info`,
      input,
    ),
  fetchDocumentBlobUrl: async (workerId: string, docId: string): Promise<string> => {
    const blob = await adminPortalDownload(`/workers/${enc(workerId)}/documents/${enc(docId)}`);
    return URL.createObjectURL(blob);
  },
  suspend: (id: string, reason: string) =>
    adminPortalRequest<ApiEnvelope<PortalWorkerSummary>>("POST", `/workers/${enc(id)}/suspend`, {
      reason,
      confirmation: true,
    }),
  reactivate: (id: string) =>
    adminPortalRequest<ApiEnvelope<PortalWorkerSummary>>("POST", `/workers/${enc(id)}/reactivate`, {}),
};

export const portalEmployersApi = {
  list: (query: Record<string, QueryValue> = {}) =>
    adminPortalRequest<Paginated<PortalEmployerSummary>>("GET", `/employers${toQuery(query)}`),
  get: (id: string) =>
    adminPortalRequest<ApiEnvelope<PortalEmployerDetail>>("GET", `/employers/${enc(id)}`),
  suspend: (id: string, reason: string) =>
    adminPortalRequest<ApiEnvelope<PortalEmployerSummary>>("POST", `/employers/${enc(id)}/suspend`, {
      reason,
      confirmation: true,
    }),
  reactivate: (id: string) =>
    adminPortalRequest<ApiEnvelope<PortalEmployerSummary>>("POST", `/employers/${enc(id)}/reactivate`, {}),
  approve: (id: string, reason?: string) =>
    adminPortalRequest<ApiEnvelope<{ status: PortalEmployerStatus; verified: boolean }>>(
      "POST",
      `/employers/${enc(id)}/approve`,
      { reason },
    ),
  reject: (id: string, reason: string) =>
    adminPortalRequest<ApiEnvelope<{ status: PortalEmployerStatus }>>("POST", `/employers/${enc(id)}/reject`, {
      reason,
    }),
  requestInfo: (id: string, input: { message: string; missingFields?: string[]; reuploadDocIds?: string[] }) =>
    adminPortalRequest<ApiEnvelope<{ verificationStatus: string }>>(
      "POST",
      `/employers/${enc(id)}/request-info`,
      input,
    ),
  fetchDocumentBlobUrl: async (employerId: string, docId: string): Promise<string> => {
    const blob = await adminPortalDownload(`/employers/${enc(employerId)}/documents/${enc(docId)}`);
    return URL.createObjectURL(blob);
  },
};

export const portalJobsApi = {
  list: (query: Record<string, QueryValue> = {}) =>
    adminPortalRequest<Paginated<PortalJobSummary>>("GET", `/jobs${toQuery(query)}`),
  get: (id: string) =>
    adminPortalRequest<ApiEnvelope<PortalJobDetail>>("GET", `/jobs/${enc(id)}`),
  moderate: (id: string, input: { action: "approve" | "reject" | "suspend" | "restore"; reason?: string }) =>
    adminPortalRequest<ApiEnvelope<{ moderationStatus: string; lifecycleStatus: string }>>(
      "POST",
      `/jobs/${enc(id)}/moderate`,
      { ...input, confirmation: true },
    ),
};

export const portalApplicationsApi = {
  list: (query: Record<string, QueryValue> = {}) =>
    adminPortalRequest<Paginated<import("@/types/adminPortal").PortalApplicationSummary>>(
      "GET",
      `/applications${toQuery(query)}`,
    ),
  get: (id: string) =>
    adminPortalRequest<ApiEnvelope<import("@/types/adminPortal").PortalApplicationSummary>>(
      "GET",
      `/applications/${enc(id)}`,
    ),
};

export const portalWorkApi = {
  list: (query: Record<string, QueryValue> = {}) =>
    adminPortalRequest<Paginated<PortalWorkRecord>>("GET", `/work${toQuery(query)}`),
  get: (id: string) =>
    adminPortalRequest<ApiEnvelope<PortalWorkRecord>>("GET", `/work/${enc(id)}`),
};

export const portalReportsApi = {
  list: (query: Record<string, QueryValue> = {}) =>
    adminPortalRequest<Paginated<PortalReport>>("GET", `/reports${toQuery(query)}`),
  get: (id: string) => adminPortalRequest<ApiEnvelope<PortalReport>>("GET", `/reports/${enc(id)}`),
  setStatus: (
    id: string,
    input: {
      status: "under_review" | "resolved" | "rejected";
      note?: string;
      resolution?: string;
      reporterMessage?: string;
      subjectMessage?: string;
    },
  ) =>
    adminPortalRequest<ApiEnvelope<{ status: string }>>("POST", `/reports/${enc(id)}/status`, input),
  addNote: (id: string, note: string) =>
    adminPortalRequest<ApiEnvelope<{ note: string; authorName: string }>>("POST", `/reports/${enc(id)}/notes`, { note }),
  decideAppeal: (id: string, input: { decision: "approve" | "deny"; message?: string }) =>
    adminPortalRequest<ApiEnvelope<{ status: string; decision: string }>>("POST", `/reports/${enc(id)}/appeal-decision`, {
      ...input,
      confirmation: true,
    }),
  assign: (id: string, input: { assignToSelf?: boolean; adminId?: string } = {}) =>
    adminPortalRequest<ApiEnvelope<{ assignedToName: string }>>("POST", `/reports/${enc(id)}/assign`, input),
  /** Act on the reported party: warn, suspend their account (7d/30d/permanent), or suspend the reported job. */
  act: (
    id: string,
    input: {
      action: PortalReportAction;
      message?: string;
      reason?: string;
      duration?: "7d" | "30d" | "permanent";
      confirmation?: boolean;
    },
  ) =>
    adminPortalRequest<ApiEnvelope<{ action: string; status: string }>>("POST", `/reports/${enc(id)}/action`, input),
  escalate: (id: string, reason?: string) =>
    adminPortalRequest<ApiEnvelope<{ escalatedAt: string; escalationReason: string }>>("POST", `/reports/${enc(id)}/escalate`, { reason }),
  disclose: (id: string, message: string) =>
    adminPortalRequest<ApiEnvelope<{ isDisclosed: boolean; status: string }>>("POST", `/reports/${enc(id)}/disclose`, { message }),
  askSide: (id: string, message: string) =>
    adminPortalRequest<ApiEnvelope<{ isDisclosed: boolean; status: string }>>("POST", `/reports/${enc(id)}/ask-side`, { message }),
  reopen: (id: string, reason: string) =>
    adminPortalRequest<ApiEnvelope<{ status: string; dueAt: string }>>("POST", `/reports/${enc(id)}/reopen`, { reason }),
  changeCategory: (id: string, category: string) =>
    adminPortalRequest<ApiEnvelope<{ category: string; priority: string; dueAt: string; isDisclosed: boolean }>>(
      "POST",
      `/reports/${enc(id)}/category`,
      { category },
    ),
};

export const portalAnnouncementsApi = {
  list: (query: Record<string, QueryValue> = {}) =>
    adminPortalRequest<Paginated<PortalAnnouncement>>("GET", `/announcements${toQuery(query)}`),
  get: (id: string) =>
    adminPortalRequest<ApiEnvelope<PortalAnnouncement>>("GET", `/announcements/${enc(id)}`),
  create: (input: Partial<PortalAnnouncement> & { status?: string }) =>
    adminPortalRequest<ApiEnvelope<PortalAnnouncement>>("POST", "/announcements", input),
  update: (id: string, input: Partial<PortalAnnouncement>) =>
    adminPortalRequest<ApiEnvelope<PortalAnnouncement>>("PATCH", `/announcements/${enc(id)}`, input),
  publish: (id: string) =>
    adminPortalRequest<ApiEnvelope<PortalAnnouncement>>("POST", `/announcements/${enc(id)}/publish`, {}),
  schedule: (id: string, scheduledAt: string) =>
    adminPortalRequest<ApiEnvelope<PortalAnnouncement>>("POST", `/announcements/${enc(id)}/schedule`, { scheduledAt }),
  archive: (id: string) =>
    adminPortalRequest<ApiEnvelope<{ status: string }>>("POST", `/announcements/${enc(id)}/archive`, {}),
  remove: (id: string) =>
    adminPortalRequest<ApiEnvelope<{ deleted: boolean }>>("DELETE", `/announcements/${enc(id)}`),
};

export interface PortalCategoryImageResult {
  slug: string;
  imageUrl: string | null;
  imageVersion?: number | null;
  contentType?: string;
  sizeBytes?: number;
  updatedAt?: string;
  removed?: boolean;
}

export const portalSettingsApi = {
  get: () => adminPortalRequest<ApiEnvelope<PortalSettings>>("GET", "/settings"),
  update: (input: Record<string, unknown>) =>
    adminPortalRequest<ApiEnvelope<PortalSettings>>("PUT", "/settings", input),
  uploadCategoryImage: (slug: string, input: { image: string; filename?: string }) =>
    adminPortalRequest<ApiEnvelope<PortalCategoryImageResult>>(
      "PUT",
      `/settings/categories/${enc(slug)}/image`,
      input,
    ),
  removeCategoryImage: (slug: string) =>
    adminPortalRequest<ApiEnvelope<PortalCategoryImageResult>>(
      "DELETE",
      `/settings/categories/${enc(slug)}/image`,
    ),
};

export const portalAuditApi = {
  list: (query: Record<string, QueryValue> = {}) =>
    adminPortalRequest<Paginated<PortalAuditLog>>("GET", `/audit${toQuery(query)}`),
  get: (id: string) =>
    adminPortalRequest<ApiEnvelope<PortalAuditLog>>("GET", `/audit/${enc(id)}`),
  options: () => adminPortalRequest<ApiEnvelope<PortalAuditOptions>>("GET", "/audit/options"),
};

export const portalJarvisApi = {
  overview: (days = 30) =>
    adminPortalRequest<ApiEnvelope<PortalJarvis>>("GET", `/jarvis${toQuery({ days })}`),
};

export interface AdminRolePreset {
  key: "moderator" | "admin";
  label: string;
  permissions: string[];
}

export const portalAdminsApi = {
  list: (query: Record<string, QueryValue> = {}) =>
    adminPortalRequest<Paginated<PortalAdmin>>("GET", `/admins${toQuery(query)}`),
  permissions: () =>
    adminPortalRequest<ApiEnvelope<string[]> & { presets?: AdminRolePreset[] }>("GET", "/admins/permissions"),
  create: (input: { name: string; email: string; password: string; permissions: string[]; preset?: string }) =>
    adminPortalRequest<ApiEnvelope<PortalAdmin>>("POST", "/admins", input),
  update: (id: string, input: { name?: string; email?: string; permissions?: string[]; preset?: string }) =>
    adminPortalRequest<ApiEnvelope<PortalAdmin>>("PATCH", `/admins/${enc(id)}`, input),
  toggle: (id: string) =>
    adminPortalRequest<ApiEnvelope<{ status: string }>>("POST", `/admins/${enc(id)}/toggle`, {}),
  revokeSessions: (id: string) =>
    adminPortalRequest<ApiEnvelope<{ revoked: boolean }>>("POST", `/admins/${enc(id)}/revoke-sessions`, {}),
  resetPassword: (id: string, newPassword: string) =>
    adminPortalRequest<ApiEnvelope<{ reset: boolean }>>("POST", `/admins/${enc(id)}/reset-password`, { newPassword }),
  activity: (id: string, query: Record<string, QueryValue> = {}) =>
    adminPortalRequest<{ success: true; admin: PortalAdmin; data: PortalAuditLog[]; pagination: import("@/types/adminPortal").Pagination }>(
      "GET",
      `/admins/${enc(id)}/activity${toQuery(query)}`,
    ),
};

export const portalAccountApi = {
  get: () => adminPortalRequest<ApiEnvelope<PortalAccount>>("GET", "/account"),
  update: (input: { name?: string; email?: string }) =>
    adminPortalRequest<ApiEnvelope<PortalAccount>>("PATCH", "/account", input),
  changePassword: (input: { currentPassword: string; newPassword: string }) =>
    adminPortalRequest<ApiEnvelope<{ changed: boolean }>>("POST", "/account/password", input),
};
