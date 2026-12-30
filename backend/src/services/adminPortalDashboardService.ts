import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import AuditLog from "../models/AuditLog.js";
import {
  addDays,
  adminApplicationStatus,
  buildDayBuckets,
  dayKey,
  deriveWorkStatus,
  startOfDay,
  toCsv,
} from "../utils/adminPortalUtils.js";
import {
  applicationSummary,
  auditLogDto,
  employerSummary,
  jobSummary,
  workerSummary,
} from "./adminPortalShapers.js";

const DISPLAY_TIMEZONE = "Asia/Kolkata";

async function countByDay(model, field, start, end) {
  const rows = await model.aggregate([
    { $match: { [field]: { $gte: start, $lt: end } } },
    {
      $group: {
        _id: {
          $dateToString: {
            format: "%Y-%m-%d",
            date: `$${field}`,
            timezone: DISPLAY_TIMEZONE,
          },
        },
        count: { $sum: 1 },
      },
    },
  ]);
  return new Map(rows.map((row) => [row._id, row.count]));
}

async function cumulativeSeries(model, field, buckets, end) {
  const endDay = startOfDay(end);
  const rows = await model.aggregate([
    { $match: { [field]: { $lt: addDays(endDay, 1) } } },
    {
      $group: {
        _id: {
          $dateToString: {
            format: "%Y-%m-%d",
            date: `$${field}`,
            timezone: DISPLAY_TIMEZONE,
          },
        },
        count: { $sum: 1 },
      },
    },
  ]);
  const totals = new Map(rows.map((row) => [row._id, row.count]));
  const beforeStart = rows
    .filter((row) => row._id < (buckets[0] ?? ""))
    .reduce((total, row) => total + row.count, 0);
  let running = beforeStart;
  const series = buckets.map((date) => {
    running += totals.get(date) ?? 0;
    return { date, value: running };
  });
  return { series, daily: totals };
}

const mapSeries = (buckets, counts) =>
  buckets.map((date) => ({ date, value: counts.get(date) ?? 0 }));

const countMap = (rows) =>
  new Map(rows.map((row) => [String(row._id ?? ""), row.count]));

export async function getDashboardOverview(rawDays = 30) {
  const days = Math.min(90, Math.max(7, Number(rawDays) || 30));
  const end = new Date();
  const start = addDays(startOfDay(end), -(days - 1));
  const buckets = buildDayBuckets(days, end);

  const [
    totalWorkers,
    totalEmployers,
    totalJobs,
    activeJobs,
    pendingJobs,
    suspendedWorkers,
    suspendedEmployers,
    applicationTrend,
    workerGrowth,
    employerGrowth,
    jobGrowth,
    categories,
    workRows,
    topLocations,
    recentWorkers,
    recentEmployers,
    recentJobs,
    recentApplications,
    recentAudit,
  ] = await Promise.all([
    // Unfiltered totals come from collection metadata instead of a scan.
    Worker.estimatedDocumentCount(),
    Employer.estimatedDocumentCount(),
    Job.estimatedDocumentCount(),
    Job.countDocuments({
      status: "active",
      moderationStatus: { $ne: "suspended" },
    }),
    Job.countDocuments({ moderationStatus: "pending" }),
    Worker.countDocuments({ status: "suspended" }),
    Employer.countDocuments({ status: "suspended" }),
    countByDay(Application, "createdAt", start, addDays(end, 1)),
    cumulativeSeries(Worker, "createdAt", buckets, end),
    cumulativeSeries(Employer, "createdAt", buckets, end),
    cumulativeSeries(Job, "createdAt", buckets, end),
    Job.aggregate([
      { $match: { category: { $nin: ["", null] } } },
      { $group: { _id: "$category", value: { $sum: 1 } } },
      { $project: { _id: 0, name: "$_id", value: 1 } },
      { $sort: { value: -1 } },
      { $limit: 8 },
    ]),
    Application.aggregate([
      { $group: { _id: "$status", value: { $sum: 1 } } },
      { $project: { _id: 0, name: "$_id", value: 1 } },
    ]),
    Worker.aggregate([
      {
        $match: {
          $or: [
            { city: { $nin: ["", null] } },
            { location: { $nin: ["", null] } },
          ],
        },
      },
      {
        $group: {
          _id: { $ifNull: ["$city", "$location"] },
          value: { $sum: 1 },
        },
      },
      { $sort: { value: -1 } },
      { $limit: 8 },
      { $project: { _id: 0, name: "$_id", value: 1 } },
    ]),
    Worker.find().sort({ createdAt: -1, _id: -1 }).limit(5).lean(),
    (Employer as any).find().sort({ createdAt: -1, _id: -1 }).limit(5).lean(),
    Job.find()
      .sort({ createdAt: -1, _id: -1 })
      .limit(5)
      .populate("employer", "companyName city status")
      .lean(),
    Application.find()
      .sort({ createdAt: -1, _id: -1 })
      .limit(5)
      .populate("worker", "name city")
      .populate("employer", "companyName")
      .populate("job", "jobTitle category location salary salaryUnit")
      .select("-liveLocation")
      .lean(),
    // Read events (type "view") would otherwise fill "recent activity" every time it is opened.
    (AuditLog as any)
      .find({ type: { $ne: "view" } })
      .sort({ occurredAt: -1, _id: -1 })
      .limit(8)
      .lean(),
  ]);

  // Application totals come from the single group-by-status result above.
  const withStatus = (...names) =>
    workRows.reduce(
      (sum, row) => (names.includes(row.name) ? sum + row.value : sum),
      0,
    );
  const totalApplications = workRows.reduce((sum, row) => sum + row.value, 0);
  const pendingApplications = withStatus("pending");
  const activeWork = withStatus("confirmed", "on_the_way", "arrived");
  const completedWork = withStatus("completed");

  const growthBuckets = buckets.filter(
    (_, index) =>
      days <= 14 ||
      index % Math.ceil(days / 14) === 0 ||
      index === buckets.length - 1,
  );

  // Derive portal work-status buckets from the real stored application statuses.
  const workBreakdownMap = new Map([
    ["not_started", 0],
    ["active", 0],
    ["completed", 0],
    ["cancelled", 0],
  ]);
  for (const row of workRows) {
    const key = deriveWorkStatus({ status: row.name });
    workBreakdownMap.set(key, (workBreakdownMap.get(key) || 0) + row.value);
  }

  return {
    rangeDays: days,
    generatedAt: new Date().toISOString(),
    stats: {
      totalWorkers,
      totalEmployers,
      totalJobs,
      activeJobs,
      pendingJobs,
      totalApplications,
      pendingApplications,
      activeWork,
      completedWork,
      suspendedAccounts: suspendedWorkers + suspendedEmployers,
      suspendedWorkers,
      suspendedEmployers,
    },
    trends: {
      workers: mapSeries(buckets, workerGrowth.daily),
      employers: mapSeries(buckets, employerGrowth.daily),
      jobs: mapSeries(buckets, jobGrowth.daily),
      applications: mapSeries(buckets, applicationTrend),
    },
    growth: growthBuckets.map((date) => ({
      date,
      workers:
        workerGrowth.series.find((item) => item.date === date)?.value ?? 0,
      employers:
        employerGrowth.series.find((item) => item.date === date)?.value ?? 0,
      jobs: jobGrowth.series.find((item) => item.date === date)?.value ?? 0,
    })),
    categories,
    workBreakdown: [...workBreakdownMap.entries()].map(([name, value]) => ({
      name,
      value,
    })),
    topLocations,
    recent: {
      workers: recentWorkers.map(workerSummary),
      employers: recentEmployers.map(employerSummary),
      jobs: recentJobs.map((job) =>
        jobSummary(job, { employer: job.employer, applicationCount: 0 } as any),
      ),
      applications: recentApplications.map((application) =>
        applicationSummary(application, {
          worker: application.worker,
          employer: application.employer,
          job: application.job,
        }),
      ),
      activities: recentAudit.map(auditLogDto),
    },
    demoData: false,
  };
}

export async function getAnalytics(from, to) {
  const days = Math.max(
    1,
    Math.ceil((to.getTime() - from.getTime()) / 86_400_000),
  );
  const buckets = buildDayBuckets(days, addDays(to, -1));
  const [
    workers,
    employers,
    jobs,
    applications,
    workerGrowth,
    employerGrowth,
    jobGrowth,
    categories,
    locations,
    statusRows,
  ] = await Promise.all([
    countByDay(Worker, "createdAt", from, to),
    countByDay(Employer, "createdAt", from, to),
    countByDay(Job, "createdAt", from, to),
    countByDay(Application, "createdAt", from, to),
    cumulativeSeries(Worker, "createdAt", buckets, addDays(to, -1)),
    cumulativeSeries(Employer, "createdAt", buckets, addDays(to, -1)),
    cumulativeSeries(Job, "createdAt", buckets, addDays(to, -1)),
    Job.aggregate([
      {
        $match: {
          createdAt: { $gte: from, $lt: to },
          category: { $nin: ["", null] },
        },
      },
      { $group: { _id: "$category", value: { $sum: 1 } } },
      { $project: { _id: 0, name: "$_id", value: 1 } },
      { $sort: { value: -1 } },
    ]),
    Worker.aggregate([
      {
        $match: {
          createdAt: { $gte: from, $lt: to },
          $or: [
            { city: { $nin: ["", null] } },
            { location: { $nin: ["", null] } },
          ],
        },
      },
      {
        $group: {
          _id: { $ifNull: ["$city", "$location"] },
          value: { $sum: 1 },
        },
      },
      { $sort: { value: -1 } },
      { $limit: 10 },
      { $project: { _id: 0, name: "$_id", value: 1 } },
    ]),
    Application.aggregate([
      { $match: { createdAt: { $gte: from, $lt: to } } },
      { $group: { _id: "$status", value: { $sum: 1 } } },
    ]),
  ]);

  const funnelMap = new Map([
    ["pending", 0],
    ["shortlisted", 0],
    ["hired", 0],
    ["rejected", 0],
    ["withdrawn", 0],
  ]);
  for (const row of statusRows) {
    const key = adminApplicationStatus(row._id);
    funnelMap.set(key, (funnelMap.get(key) || 0) + row.value);
  }
  const applicationFunnel = [...funnelMap.entries()].map(([name, value]) => ({
    name,
    value,
  }));

  const workMap = new Map([
    ["active", 0],
    ["completed", 0],
    ["cancelled", 0],
  ]);
  for (const row of statusRows) {
    const key = deriveWorkStatus({ status: row._id });
    if (workMap.has(key)) workMap.set(key, workMap.get(key) + row.value);
  }
  const workStatuses = [...workMap.entries()].map(([name, value]) => ({
    name,
    value,
  }));

  const totalApplications = applicationFunnel.reduce(
    (sum, item) => sum + item.value,
    0,
  );
  const hired = funnelMap.get("hired") || 0;
  const completed = workMap.get("completed") || 0;
  const workStarted = (workMap.get("active") || 0) + completed;

  return {
    range: {
      from: from.toISOString(),
      to: addDays(to, -1).toISOString(),
      days,
    },
    series: {
      workers: mapSeries(buckets, workers),
      employers: mapSeries(buckets, employers),
      jobs: mapSeries(buckets, jobs),
      applications: mapSeries(buckets, applications),
      growth: buckets.map((date) => ({
        date,
        workers:
          workerGrowth.series.find((item) => item.date === date)?.value ?? 0,
        employers:
          employerGrowth.series.find((item) => item.date === date)?.value ?? 0,
        jobs: jobGrowth.series.find((item) => item.date === date)?.value ?? 0,
      })),
    },
    categories,
    locations,
    applicationFunnel,
    workStatuses,
    conversion: {
      totalApplications,
      hired,
      hiredRate: totalApplications
        ? Math.round((hired / totalApplications) * 1000) / 10
        : 0,
      workStarted,
      completed,
      completionRate: workStarted
        ? Math.round((completed / workStarted) * 1000) / 10
        : 0,
    },
    revenue: {
      available: false,
      message:
        "No verified financial data source is connected. Revenue is intentionally not estimated.",
    },
    demoData: false,
  };
}

export async function exportAnalyticsCsv(args) {
  return (await buildAnalyticsExport(args)).csv;
}

/** Same CSV, plus the number of data rows so the export can be audited precisely. */
export async function buildAnalyticsExport({ type, from, to }) {
  const columns = {
    workers: [
      { label: "Worker ID", value: (row) => String(row._id) },
      { label: "Name", value: (row) => row.name || "" },
      { label: "Email", value: (row) => row.email || "" },
      { label: "Phone", value: (row) => row.phone || "" },
      { label: "City", value: (row) => row.city || row.location || "" },
      {
        label: "Skills",
        value: (row) =>
          Array.isArray(row.skills) ? row.skills.join("; ") : row.skills || "",
      },
      { label: "Experience (years)", value: (row) => row.experienceYears ?? 0 },
      { label: "Status", value: (row) => row.status || "active" },
      { label: "Rating", value: (row) => row.rating ?? 0 },
      {
        label: "Registered at",
        value: (row) => row.createdAt?.toISOString?.() || "",
      },
    ],
    employers: [
      { label: "Employer ID", value: (row) => String(row._id) },
      { label: "Company", value: (row) => row.companyName || "" },
      { label: "Contact", value: (row) => row.contactName || "" },
      { label: "Email", value: (row) => row.email || "" },
      { label: "Phone", value: (row) => row.phone || "" },
      { label: "Industry", value: (row) => row.industry || "" },
      { label: "City", value: (row) => row.city || "" },
      { label: "Verified", value: (row) => (row.verified ? "Yes" : "No") },
      { label: "Status", value: (row) => row.status || "active" },
      {
        label: "Registered at",
        value: (row) => row.createdAt?.toISOString?.() || "",
      },
    ],
    jobs: [
      { label: "Job ID", value: (row) => String(row._id) },
      {
        label: "Title",
        value: (row) =>
          row.jobTitle?.en || row.jobTitle?.hi || row.jobTitle?.mr || "",
      },
      { label: "Employer", value: (row) => row.employer?.companyName || "" },
      { label: "Category", value: (row) => row.category || "" },
      {
        label: "Location",
        value: (row) => row.location?.en || row.location?.hi || row.city || "",
      },
      { label: "Salary", value: (row) => row.salary ?? 0 },
      { label: "Salary unit", value: (row) => row.salaryUnit || "" },
      { label: "Lifecycle", value: (row) => row.status || "" },
      {
        label: "Moderation",
        value: (row) => row.moderationStatus || "approved",
      },
      {
        label: "Posted at",
        value: (row) => row.createdAt?.toISOString?.() || "",
      },
    ],
    applications: [
      { label: "Application ID", value: (row) => String(row._id) },
      {
        label: "Worker",
        value: (row) => row.worker?.name || row.applicantName || "",
      },
      { label: "Employer", value: (row) => row.employer?.companyName || "" },
      { label: "Job", value: (row) => row.job?.jobTitle?.en || "" },
      { label: "Status", value: (row) => adminApplicationStatus(row.status) },
      { label: "Original status", value: (row) => row.status || "" },
      { label: "Work status", value: (row) => deriveWorkStatus(row) },
      {
        label: "Applied at",
        value: (row) => row.createdAt?.toISOString?.() || "",
      },
      {
        label: "Work completed at",
        value: (row) => row.completedAt?.toISOString?.() || "",
      },
    ],
  };

  const model = {
    workers: Worker,
    employers: Employer,
    jobs: Job,
    applications: Application,
  }[type];
  if (!model) throw new Error("Unknown export type");
  let query = model
    .find({ createdAt: { $gte: from, $lt: to } })
    .sort({ createdAt: -1 })
    .lean();
  if (type === "jobs") query = query.populate("employer", "companyName");
  if (type === "applications") {
    query = query
      .populate("worker", "name")
      .populate("employer", "companyName")
      .populate("job", "jobTitle category");
  }
  const rows = await query;
  return { csv: toCsv(rows, columns[type]), rowCount: rows.length };
}
