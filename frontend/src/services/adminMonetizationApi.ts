import { adminPortalRequest } from "./adminApi";
import { toQuery } from "./adminPortalApi";
import type {
  EmployerSubscriptionPlan,
  FeaturedJobPlan,
  PaymentRecord,
  WorkerCreditPlan,
} from "@/types/monetization";

export const adminMonetizationApi = {
  overview: () =>
    adminPortalRequest<{ success: boolean; data: any }>("GET", "/monetization/overview"),

  // Worker Plans
  listWorkerPlans: (includeArchived = true) =>
    adminPortalRequest<{ success: boolean; items: WorkerCreditPlan[] }>(
      "GET",
      `/monetization/worker-plans${toQuery({ includeArchived })}`,
    ),
  createWorkerPlan: (body: Partial<WorkerCreditPlan>) =>
    adminPortalRequest<{ success: boolean; item: WorkerCreditPlan }>(
      "POST",
      "/monetization/worker-plans",
      body,
    ),
  updateWorkerPlan: (id: string, body: Partial<WorkerCreditPlan>) =>
    adminPortalRequest<{ success: boolean; item: WorkerCreditPlan }>(
      "PUT",
      `/monetization/worker-plans/${encodeURIComponent(id)}`,
      body,
    ),

  // Employer Plans
  listEmployerPlans: (includeArchived = true) =>
    adminPortalRequest<{ success: boolean; items: EmployerSubscriptionPlan[] }>(
      "GET",
      `/monetization/employer-plans${toQuery({ includeArchived })}`,
    ),
  createEmployerPlan: (body: Partial<EmployerSubscriptionPlan>) =>
    adminPortalRequest<{ success: boolean; item: EmployerSubscriptionPlan }>(
      "POST",
      "/monetization/employer-plans",
      body,
    ),
  updateEmployerPlan: (id: string, body: Partial<EmployerSubscriptionPlan>) =>
    adminPortalRequest<{ success: boolean; item: EmployerSubscriptionPlan }>(
      "PUT",
      `/monetization/employer-plans/${encodeURIComponent(id)}`,
      body,
    ),

  // Featured Job Plans
  listFeaturedPlans: (includeArchived = true) =>
    adminPortalRequest<{ success: boolean; items: FeaturedJobPlan[] }>(
      "GET",
      `/monetization/featured-plans${toQuery({ includeArchived })}`,
    ),
  createFeaturedPlan: (body: Partial<FeaturedJobPlan>) =>
    adminPortalRequest<{ success: boolean; item: FeaturedJobPlan }>(
      "POST",
      "/monetization/featured-plans",
      body,
    ),
  updateFeaturedPlan: (id: string, body: Partial<FeaturedJobPlan>) =>
    adminPortalRequest<{ success: boolean; item: FeaturedJobPlan }>(
      "PUT",
      `/monetization/featured-plans/${encodeURIComponent(id)}`,
      body,
    ),
  featuredPurchases: () =>
    adminPortalRequest<{
      success: boolean;
      purchases: any[];
      totalRevenue: number;
      totalPurchases: number;
    }>("GET", "/monetization/featured-purchases"),

  // Worker Credits
  searchWorkerCredits: (q = "", page = 1) =>
    adminPortalRequest<{
      success: boolean;
      items: any[];
      total: number;
      page: number;
      limit: number;
    }>("GET", `/monetization/workers${toQuery({ q, page })}`),
  workerCreditDetail: (workerId: string) =>
    adminPortalRequest<any>(
      "GET",
      `/monetization/workers/${encodeURIComponent(workerId)}`,
    ),
  adjustWorkerCredits: (
    workerId: string,
    body: {
      adjustmentType: "add" | "deduct" | "bonus" | "refund";
      credits: number;
      reason: string;
    },
  ) =>
    adminPortalRequest<{ success: boolean; balance: any }>(
      "POST",
      `/monetization/workers/${encodeURIComponent(workerId)}/adjust`,
      body,
    ),

  // Employer Subscriptions
  searchEmployerSubscriptions: (q = "", page = 1) =>
    adminPortalRequest<{
      success: boolean;
      items: any[];
      total: number;
      page: number;
      limit: number;
    }>("GET", `/monetization/employers${toQuery({ q, page })}`),
  employerSubscriptionDetail: (employerId: string) =>
    adminPortalRequest<any>(
      "GET",
      `/monetization/employers/${encodeURIComponent(employerId)}`,
    ),
  manageEmployerSubscription: (
    employerId: string,
    body: {
      action: "extend" | "change_plan" | "suspend" | "reactivate";
      planId?: string;
      extendDays?: number;
      reason: string;
    },
  ) =>
    adminPortalRequest<{ success: boolean; subscription: any }>(
      "POST",
      `/monetization/employers/${encodeURIComponent(employerId)}/manage`,
      body,
    ),

  // Payments & Refunds
  listPayments: (query: Record<string, string | number | undefined> = {}) =>
    adminPortalRequest<{
      success: boolean;
      items: PaymentRecord[];
      total: number;
      page: number;
      limit: number;
    }>("GET", `/monetization/payments${toQuery(query)}`),
  listRefunds: (page = 1) =>
    adminPortalRequest<{
      success: boolean;
      items: any[];
      total: number;
      page: number;
      limit: number;
    }>("GET", `/monetization/refunds${toQuery({ page })}`),
  createRefund: (body: { paymentId: string; amount?: number; reason: string }) =>
    adminPortalRequest<{ success: boolean; refund: any }>(
      "POST",
      "/monetization/refunds",
      body,
    ),

  // Analytics & Audit Logs
  analytics: (days = 30) =>
    adminPortalRequest<{ success: boolean; data: any }>(
      "GET",
      `/monetization/analytics${toQuery({ days })}`,
    ),
  auditLogs: (page = 1) =>
    adminPortalRequest<{
      success: boolean;
      items: any[];
      total: number;
      page: number;
      limit: number;
    }>("GET", `/monetization/audit-logs${toQuery({ page })}`),
};
