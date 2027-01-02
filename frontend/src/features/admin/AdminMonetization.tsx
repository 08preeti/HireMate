"use client";

import { useEffect, useState } from "react";
import {
  FiCreditCard,
  FiDollarSign,
  FiEdit2,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiStar,
  FiUsers,
} from "react-icons/fi";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  SectionCard,
  StatCard,
  formatDateTime,
  formatNumber,
} from "@/components/admin/portal/PortalUI";
import { adminMonetizationApi } from "@/services/adminMonetizationApi";
import { toast } from "@/components/ui/Toast";
import type {
  EmployerSubscriptionPlan,
  FeaturedJobPlan,
  PaymentRecord,
  WorkerCreditPlan,
} from "@/types/monetization";

type TabKey =
  | "overview"
  | "worker-plans"
  | "employer-plans"
  | "featured-plans"
  | "worker-credits"
  | "employer-subs"
  | "payments"
  | "refunds"
  | "analytics"
  | "audit-logs";

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: "overview", label: "Overview" },
  { key: "worker-plans", label: "Worker Plans" },
  { key: "employer-plans", label: "Employer Plans" },
  { key: "featured-plans", label: "Featured Plans" },
  { key: "worker-credits", label: "Worker Credits" },
  { key: "employer-subs", label: "Employer Subs" },
  { key: "payments", label: "Payments" },
  { key: "refunds", label: "Refunds" },
  { key: "analytics", label: "Analytics" },
  { key: "audit-logs", label: "Audit Logs" },
];

export default function AdminMonetization() {
  const [tab, setTab] = useState<TabKey>("overview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Overview
  const [overview, setOverview] = useState<any>(null);

  // Plans
  const [workerPlans, setWorkerPlans] = useState<WorkerCreditPlan[]>([]);
  const [employerPlans, setEmployerPlans] = useState<EmployerSubscriptionPlan[]>([]);
  const [featuredPlans, setFeaturedPlans] = useState<FeaturedJobPlan[]>([]);
  const [featuredPurchases, setFeaturedPurchases] = useState<any[]>([]);
  const [featuredRevenue, setFeaturedRevenue] = useState(0);

  // Worker credits
  const [workerQuery, setWorkerQuery] = useState("");
  const [workerList, setWorkerList] = useState<any[]>([]);
  const [selectedWorker, setSelectedWorker] = useState<any>(null);
  const [creditAdj, setCreditAdj] = useState<{
    adjustmentType: "add" | "deduct" | "bonus" | "refund";
    credits: string;
    reason: string;
  }>({ adjustmentType: "add", credits: "", reason: "" });

  // Employer subs
  const [empQuery, setEmpQuery] = useState("");
  const [empList, setEmpList] = useState<any[]>([]);
  const [selectedEmployer, setSelectedEmployer] = useState<any>(null);
  const [subAction, setSubAction] = useState<{
    action: "extend" | "change_plan" | "suspend" | "reactivate";
    planId: string;
    extendDays: string;
    reason: string;
  }>({ action: "extend", planId: "", extendDays: "30", reason: "" });

  // Payments & Refunds
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [payFilter, setPayFilter] = useState({ q: "", status: "", userType: "" });
  const [refunds, setRefunds] = useState<any[]>([]);
  const [refundModal, setRefundModal] = useState<PaymentRecord | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [refundAmount, setRefundAmount] = useState("");

  // Analytics & Audit
  const [analytics, setAnalytics] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Plan editor modals (inline forms)
  const [editingWorkerPlan, setEditingWorkerPlan] = useState<Partial<WorkerCreditPlan> | null>(null);
  const [editingEmployerPlan, setEditingEmployerPlan] = useState<Partial<EmployerSubscriptionPlan> | null>(null);
  const [editingFeaturedPlan, setEditingFeaturedPlan] = useState<Partial<FeaturedJobPlan> | null>(null);

  const loadTab = async (targetTab: TabKey = tab) => {
    setLoading(true);
    setError(null);
    try {
      if (targetTab === "overview") {
        const res = await adminMonetizationApi.overview();
        setOverview(res.data);
      } else if (targetTab === "worker-plans") {
        const res = await adminMonetizationApi.listWorkerPlans(true);
        setWorkerPlans(res.items || []);
      } else if (targetTab === "employer-plans") {
        const res = await adminMonetizationApi.listEmployerPlans(true);
        setEmployerPlans(res.items || []);
      } else if (targetTab === "featured-plans") {
        const [pRes, purRes] = await Promise.all([
          adminMonetizationApi.listFeaturedPlans(true),
          adminMonetizationApi.featuredPurchases(),
        ]);
        setFeaturedPlans(pRes.items || []);
        setFeaturedPurchases(purRes.purchases || []);
        setFeaturedRevenue(purRes.totalRevenue || 0);
      } else if (targetTab === "worker-credits") {
        const res = await adminMonetizationApi.searchWorkerCredits(workerQuery, 1);
        setWorkerList(res.items || []);
      } else if (targetTab === "employer-subs") {
        const [res, plansRes] = await Promise.all([
          adminMonetizationApi.searchEmployerSubscriptions(empQuery, 1),
          adminMonetizationApi.listEmployerPlans(false),
        ]);
        setEmpList(res.items || []);
        setEmployerPlans(plansRes.items || []);
      } else if (targetTab === "payments") {
        const res = await adminMonetizationApi.listPayments({
          q: payFilter.q || undefined,
          status: payFilter.status || undefined,
          userType: payFilter.userType || undefined,
        });
        setPayments(res.items || []);
      } else if (targetTab === "refunds") {
        const [rRes, pRes] = await Promise.all([
          adminMonetizationApi.listRefunds(1),
          adminMonetizationApi.listPayments({ status: "paid" }),
        ]);
        setRefunds(rRes.items || []);
        setPayments(pRes.items || []);
      } else if (targetTab === "analytics") {
        const res = await adminMonetizationApi.analytics(30);
        setAnalytics(res.data);
      } else if (targetTab === "audit-logs") {
        const res = await adminMonetizationApi.auditLogs(1);
        setAuditLogs(res.items || []);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load monetization data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTab(tab);
  }, [tab]);

  // ── Handlers ────────────────────────────────────────────────────────────────

  const saveWorkerPlan = async () => {
    if (!editingWorkerPlan) return;
    try {
      if (editingWorkerPlan._id) {
        await adminMonetizationApi.updateWorkerPlan(editingWorkerPlan._id, editingWorkerPlan);
        toast("Worker plan updated", "success");
      } else {
        await adminMonetizationApi.createWorkerPlan(editingWorkerPlan);
        toast("Worker plan created", "success");
      }
      setEditingWorkerPlan(null);
      void loadTab("worker-plans");
    } catch (err: any) {
      toast(err?.message || "Failed to save worker plan", "error");
    }
  };

  const saveEmployerPlan = async () => {
    if (!editingEmployerPlan) return;
    try {
      if (editingEmployerPlan._id) {
        await adminMonetizationApi.updateEmployerPlan(editingEmployerPlan._id, editingEmployerPlan);
        toast("Employer plan updated", "success");
      } else {
        await adminMonetizationApi.createEmployerPlan(editingEmployerPlan);
        toast("Employer plan created", "success");
      }
      setEditingEmployerPlan(null);
      void loadTab("employer-plans");
    } catch (err: any) {
      toast(err?.message || "Failed to save employer plan", "error");
    }
  };

  const saveFeaturedPlan = async () => {
    if (!editingFeaturedPlan) return;
    try {
      if (editingFeaturedPlan._id) {
        await adminMonetizationApi.updateFeaturedPlan(editingFeaturedPlan._id, editingFeaturedPlan);
        toast("Featured package updated", "success");
      } else {
        await adminMonetizationApi.createFeaturedPlan(editingFeaturedPlan);
        toast("Featured package created", "success");
      }
      setEditingFeaturedPlan(null);
      void loadTab("featured-plans");
    } catch (err: any) {
      toast(err?.message || "Failed to save featured package", "error");
    }
  };

  const submitCreditAdjustment = async () => {
    if (!selectedWorker?.worker?._id) return;
    try {
      await adminMonetizationApi.adjustWorkerCredits(selectedWorker.worker._id, {
        adjustmentType: creditAdj.adjustmentType,
        credits: Number(creditAdj.credits),
        reason: creditAdj.reason,
      });
      toast("Worker credits adjusted and audited", "success");
      setCreditAdj({ adjustmentType: "add", credits: "", reason: "" });
      const detail = await adminMonetizationApi.workerCreditDetail(selectedWorker.worker._id);
      setSelectedWorker(detail);
      void loadTab("worker-credits");
    } catch (err: any) {
      toast(err?.message || "Adjustment failed", "error");
    }
  };

  const submitEmployerSubAction = async () => {
    if (!selectedEmployer?.employer?._id) return;
    try {
      await adminMonetizationApi.manageEmployerSubscription(selectedEmployer.employer._id, {
        action: subAction.action,
        planId: subAction.planId || undefined,
        extendDays: subAction.extendDays ? Number(subAction.extendDays) : undefined,
        reason: subAction.reason,
      });
      toast("Employer subscription updated and audited", "success");
      setSubAction((prev) => ({ ...prev, reason: "" }));
      const detail = await adminMonetizationApi.employerSubscriptionDetail(
        selectedEmployer.employer._id,
      );
      setSelectedEmployer(detail);
      void loadTab("employer-subs");
    } catch (err: any) {
      toast(err?.message || "Subscription update failed", "error");
    }
  };

  const submitRefund = async () => {
    if (!refundModal) return;
    try {
      await adminMonetizationApi.createRefund({
        paymentId: refundModal._id,
        amount: refundAmount ? Number(refundAmount) : undefined,
        reason: refundReason,
      });
      toast("Refund processed via Razorpay", "success");
      setRefundModal(null);
      setRefundReason("");
      setRefundAmount("");
      void loadTab("refunds");
    } catch (err: any) {
      toast(err?.message || "Refund failed", "error");
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Subscription & Monetization"
        description="Manage worker credit packs, employer monthly plans, featured job boosts, payments, and refunds."
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<FiRefreshCw size={13} />}
            onClick={() => void loadTab(tab)}
            loading={loading}
          >
            Refresh
          </Button>
        }
      />

      {/* 10-Tab Bar */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === t.key
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <Card>
          <ErrorState message={error} onRetry={() => void loadTab(tab)} />
        </Card>
      )}

      {/* 1. OVERVIEW */}
      {tab === "overview" && overview && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Net Revenue"
              value={`₹${formatNumber(overview.totalSuccessfulPaymentRevenue)}`}
              icon={FiDollarSign}
              hint="Worker + Employer + Featured"
            />
            <StatCard
              label="Worker Credit Revenue"
              value={`₹${formatNumber(overview.revenueBreakdown?.workerRevenue?.net || 0)}`}
              icon={FiCreditCard}
              hint={`${overview.workersWithPurchasedCredits} paying workers`}
            />
            <StatCard
              label="Employer Subscription Revenue"
              value={`₹${formatNumber(overview.revenueBreakdown?.employerSubscriptionRevenue?.net || 0)}`}
              icon={FiUsers}
              hint={`${overview.employersWithActivePaidSubscriptions} active paid subs`}
            />
            <StatCard
              label="Featured Job Revenue"
              value={`₹${formatNumber(overview.revenueBreakdown?.featuredJobRevenue?.net || 0)}`}
              icon={FiStar}
              hint={`${overview.totalFeaturedJobPurchases} boosts purchased`}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={FiUsers} label="Registered Workers" value={formatNumber(overview.totalRegisteredWorkers)} />
            <StatCard icon={FiUsers} label="Registered Employers" value={formatNumber(overview.totalRegisteredEmployers)} />
            <StatCard
              icon={FiCreditCard}
              label="Credits Purchased / Consumed"
              value={`${formatNumber(overview.totalCreditsPurchased)} / ${formatNumber(overview.totalCreditsConsumed)}`}
              hint={`${formatNumber(overview.totalExpiredCredits)} expired`}
            />
            <StatCard
              icon={FiStar}
              label="Active Plans (Worker / Employer)"
              value={`${overview.totalActiveWorkerPlans} / ${overview.totalActiveEmployerPlans}`}
            />
          </div>

          <SectionCard title="Recent Transactions">
            {!overview.recentTransactions?.length ? (
              <EmptyState title="No transactions yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Customer</th>
                      <th className="py-2 pr-3">Purpose</th>
                      <th className="py-2 pr-3">Plan</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {overview.recentTransactions.map((p: any) => (
                      <tr key={p._id}>
                        <td className="py-2 pr-3 font-medium text-slate-900">
                          {p.worker?.name || p.employer?.companyName || p.userType}
                        </td>
                        <td className="py-2 pr-3 capitalize">{p.purpose?.replace(/_/g, " ")}</td>
                        <td className="py-2 pr-3">{p.planSnapshot?.name || "—"}</td>
                        <td className="py-2 pr-3 font-semibold">₹{p.amount}</td>
                        <td className="py-2 pr-3">
                          <Badge tone={p.status === "paid" ? "success" : p.status === "failed" ? "danger" : "slate"}>
                            {p.status}
                          </Badge>
                        </td>
                        <td className="py-2 text-slate-500">{formatDateTime(p.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* 2. WORKER PLANS */}
      {tab === "worker-plans" && (
        <SectionCard
          title="Worker Credit Plans"
          actions={
            <Button
              size="sm"
              icon={<FiPlus size={13} />}
              onClick={() =>
                setEditingWorkerPlan({
                  name: "",
                  description: "",
                  price: 49,
                  credits: 10,
                  validityDays: 30,
                  isActive: true,
                  displayOrder: 10,
                  isPopular: false,
                })
              }
            >
              New Worker Plan
            </Button>
          }
        >
          {editingWorkerPlan && (
            <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="text-sm font-bold text-slate-900">
                {editingWorkerPlan._id ? `Edit ${editingWorkerPlan.name}` : "Create Worker Plan"}
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  placeholder="Plan Name"
                  value={editingWorkerPlan.name || ""}
                  onChange={(e) => setEditingWorkerPlan({ ...editingWorkerPlan, name: e.target.value })}
                />
                <input
                  type="number"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  placeholder="Price (INR)"
                  value={editingWorkerPlan.price ?? 0}
                  onChange={(e) => setEditingWorkerPlan({ ...editingWorkerPlan, price: Number(e.target.value) })}
                />
                <input
                  type="number"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  placeholder="Credits"
                  value={editingWorkerPlan.credits ?? 1}
                  onChange={(e) => setEditingWorkerPlan({ ...editingWorkerPlan, credits: Number(e.target.value) })}
                />
                <input
                  type="number"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  placeholder="Validity days (0 = Lifetime)"
                  value={editingWorkerPlan.validityDays ?? 0}
                  onChange={(e) => setEditingWorkerPlan({ ...editingWorkerPlan, validityDays: Number(e.target.value) || null })}
                />
              </div>
              <input
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                placeholder="Description"
                value={editingWorkerPlan.description || ""}
                onChange={(e) => setEditingWorkerPlan({ ...editingWorkerPlan, description: e.target.value })}
              />
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(editingWorkerPlan.isPopular)}
                    onChange={(e) => setEditingWorkerPlan({ ...editingWorkerPlan, isPopular: e.target.checked })}
                  />
                  Popular badge
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={editingWorkerPlan.isActive !== false}
                    onChange={(e) => setEditingWorkerPlan({ ...editingWorkerPlan, isActive: e.target.checked })}
                  />
                  Active
                </label>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditingWorkerPlan(null)}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={() => void saveWorkerPlan()}>
                    Save Plan
                  </Button>
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {workerPlans.map((p) => (
              <div key={p._id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">{p.name}</span>
                  <div className="flex gap-1">
                    {p.isPopular && <Badge tone="warning">Popular</Badge>}
                    <Badge tone={p.isArchived ? "slate" : p.isActive ? "success" : "danger"}>
                      {p.isArchived ? "Archived" : p.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                </div>
                <div className="text-xl font-extrabold text-slate-900">₹{p.price}</div>
                <div className="text-xs text-slate-600">
                  {p.credits} credits · {p.validityDays ? `${p.validityDays} days` : "Lifetime"}
                </div>
                <div className="flex gap-2 pt-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<FiEdit2 size={12} />}
                    onClick={() => setEditingWorkerPlan(p)}
                  >
                    Edit
                  </Button>
                  {!p.isDefaultFree && !p.isArchived && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void adminMonetizationApi
                          .updateWorkerPlan(p._id, { isArchived: true })
                          .then(() => loadTab("worker-plans"))
                      }
                    >
                      Archive
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* 3. EMPLOYER PLANS */}
      {tab === "employer-plans" && (
        <SectionCard
          title="Employer Subscription Plans"
          actions={
            <Button
              size="sm"
              icon={<FiPlus size={13} />}
              onClick={() =>
                setEditingEmployerPlan({
                  name: "",
                  description: "",
                  monthlyPrice: 299,
                  activeJobLimit: 5,
                  applicationLimitPerJob: 50,
                  features: [],
                  durationDays: 30,
                  isActive: true,
                })
              }
            >
              New Employer Plan
            </Button>
          }
        >
          {editingEmployerPlan && (
            <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="text-sm font-bold text-slate-900">
                {editingEmployerPlan._id ? `Edit ${editingEmployerPlan.name}` : "Create Employer Plan"}
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  placeholder="Plan Name"
                  value={editingEmployerPlan.name || ""}
                  onChange={(e) => setEditingEmployerPlan({ ...editingEmployerPlan, name: e.target.value })}
                />
                <input
                  type="number"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  placeholder="Monthly Price (INR)"
                  value={editingEmployerPlan.monthlyPrice ?? 0}
                  onChange={(e) =>
                    setEditingEmployerPlan({ ...editingEmployerPlan, monthlyPrice: Number(e.target.value) })
                  }
                />
                <input
                  type="number"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  placeholder="Active Job Limit"
                  value={editingEmployerPlan.activeJobLimit ?? 1}
                  onChange={(e) =>
                    setEditingEmployerPlan({ ...editingEmployerPlan, activeJobLimit: Number(e.target.value) })
                  }
                />
                <input
                  type="number"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  placeholder="App Limit/Job (empty = unlimited)"
                  value={editingEmployerPlan.applicationLimitPerJob ?? ""}
                  onChange={(e) =>
                    setEditingEmployerPlan({
                      ...editingEmployerPlan,
                      applicationLimitPerJob: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
              </div>
              <input
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                placeholder="Features (comma-separated)"
                value={(editingEmployerPlan.features || []).join(", ")}
                onChange={(e) =>
                  setEditingEmployerPlan({
                    ...editingEmployerPlan,
                    features: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                  })
                }
              />
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(editingEmployerPlan.isPopular)}
                    onChange={(e) =>
                      setEditingEmployerPlan({ ...editingEmployerPlan, isPopular: e.target.checked })
                    }
                  />
                  Popular
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={editingEmployerPlan.isActive !== false}
                    onChange={(e) =>
                      setEditingEmployerPlan({ ...editingEmployerPlan, isActive: e.target.checked })
                    }
                  />
                  Active
                </label>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditingEmployerPlan(null)}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={() => void saveEmployerPlan()}>
                    Save Plan
                  </Button>
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {employerPlans.map((p) => (
              <div key={p._id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">{p.name}</span>
                  <Badge tone={p.isArchived ? "slate" : p.isActive ? "success" : "danger"}>
                    {p.isArchived ? "Archived" : p.isActive ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <div className="text-xl font-extrabold text-slate-900">₹{p.monthlyPrice}/mo</div>
                <div className="text-xs text-slate-600">
                  {p.activeJobLimit} active jobs ·{" "}
                  {p.applicationLimitPerJob ? `${p.applicationLimitPerJob} apps/job` : "Unlimited apps"}
                </div>
                <div className="flex gap-2 pt-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditingEmployerPlan(p)}>
                    Edit
                  </Button>
                  {!p.isDefaultFree && !p.isArchived && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void adminMonetizationApi
                          .updateEmployerPlan(p._id, { isArchived: true })
                          .then(() => loadTab("employer-plans"))
                      }
                    >
                      Archive
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* 4. FEATURED JOB PLANS */}
      {tab === "featured-plans" && (
        <div className="space-y-4">
          <SectionCard
            title={`Featured Job Packages (Total Revenue: ₹${formatNumber(featuredRevenue)})`}
            actions={
              <Button
                size="sm"
                icon={<FiPlus size={13} />}
                onClick={() =>
                  setEditingFeaturedPlan({
                    name: "",
                    description: "",
                    durationDays: 7,
                    price: 99,
                    isActive: true,
                  })
                }
              >
                New Package
              </Button>
            }
          >
            {editingFeaturedPlan && (
              <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    placeholder="Package Name"
                    value={editingFeaturedPlan.name || ""}
                    onChange={(e) => setEditingFeaturedPlan({ ...editingFeaturedPlan, name: e.target.value })}
                  />
                  <input
                    type="number"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    placeholder="Duration (days)"
                    value={editingFeaturedPlan.durationDays ?? 7}
                    onChange={(e) =>
                      setEditingFeaturedPlan({ ...editingFeaturedPlan, durationDays: Number(e.target.value) })
                    }
                  />
                  <input
                    type="number"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    placeholder="Price (INR)"
                    value={editingFeaturedPlan.price ?? 99}
                    onChange={(e) =>
                      setEditingFeaturedPlan({ ...editingFeaturedPlan, price: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditingFeaturedPlan(null)}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={() => void saveFeaturedPlan()}>
                    Save Package
                  </Button>
                </div>
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-3">
              {featuredPlans.map((p) => (
                <div key={p._id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{p.name}</span>
                    <Badge tone={p.isArchived ? "slate" : p.isActive ? "success" : "danger"}>
                      {p.isArchived ? "Archived" : p.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  <div className="text-xl font-extrabold text-slate-900">
                    ₹{p.price} <span className="text-xs font-normal text-slate-500">/ {p.durationDays} days</span>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <Button size="sm" variant="secondary" onClick={() => setEditingFeaturedPlan(p)}>
                      Edit
                    </Button>
                    {!p.isArchived && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          void adminMonetizationApi
                            .updateFeaturedPlan(p._id, { isArchived: true })
                            .then(() => loadTab("featured-plans"))
                        }
                      >
                        Archive
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>

          <SectionCard title="Featured Job Purchases">
            {!featuredPurchases.length ? (
              <EmptyState title="No featured job purchases yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Employer</th>
                      <th className="py-2 pr-3">Job</th>
                      <th className="py-2 pr-3">Package</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2">Expires</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {featuredPurchases.map((fp: any) => (
                      <tr key={fp._id}>
                        <td className="py-2 pr-3 font-medium">{fp.employer?.companyName || "—"}</td>
                        <td className="py-2 pr-3">{fp.job?.jobTitle?.en || "—"}</td>
                        <td className="py-2 pr-3">
                          {fp.planSnapshot?.name} (₹{fp.planSnapshot?.price})
                        </td>
                        <td className="py-2 pr-3">
                          <Badge tone={fp.status === "active" ? "warning" : "slate"}>{fp.status}</Badge>
                        </td>
                        <td className="py-2 text-slate-500">{formatDateTime(fp.expiresAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* 5. WORKER CREDIT MANAGEMENT */}
      {tab === "worker-credits" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <SectionCard
            title="Search Workers"
            actions={
              <div className="flex gap-2">
                <input
                  value={workerQuery}
                  onChange={(e) => setWorkerQuery(e.target.value)}
                  placeholder="Name, email, or phone..."
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                />
                <Button size="sm" icon={<FiSearch size={12} />} onClick={() => void loadTab("worker-credits")}>
                  Search
                </Button>
              </div>
            }
          >
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {workerList.map((w) => (
                <button
                  key={w._id}
                  type="button"
                  onClick={() =>
                    void adminMonetizationApi
                      .workerCreditDetail(w._id)
                      .then((d) => setSelectedWorker(d))
                  }
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3 text-left text-xs hover:bg-slate-50"
                >
                  <div>
                    <div className="font-bold text-slate-900">{w.name || "Unnamed"}</div>
                    <div className="text-slate-500">{w.phone} {w.email ? `· ${w.email}` : ""}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-slate-900">{w.totalAvailableCredits} credits</div>
                    <div className="text-[11px] text-slate-500">
                      Free: {w.freeCreditsRemaining} · Paid: {w.purchasedCreditsRemaining}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </SectionCard>

          <SectionCard title="Worker Credit Adjustment & History">
            {!selectedWorker ? (
              <EmptyState title="Select a worker to manage credits" />
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl bg-slate-50 p-3 text-xs">
                  <div className="font-bold text-slate-900 text-sm">
                    {selectedWorker.worker.name} ({selectedWorker.worker.phone})
                  </div>
                  <div className="mt-1 text-slate-600">
                    Available: <strong>{selectedWorker.availableCredits}</strong> (Free:{" "}
                    {selectedWorker.freeCreditsRemaining}, Purchased:{" "}
                    {selectedWorker.purchasedCreditsRemaining}, Consumed:{" "}
                    {selectedWorker.totalCreditsConsumed})
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                  <div className="text-xs font-bold text-slate-900">Manual Credit Adjustment (Audited)</div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <select
                      value={creditAdj.adjustmentType}
                      onChange={(e) =>
                        setCreditAdj({ ...creditAdj, adjustmentType: e.target.value as any })
                      }
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                    >
                      <option value="add">Add Credits</option>
                      <option value="deduct">Deduct Credits</option>
                      <option value="bonus">Grant Bonus Credits</option>
                      <option value="refund">Refund Credits</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      placeholder="Credits"
                      value={creditAdj.credits}
                      onChange={(e) => setCreditAdj({ ...creditAdj, credits: e.target.value })}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <input
                    placeholder="Reason / admin note (required)"
                    value={creditAdj.reason}
                    onChange={(e) => setCreditAdj({ ...creditAdj, reason: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <Button size="sm" onClick={() => void submitCreditAdjustment()}>
                    Apply Adjustment
                  </Button>
                </div>

                <div className="max-h-48 overflow-y-auto space-y-1.5 text-xs">
                  {(selectedWorker.transactions || []).map((tx: any) => (
                    <div key={tx._id} className="flex justify-between rounded-lg border border-slate-100 px-2.5 py-1.5">
                      <span>{tx.note || tx.type}</span>
                      <span className={tx.amount >= 0 ? "font-bold text-emerald-600" : "font-bold text-rose-600"}>
                        {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* 6. EMPLOYER SUBSCRIPTION MANAGEMENT */}
      {tab === "employer-subs" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <SectionCard
            title="Search Employers"
            actions={
              <div className="flex gap-2">
                <input
                  value={empQuery}
                  onChange={(e) => setEmpQuery(e.target.value)}
                  placeholder="Company or email..."
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                />
                <Button size="sm" icon={<FiSearch size={12} />} onClick={() => void loadTab("employer-subs")}>
                  Search
                </Button>
              </div>
            }
          >
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {empList.map((e) => (
                <button
                  key={e._id}
                  type="button"
                  onClick={() =>
                    void adminMonetizationApi
                      .employerSubscriptionDetail(e._id)
                      .then((d) => setSelectedEmployer(d))
                  }
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 p-3 text-left text-xs hover:bg-slate-50"
                >
                  <div>
                    <div className="font-bold text-slate-900">{e.companyName}</div>
                    <div className="text-slate-500">{e.email}</div>
                  </div>
                  <div className="text-right">
                    <Badge tone={e.subscriptionStatus === "active" ? "success" : "danger"}>
                      {e.currentPlan}
                    </Badge>
                    <div className="mt-1 text-[11px] text-slate-500">
                      Jobs: {e.activeJobCount} / {e.activeJobLimit}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </SectionCard>

          <SectionCard title="Employer Subscription Controls">
            {!selectedEmployer ? (
              <EmptyState title="Select an employer to manage subscription" />
            ) : (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-sm font-bold text-slate-900">
                    {selectedEmployer.employer.companyName}
                  </div>
                  <div className="mt-1 text-slate-600">
                    Plan: <strong>{selectedEmployer.subscription.planName}</strong> · Status:{" "}
                    <strong>{selectedEmployer.subscription.status}</strong> · Active Jobs:{" "}
                    {selectedEmployer.subscription.activeJobCount}/
                    {selectedEmployer.subscription.activeJobLimit}
                  </div>
                  {selectedEmployer.subscription.expiryDate && (
                    <div className="mt-0.5 text-slate-500">
                      Expires: {formatDateTime(selectedEmployer.subscription.expiryDate)}
                    </div>
                  )}
                </div>

                <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                  <div className="font-bold text-slate-900">Admin Subscription Action (Audited)</div>
                  <select
                    value={subAction.action}
                    onChange={(e) => setSubAction({ ...subAction, action: e.target.value as any })}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                  >
                    <option value="extend">Extend Validity (Days)</option>
                    <option value="change_plan">Change Plan</option>
                    <option value="suspend">Suspend Subscription Benefits</option>
                    <option value="reactivate">Reactivate Subscription Benefits</option>
                  </select>

                  {subAction.action === "extend" && (
                    <input
                      type="number"
                      min={1}
                      placeholder="Days to extend"
                      value={subAction.extendDays}
                      onChange={(e) => setSubAction({ ...subAction, extendDays: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                    />
                  )}
                  {subAction.action === "change_plan" && (
                    <select
                      value={subAction.planId}
                      onChange={(e) => setSubAction({ ...subAction, planId: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                    >
                      <option value="">Select plan...</option>
                      {employerPlans.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.name} (₹{p.monthlyPrice}/mo)
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    placeholder="Reason / admin note (required)"
                    value={subAction.reason}
                    onChange={(e) => setSubAction({ ...subAction, reason: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                  />
                  <Button size="sm" onClick={() => void submitEmployerSubAction()}>
                    Apply Action
                  </Button>
                </div>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* 7. PAYMENTS */}
      {tab === "payments" && (
        <SectionCard
          title="Payment Management"
          actions={
            <div className="flex flex-wrap gap-2">
              <input
                value={payFilter.q}
                onChange={(e) => setPayFilter({ ...payFilter, q: e.target.value })}
                placeholder="Order ID / Payment ID..."
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
              />
              <select
                value={payFilter.userType}
                onChange={(e) => setPayFilter({ ...payFilter, userType: e.target.value })}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
              >
                <option value="">All Users</option>
                <option value="worker">Worker</option>
                <option value="employer">Employer</option>
              </select>
              <select
                value={payFilter.status}
                onChange={(e) => setPayFilter({ ...payFilter, status: e.target.value })}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
              >
                <option value="">All Statuses</option>
                <option value="paid">Paid</option>
                <option value="created">Pending/Created</option>
                <option value="failed">Failed</option>
                <option value="cancelled">Cancelled</option>
                <option value="refunded">Refunded</option>
              </select>
              <Button size="sm" onClick={() => void loadTab("payments")}>
                Filter
              </Button>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Order / Payment ID</th>
                  <th className="py-2 pr-3">Customer</th>
                  <th className="py-2 pr-3">Plan</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p: any) => (
                  <tr key={p._id}>
                    <td className="py-2 pr-3 font-mono text-[11px]">
                      <div>{p.razorpayOrderId}</div>
                      {p.razorpayPaymentId && <div className="text-slate-500">{p.razorpayPaymentId}</div>}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="font-semibold">{p.worker?.name || p.employer?.companyName || "—"}</div>
                      <div className="text-slate-500 capitalize">{p.userType}</div>
                    </td>
                    <td className="py-2 pr-3">{p.planSnapshot?.name}</td>
                    <td className="py-2 pr-3 font-bold">₹{p.amount}</td>
                    <td className="py-2 pr-3">
                      <Badge tone={p.status === "paid" ? "success" : p.status === "failed" ? "danger" : "slate"}>
                        {p.status}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3 text-slate-500">{formatDateTime(p.createdAt)}</td>
                    <td className="py-2">
                      {["paid", "partially_refunded"].includes(p.status) && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setRefundModal(p);
                            setRefundAmount(String(p.amount - (p.refundedAmount || 0)));
                          }}
                        >
                          Refund
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* 8. REFUNDS */}
      {tab === "refunds" && (
        <SectionCard title="Refund History">
          {!refunds.length ? (
            <EmptyState title="No refunds processed yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Razorpay Refund ID</th>
                    <th className="py-2 pr-3">Customer</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Reason</th>
                    <th className="py-2 pr-3">Policy Impact</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {refunds.map((r: any) => (
                    <tr key={r._id}>
                      <td className="py-2 pr-3 font-mono text-[11px]">{r.razorpayRefundId || "—"}</td>
                      <td className="py-2 pr-3">{r.worker?.name || r.employer?.companyName || r.userType}</td>
                      <td className="py-2 pr-3 font-bold">₹{r.amount}</td>
                      <td className="py-2 pr-3">{r.reason}</td>
                      <td className="py-2 pr-3 text-slate-600">{r.policyImpact || "—"}</td>
                      <td className="py-2">
                        <Badge tone={r.status === "processed" ? "success" : "danger"}>{r.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      {/* 9. ANALYTICS */}
      {tab === "analytics" && analytics && (
        <div className="grid gap-4 lg:grid-cols-2">
          <SectionCard title="Active Employer Plan Distribution">
            <div className="space-y-2 text-xs">
              {(analytics.planDistribution || []).map((row: any) => (
                <div key={row._id} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span className="font-semibold">{row._id || "Unknown"}</span>
                  <span className="font-bold">{row.count} employers</span>
                </div>
              ))}
            </div>
          </SectionCard>
          <SectionCard title="Credit Ledger Activity (Last 30d)">
            <div className="space-y-2 text-xs">
              {(analytics.creditActivity || []).map((row: any) => (
                <div key={row._id} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span className="capitalize font-semibold">{String(row._id).replace(/_/g, " ")}</span>
                  <span>
                    {row.count} events · <strong>{row.totalCredits} credits</strong>
                  </span>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>
      )}

      {/* 10. AUDIT LOGS */}
      {tab === "audit-logs" && (
        <SectionCard title="Monetization Audit Logs">
          {!auditLogs.length ? (
            <EmptyState title="No monetization audit logs yet" />
          ) : (
            <div className="space-y-2 text-xs">
              {auditLogs.map((log: any) => (
                <div key={log._id} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{log.action}</span>
                    <span className="text-slate-500">{formatDateTime(log.occurredAt)}</span>
                  </div>
                  <div className="mt-1 text-slate-600">
                    Admin: {log.actorName} ({log.actorEmail}) · Target: {log.targetType} #{log.targetId}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      )}

      {/* Refund Modal */}
      {refundModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-3">
            <h3 className="m-0 text-base font-bold text-slate-900">Process Razorpay Refund</h3>
            <p className="text-xs text-slate-500">
              Order: <strong>{refundModal.razorpayOrderId}</strong> · Paid: ₹{refundModal.amount}
            </p>
            <input
              type="number"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              placeholder="Refund amount (INR)"
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
            />
            <textarea
              rows={3}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              placeholder="Refund reason (required)"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setRefundModal(null)}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => void submitRefund()}>
                Confirm Refund
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
