import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import { ACTIVE_WORK_STATUSES } from "../constants/workRules.js";

export const RECENT_LIMIT = 5;

const pickLang = (field) => field?.en || field?.hi || field?.mr || "";
const byNewest = { createdAt: -1, _id: -1 };

export const shapeWorker = (w) => ({
  id: String(w._id),
  name: w.name || "",
  phone: w.phone || "",
  location: w.location || "",
  createdAt: w.createdAt,
});

export const shapeEmployer = (e) => ({
  id: String(e._id),
  companyName: e.companyName || "",
  email: e.email || "",
  createdAt: e.createdAt,
});

export const shapeJob = (j) => ({
  id: String(j._id),
  title: pickLang(j.jobTitle),
  companyName: j.companyName || j.employer?.companyName || "",
  location: pickLang(j.location),
  salary: j.salary,
  salaryUnit: j.salaryUnit || null,
  status: j.status,
  createdAt: j.createdAt,
});

export const shapeApplication = (a) => ({
  id: String(a._id),
  workerName: a.worker?.name || a.applicantName || "",
  jobTitle: pickLang(a.job?.jobTitle),
  companyName: a.job?.companyName || "",
  status: a.status,
  createdAt: a.createdAt,
});

export async function getDashboardOverview() {
  const [
    workers,
    employers,
    jobs,
    applications,
    activeWork,
    completedWork,
    recentWorkers,
    recentEmployers,
    recentJobs,
    recentApplications,
  ] = await Promise.all([
    Worker.countDocuments(),
    Employer.countDocuments(),
    Job.countDocuments(),
    Application.countDocuments(),
    Application.countDocuments({ status: { $in: ACTIVE_WORK_STATUSES } }),
    Application.countDocuments({ status: "completed" }),
    Worker.find().sort((byNewest as any)).limit(RECENT_LIMIT).select("name phone location createdAt").lean(),
    (Employer as any).find().sort(byNewest).limit(RECENT_LIMIT).select("companyName email createdAt").lean(),
    Job.find()
      .sort((byNewest as any))
      .limit(RECENT_LIMIT)
      .select("jobTitle companyName location salary salaryUnit status createdAt")
      .lean(),
    Application.find()
      .sort((byNewest as any))
      .limit(RECENT_LIMIT)
      .select("job worker applicantName status createdAt")
      .populate({ path: "job", select: "jobTitle companyName" })
      .populate({ path: "worker", select: "name" })
      .lean(),
  ]);

  return {
    totals: { workers, employers, jobs, applications, activeWork, completedWork },
    recent: {
      workers: recentWorkers.map(shapeWorker),
      employers: recentEmployers.map(shapeEmployer),
      jobs: recentJobs.map(shapeJob),
      applications: recentApplications.map(shapeApplication),
    },
    generatedAt: new Date(),
  };
}
