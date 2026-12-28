import Job from "../models/Job.js";
import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import Application from "../models/Application.js";
import { ROLES } from "../constants/roles.js";
import { getPublicJob, createJob } from "./jobService.js";
import {
  getProfile,
  updateProfile,
  listMyApplications,
} from "./workerService.js";
import { listEmployerJobs } from "./employerJobService.js";
import {
  applyToJob,
  listEmployerApplications,
  decideApplication,
  respondToOffer,
  withdrawApplication,
} from "./applicationService.js";
import { getWeatherAndAirQuality } from "./weatherService.js";
import { generateDailyBriefing } from "./briefingService.js";
import { analyzeJobSafety } from "./safetyService.js";
import { withVacancyCountsFor } from "./vacancyService.js";
import { searchPlaces } from "./mapProviderService.js";
import { HttpError } from "../utils/httpError.js";
import { resolveAssistantJobCategory } from "./platformSettings.js";
import { ADMIN_ONLY_JOB_FIELDS, publicJobFilter } from "../utils/jobModeration.js";

const escapeRegex = (s) =>
  String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const GENERIC_JOB_WORDS = new Set([
  "job",
  "jobs",
  "work",
  "worker",
  "workers",
  "kaam",
  "kam",
  "naukri",
  "helper",
  "paas",
  "pas",
  "pass",
  "near",
  "nearby",
  "closest",
  "nazdeek",
  "najdik",
  "javal",
  "jawad",
]);

function extractJobTitleText(jobTitle) {
  if (!jobTitle) return "";
  if (typeof jobTitle === "string") return jobTitle;
  return jobTitle.en || jobTitle.hi || jobTitle.mr || "";
}

function matchesJobHint(jobTitle, hint) {
  const cleanHint = String(hint || "").trim().toLowerCase();
  if (!cleanHint) return false;
  const hay = (
    typeof jobTitle === "string"
      ? jobTitle
      : `${jobTitle?.en || ""} ${jobTitle?.hi || ""} ${jobTitle?.mr || ""}`
  ).toLowerCase();
  if (hay.includes(cleanHint)) return true;
  const allTokens = cleanHint.split(/[\s,]+/).filter((w) => w.length > 1);
  const specificTokens = allTokens.filter((w) => !GENERIC_JOB_WORDS.has(w));
  const tokens = specificTokens.length ? specificTokens : allTokens;
  return tokens.length > 0 && tokens.some((t) => hay.includes(t));
}

export async function executeTool(
  toolName,
  params: any = {},
  auth: any = {},
  { isConfirmed = false } = {},
) {
  const role = auth?.role;
  const userId = auth?.id;

  switch (toolName) {
    case "search_jobs": {
      const {
        query,
        category,
        minWage,
        minWageStrict,
        maxWage,
        location,
        jobType,
        sort,
        excludeIds,
      }: any = params;
      const filter: any = { status: "active", ...publicJobFilter() };

      let queryTokens = [];
      if (category) {
        const catRegex = escapeRegex(category);
        filter["$or"] = [
          { "jobTitle.en": { $regex: catRegex, $options: "i" } },
          { "jobTitle.hi": { $regex: catRegex, $options: "i" } },
          { "jobTitle.mr": { $regex: catRegex, $options: "i" } },
          { "skills.en": { $regex: catRegex, $options: "i" } },
          { "skills.hi": { $regex: catRegex, $options: "i" } },
          { "skills.mr": { $regex: catRegex, $options: "i" } },
          { category: { $regex: catRegex, $options: "i" } },
          { "description.en": { $regex: catRegex, $options: "i" } },
        ];
      } else if (query) {
        const rawTokens = String(query)
          .trim()
          .split(/[\s,]+/)
          .filter((w) => w.length > 1);
        const specificTokens = rawTokens.filter(
          (w) => !GENERIC_JOB_WORDS.has(w.toLowerCase()),
        );
        queryTokens = specificTokens;
        if (specificTokens.length) {
          const pattern = specificTokens.map(escapeRegex).join("|");
          filter["$or"] = [
            { "jobTitle.en": { $regex: pattern, $options: "i" } },
            { "jobTitle.hi": { $regex: pattern, $options: "i" } },
            { "jobTitle.mr": { $regex: pattern, $options: "i" } },
            { "skills.en": { $regex: pattern, $options: "i" } },
            { "skills.hi": { $regex: pattern, $options: "i" } },
            { "skills.mr": { $regex: pattern, $options: "i" } },
            { category: { $regex: pattern, $options: "i" } },
            { "location.en": { $regex: pattern, $options: "i" } },
            { "description.en": { $regex: pattern, $options: "i" } },
          ];
        }
      }

      if (minWage !== undefined && minWage !== null && Number(minWage) > 0) {
        const minOp = minWageStrict ? "$gt" : "$gte";
        filter.$and = filter.$and || [];
        filter.$and.push({
          $or: [
            { salary: { [minOp]: Number(minWage) } },
            { dailyWage: { [minOp]: Number(minWage) } },
          ],
        });
      }

      if (maxWage !== undefined && maxWage !== null && Number(maxWage) > 0) {
        filter.$and = filter.$and || [];
        filter.$and.push({
          $or: [
            { salary: { $lte: Number(maxWage) } },
            { dailyWage: { $lte: Number(maxWage) } },
          ],
        });
      }

      if (location) {
        const locRegex = escapeRegex(location);
        filter.$and = filter.$and || [];
        filter.$and.push({
          $or: [
            { "location.en": { $regex: locRegex, $options: "i" } },
            { city: { $regex: locRegex, $options: "i" } },
            { addressLine: { $regex: locRegex, $options: "i" } },
          ],
        });
      }

      if (jobType) {
        filter.jobType = { $regex: escapeRegex(jobType), $options: "i" };
      }

      if (Array.isArray(excludeIds) && excludeIds.length > 0) {
        filter._id = { $nin: excludeIds };
      }

      const dbSort =
        sort === "salary_desc"
          ? { salary: -1, createdAt: -1 }
          : sort === "salary_asc"
            ? { salary: 1, createdAt: -1 }
            : { createdAt: -1 };

      let jobs = await Job.find(filter)
        .select(`-contactInfo ${ADMIN_ONLY_JOB_FIELDS}`)
        .populate("employer", "companyName name verified")
        .sort((dbSort as any))
        .limit(queryTokens.length > 1 ? 25 : 10)
        .lean();

      if (queryTokens.length > 1 && jobs.length > 1 && !sort) {
        const normalizedQuery = queryTokens.join(" ").toLowerCase();
        const scoreJob = (j) => {
          const title = `${j.jobTitle?.en || ""} ${j.jobTitle?.hi || ""} ${j.jobTitle?.mr || ""}`.toLowerCase();
          const skills = `${j.skills?.en || ""} ${j.category || ""}`.toLowerCase();
          const hay = `${title} ${skills} ${j.description?.en || ""}`.toLowerCase();
          let score = title.includes(normalizedQuery) ? 100 : 0;
          for (const tok of queryTokens) {
            const t = tok.toLowerCase();
            if (title.includes(t)) score += 3;
            else if (skills.includes(t)) score += 2;
            else if (hay.includes(t)) score += 1;
          }
          return score;
        };
        jobs = [...jobs].sort((a, b) => scoreJob(b) - scoreJob(a)).slice(0, 10);
      }

      const enriched = await withVacancyCountsFor(jobs);

      return {
        count: enriched.length,
        jobs: enriched.map((j) => {
          const wage = j.salary ?? j.dailyWage;
          return {
            id: j._id.toString(),
            title: j.jobTitle?.en || j.jobTitle || "Job Opportunity",
            category: j.skills?.en || j.skills || j.category || "General",
            description: j.description?.en || j.description || "",
            location:
              j.location?.en || j.location || j.city || "Location not specified",
            city: j.city || "",
            dailyWage: wage,
            salary: wage,
            salaryUnit: j.salaryUnit || "daily",
            jobType: j.jobType || "daily",
            vacancies: j.vacancies,
            remainingVacancies: j.remainingVacancies ?? j.vacancies,
            shift: j.shift || "Day Shift",
            employerName:
              j.employer?.companyName || j.employer?.name || "",
            companyName: j.employer?.companyName || "",
            status: j.status,
            createdAt: j.createdAt,
          };
        }),
      };
    }

    case "get_job_demand": {
      const mode = params.mode === "trade" ? "trade" : "area";
      const locationFilter = String(params.location || "").trim();
      const filter: any = { status: "active", ...publicJobFilter() };
      if (locationFilter) {
        const locRegex = escapeRegex(locationFilter);
        filter.$or = [
          { "location.en": { $regex: locRegex, $options: "i" } },
          { city: { $regex: locRegex, $options: "i" } },
          { addressLine: { $regex: locRegex, $options: "i" } },
        ];
      }

      const activeJobs = await Job.find(filter)
        .select(`-contactInfo ${ADMIN_ONLY_JOB_FIELDS}`)
        .sort({ createdAt: -1 })
        .lean();

      const extractAreaName = (job) => {
        const rawLoc = extractJobTitleText(job.location) || job.addressLine || job.city || "";
        const parts = rawLoc
          .split(",")
          .map((p) => p.trim())
          .filter(
            (p) =>
              p &&
              !/^(india|maharashtra|karnataka|gujarat|delhi|up|district)$/i.test(p),
          );
        if (!parts.length) return job.city || "Unspecified Area";
        if (locationFilter) {
          const cityIdx = parts.findIndex((p) =>
            p.toLowerCase().includes(locationFilter.toLowerCase()),
          );
          if (cityIdx > 0) return parts[cityIdx - 1];
        }
        if (parts.length >= 2 && job.city) {
          const cityIdx = parts.findIndex(
            (p) => p.toLowerCase() === String(job.city).toLowerCase(),
          );
          if (cityIdx > 0) return parts[cityIdx - 1];
        }
        return parts[0];
      };

      const computeSalaryStats = (list) => {
        const wages = list
          .map((j) => Number(j.salary ?? j.dailyWage ?? 0))
          .filter((n) => n > 0);
        if (!wages.length) return { minSalary: null, maxSalary: null, avgSalary: null };
        const sum = wages.reduce((acc, v) => acc + v, 0);
        return {
          minSalary: Math.min(...wages),
          maxSalary: Math.max(...wages),
          avgSalary: Math.round(sum / wages.length),
        };
      };

      if (mode === "area") {
        const buckets = new Map();
        for (const j of activeJobs) {
          const area = extractAreaName(j);
          if (!buckets.has(area)) buckets.set(area, []);
          buckets.get(area).push(j);
        }
        const areas = [...buckets.entries()]
          .map(([area, list]) => ({
            area,
            count: list.length,
            totalVacancies: list.reduce(
              (acc, j) => acc + Number(j.vacancies || 1),
              0,
            ),
            ...computeSalaryStats(list),
            topJobs: list.slice(0, 3).map((j) => ({
              id: j._id.toString(),
              title: extractJobTitleText(j.jobTitle) || "Job",
              salary: j.salary ?? j.dailyWage,
              location: extractJobTitleText(j.location) || j.city,
            })),
          }))
          .sort((a, b) => b.count - a.count || b.totalVacancies - a.totalVacancies);

        return {
          mode: "area",
          locationFilter: locationFilter || null,
          totalJobs: activeJobs.length,
          areas,
        };
      }

      // trade mode
      const normalizeTrade = (j) => {
        const hay = `${j.category || ""} ${extractJobTitleText(j.skills)} ${extractJobTitleText(j.jobTitle)}`.trim();
        const lower = hay.toLowerCase();
        const known = [
          ["Plumber", /plumber|plumbing|pipe|nal/i],
          ["Painter", /paint|painter|whitewash|putty|rangari/i],
          ["Electrician", /electric|wireman|wiring|bijli/i],
          ["Carpenter", /carpenter|sutar|wood|furniture/i],
          ["Mason", /mason|brick|concrete|tile|mistri|gavandi/i],
          ["Door & Window Fitter", /door|window|fitter/i],
          ["Scaffolder", /scaffold/i],
          ["Driver", /driver|car|truck|delivery/i],
          ["Gardener", /garden|gardner|mali/i],
          ["Welder", /weld|fabricat/i],
          ["Mechanic", /mechanic/i],
          ["Cleaner", /clean|housekeep|sweeper/i],
          ["Helper", /helper|beldar|mazdoor/i],
        ];
        for (const [label, rx] of known) {
          if ((rx as any).test(lower)) return label;
        }
        return j.category || extractJobTitleText(j.jobTitle) || "General";
      };

      const tradeBuckets = new Map();
      for (const j of activeJobs) {
        const trade = normalizeTrade(j);
        if (!tradeBuckets.has(trade)) tradeBuckets.set(trade, []);
        tradeBuckets.get(trade).push(j);
      }

      const trades = [...tradeBuckets.entries()]
        .map(([trade, list]) => ({
          trade,
          count: list.length,
          totalVacancies: list.reduce((acc, j) => acc + Number(j.vacancies || 1), 0),
          ...computeSalaryStats(list),
        }))
        .sort((a, b) => b.count - a.count || b.totalVacancies - a.totalVacancies);

      const requestedNames = Array.isArray(params.trades) ? params.trades : [];
      const requestedTrades = requestedNames.map((name) => {
        const nLower = String(name).toLowerCase();
        const found = trades.find(
          (t) =>
            t.trade.toLowerCase() === nLower ||
            t.trade.toLowerCase().includes(nLower) ||
            nLower.includes(t.trade.toLowerCase()),
        );
        return (
          found || {
            trade: name,
            count: 0,
            totalVacancies: 0,
            minSalary: null,
            maxSalary: null,
            avgSalary: null,
          }
        );
      });

      return {
        mode: "trade",
        locationFilter: locationFilter || null,
        totalJobs: activeJobs.length,
        trades,
        requestedTrades,
      };
    }

    case "get_my_profile": {
      if (role === ROLES.WORKER) {
        const worker = await getProfile(userId);
        return {
          role: "worker",
          profile: {
            id: worker._id.toString(),
            name: worker.name || "Worker",
            phone: worker.phone,
            skills: worker.skills || [],
            location: worker.location || "Not set",
            gender: worker.gender,
            rating: worker.rating || 0,
            totalReviews: worker.totalReviews || 0,
            experience: worker.experience || "",
            experienceYears: worker.experienceYears ?? 0,
            completedJobs: worker.completedJobs ?? 0,
            verified: !!worker.verified,
            verificationStatus:
              worker.verificationStatus ||
              (worker.verified ? "approved" : "pending"),
            about: worker.about || "",
            availability: worker.availability || {},
          },
        };
      } else if (role === ROLES.EMPLOYER) {
        const employer = await (Employer as any).findById(userId)
          .select("-password")
          .lean();
        if (!employer) throw new HttpError(404, "Employer account not found");
        return {
          role: "employer",
          profile: {
            id: employer._id.toString(),
            name: employer.name || "Employer",
            email: employer.email,
            phone: employer.phone,
            companyName: employer.companyName || "",
            location: employer.location || "",
            verified: !!employer.verified,
            verificationStatus:
              employer.verificationStatus ||
              (employer.verified ? "approved" : "pending"),
          },
        };
      }
      return { profile: null };
    }

    case "update_profile": {
      if (role !== ROLES.WORKER) {
        throw new HttpError(403, "Only workers can update worker profile");
      }
      const worker = await Worker.findById(userId).lean();
      if (!worker) throw new HttpError(404, "Worker not found");

      let field = params.field;
      let newValue = params.newValue;

      if (!field) {
        if (params.experienceYears !== undefined) {
          field = "experienceYears";
          newValue = params.experienceYears;
        } else if (params.location !== undefined) {
          field = "location";
          newValue = params.location;
        } else if (params.skills !== undefined) {
          field = "skills";
          newValue = params.skills;
        } else if (params.name !== undefined) {
          field = "name";
          newValue = params.name;
        } else if (params.about !== undefined) {
          field = "about";
          newValue = params.about;
        }
      }

      const fieldLabels = {
        experienceYears: "Experience",
        location: "Location",
        skills: "Skills / Trade",
        name: "Full Name",
        about: "Bio / Description",
        gender: "Gender",
      };
      const label = fieldLabels[field] || field || "Profile Information";
      const oldValue = field
        ? worker[field] !== undefined
          ? worker[field]
          : "Not set"
        : "Current value";

      const oldValText =
        field === "experienceYears"
          ? `${oldValue || 0} years`
          : String(oldValue || "Not set");
      const newValText =
        field === "experienceYears"
          ? `${newValue} years`
          : String(newValue || "");

      if (!isConfirmed) {
        return {
          requiresConfirmation: true,
          action: "update_profile",
          title: "Confirm Profile Update",
          summary: `Your ${label} is currently ${oldValText}. Should I update it to ${newValText}?`,
          details: {
            field: label,
            oldValue: oldValText,
            newValue: newValText,
            payload: params.payload || {
              [field || "experienceYears"]: newValue,
            },
          },
        };
      }

      const updateData =
        params.payload || (field ? { [field]: newValue } : params);
      const updated = await updateProfile(userId, updateData);
      return {
        success: true,
        message: `Done! Aapka ${label} successfully update ho gaya hai.`,
        profile: {
          name: updated.name,
          skills: updated.skills,
          location: updated.location,
          experienceYears: updated.experienceYears,
          gender: updated.gender,
        },
      };
    }

    case "get_my_applications": {
      if (role !== ROLES.WORKER) {
        throw new HttpError(403, "Only workers have applications");
      }
      const apps = await listMyApplications(userId, auth.phone);
      const sorted = [...apps].sort(
        (a, b) =>
          (new Date(b.updatedAt || b.createdAt || 0) as any) -
          (new Date(a.updatedAt || a.createdAt || 0) as any),
      );
      let filtered = sorted;
      if (params.status) {
        const reqStatus = String(params.status).toLowerCase();
        if (reqStatus === "rejected" || reqStatus === "declined") {
          filtered = sorted.filter((a) =>
            ["declined", "rejected"].includes(a.status),
          );
        } else if (reqStatus === "confirmed") {
          filtered = sorted.filter((a) =>
            ["confirmed", "on_the_way", "arrived"].includes(a.status),
          );
        } else if (reqStatus === "active") {
          filtered = sorted.filter((a) =>
            ["pending", "accepted", "confirmed", "on_the_way", "arrived"].includes(
              a.status,
            ),
          );
        } else {
          filtered = sorted.filter((a) => a.status === reqStatus);
        }
      }
      const mapApp = (a) => {
        const wage = a.job?.salary ?? a.job?.dailyWage;
        const jobTitle = extractJobTitleText(a.job?.jobTitle) || "Job";
        const timeline = Array.isArray(a.timeline) ? a.timeline : [];
        const employerEvents = timeline.filter(
          (ev) =>
            ev?.by === "employer" ||
            ["accepted", "declined", "rejected", "confirmed", "employer_replied"].includes(
              ev?.event,
            ),
        );
        const latestEmployerEvent = employerEvents.length
          ? employerEvents[employerEvents.length - 1]
          : null;
        const hasEmployerResponse =
          employerEvents.length > 0 ||
          ["accepted", "declined", "rejected", "confirmed", "on_the_way", "arrived", "completed"].includes(
            a.status,
          );
        return {
          id: a._id.toString(),
          jobId: a.job?._id?.toString() || a.job?.toString(),
          jobTitle,
          category: a.job?.category || extractJobTitleText(a.job?.skills),
          dailyWage: wage,
          salary: wage,
          location: extractJobTitleText(a.job?.location) || a.job?.city,
          employerName: a.employer?.companyName || a.employer?.name || "",
          status: a.status,
          isCompleted: !!a.isCompleted,
          rating: a.rating || 0,
          review: a.review || "",
          ratedAt: a.ratedAt || null,
          appliedAt: a.createdAt,
          updatedAt: a.updatedAt || a.createdAt,
          timeline,
          hasEmployerResponse,
          latestEmployerEvent,
          employerResponseSummary:
            latestEmployerEvent?.note ||
            (hasEmployerResponse
              ? `Employer updated status to ${a.status}`
              : null),
          estimatedResponseDate: null,
          hasOffer: a.status === "accepted" || a.status === "confirmed",
          awaitingWorkerConfirmation: a.status === "accepted",
        };
      };
      const allMapped = filtered.map(mapApp);
      const matchedApplications = params.jobHint
        ? filtered
            .filter((a) => matchesJobHint(a.job?.jobTitle, params.jobHint))
            .map(mapApp)
        : [];
      return {
        count: allMapped.length,
        jobHint: params.jobHint || "",
        matchedApplications,
        applications: allMapped,
      };
    }

    case "get_my_ratings": {
      if (role === ROLES.WORKER) {
        const [worker, apps] = await Promise.all([
          getProfile(userId),
          listMyApplications(userId, auth.phone),
        ]);
        const sorted = [...apps].sort(
          (a, b) =>
            (new Date(b.ratedAt || b.updatedAt || b.createdAt || 0) as any) -
            (new Date(a.ratedAt || a.updatedAt || a.createdAt || 0) as any),
        );
        const shapeRated = (a) => ({
          applicationId: a._id.toString(),
          jobId: a.job?._id?.toString() || a.job?.toString(),
          jobTitle: extractJobTitleText(a.job?.jobTitle) || "Job",
          status: a.status,
          isCompleted: !!a.isCompleted,
          rating: a.rating || 0,
          review: a.review || "",
          ratedAt: a.ratedAt || null,
        });
        const ratedJobs = sorted.filter((a) => (a.rating || 0) > 0).map(shapeRated);
        const matchedApplications = params.jobHint
          ? sorted
              .filter((a) => matchesJobHint(a.job?.jobTitle, params.jobHint))
              .map(shapeRated)
          : [];
        return {
          role: "worker",
          overallRating: Number(worker?.rating || 0),
          totalReviews: Number(worker?.totalReviews || ratedJobs.length || 0),
          ratedCount: ratedJobs.length,
          jobHint: params.jobHint || "",
          matchedApplications,
          ratedJobs,
        };
      }
      if (role === ROLES.EMPLOYER) {
        const apps = await Application.find({ employer: userId })
          .populate("job", "jobTitle")
          .populate("worker", "name")
          .sort({ employerRatedAt: -1, updatedAt: -1 })
          .lean();
        const shapeEmployerRated = (a) => ({
          applicationId: a._id.toString(),
          jobId: a.job?._id?.toString() || a.job?.toString(),
          jobTitle: extractJobTitleText(a.job?.jobTitle) || "Job",
          workerName: a.worker?.name || a.applicantName || "Worker",
          status: a.status,
          isCompleted: !!a.isCompleted,
          rating: a.employerRating || 0,
          review: a.employerReview || "",
          ratedAt: a.employerRatedAt || null,
        });
        const ratedApps = apps.filter((a) => (a.employerRating || 0) > 0);
        const avg = ratedApps.length
          ? ratedApps.reduce((s, a) => s + (a.employerRating || 0), 0) / ratedApps.length
          : 0;
        const matchedApplications = params.jobHint
          ? apps
              .filter((a: any) => matchesJobHint(a.job?.jobTitle, params.jobHint))
              .map(shapeEmployerRated)
          : [];
        return {
          role: "employer",
          overallRating: Number(avg.toFixed(1)),
          totalReviews: ratedApps.length,
          ratedCount: ratedApps.length,
          jobHint: params.jobHint || "",
          matchedApplications,
          ratedJobs: ratedApps.map(shapeEmployerRated),
        };
      }
      return {
        role,
        overallRating: 0,
        totalReviews: 0,
        ratedCount: 0,
        jobHint: params.jobHint || "",
        matchedApplications: [],
        ratedJobs: [],
      };
    }

    case "get_job_details": {
      const { jobId }: any = params;
      if (!jobId) throw new HttpError(400, "Job ID is required");
      const job = await getPublicJob(jobId, auth);
      const wage = job.salary ?? job.dailyWage;
      const safety = analyzeJobSafety({
        jobTitle: job.jobTitle?.en || job.jobTitle,
        description: job.description?.en || job.description,
        dailyWage: wage,
        skills: job.skills?.en || job.skills,
      });
      return {
        job: {
          id: job._id.toString(),
          title: job.jobTitle?.en || job.jobTitle,
          description: job.description?.en || job.description,
          skills: job.skills?.en || job.skills,
          location: job.location?.en || job.location,
          dailyWage: wage,
          salary: wage,
          vacancies: job.vacancies,
          remainingVacancies: job.remainingVacancies ?? job.vacancies,
          shift: job.shift,
          workDate: job.workDate,
          contactInfo: job.contactInfo,
          photos: job.photos || [],
          status: job.status,
        },
        safety,
      };
    }

    case "apply_for_job": {
      if (role !== ROLES.WORKER) {
        throw new HttpError(403, "Only workers can apply for jobs");
      }
      const { jobId, message }: any = params;
      if (!jobId) throw new HttpError(400, "Job ID is required");

      const job: any = await Job.findById(jobId)
        .select(
          "jobTitle salary dailyWage location status vacancies filledPositions",
        )
        .lean();
      if (!job) throw new HttpError(404, "Job not found");
      if (job.status !== "active")
        throw new HttpError(
          400,
          "This job is no longer accepting applications",
        );

      const wage = job.salary ?? job.dailyWage;
      const jobTitleStr =
        job.jobTitle?.en ||
        (typeof job.jobTitle === "string" ? job.jobTitle : "Job");
      const locStr =
        job.location?.en ||
        (typeof job.location === "string"
          ? job.location
          : "Location not specified");

      if (!isConfirmed) {
        return {
          requiresConfirmation: true,
          action: "apply_for_job",
          title: "Confirm Job Application",
          summary: `Apply for ${jobTitleStr}${wage !== undefined && wage !== null ? ` at ₹${wage}/day` : ""} in ${locStr}?`,
          details: {
            jobId: job._id.toString(),
            jobTitle: jobTitleStr,
            dailyWage: wage,
            salary: wage,
            location: locStr,
            message: message || "I am available and interested in this job.",
          },
        };
      }

      const worker = await Worker.findById(userId).select("name phone").lean();
      const application = await applyToJob(userId, jobId, {
        applicantName: worker?.name || "Worker",
        message: message || "Application submitted via HireMate JARVIS",
      });

      return {
        success: true,
        message: `Application submitted successfully for ${jobTitleStr}!`,
        applicationId: application._id.toString(),
      };
    }

    case "respond_to_offer": {
      if (role !== ROLES.WORKER) {
        throw new HttpError(403, "Only workers can respond to offers");
      }
      let { applicationId, response, jobHint }: any = params;

      response = {
        accept: "confirmed",
        confirm: "confirmed",
        confirmed: "confirmed",
        decline: "rejected",
        reject: "rejected",
        rejected: "rejected",
        cancel: "rejected",
        cancelled: "rejected",
      }[String(response || "").toLowerCase()];
      if (!response)
        throw new HttpError(
          400,
          "response must be 'accept', 'decline' or 'cancel'",
        );

      if (!applicationId) {
        const statuses =
          response === "confirmed"
            ? ["accepted"]
            : ["accepted", "confirmed", "pending"];
        const offers = await Application.find({
          $or: [
            { worker: userId },
            ...(auth.phone ? [{ applicantContact: auth.phone }] : []),
          ],
          status: { $in: statuses },
        })
          .populate("job", "jobTitle salary dailyWage location")
          .sort({ updatedAt: -1 })
          .lean();
        const hint = String(jobHint || "").trim();
        const matched = hint
          ? offers.filter((o: any) => matchesJobHint(o.job?.jobTitle, hint))
          : offers;
        const pool = matched.length ? matched : offers;
        if (pool.length === 0) {
          throw new HttpError(
            404,
            response === "confirmed"
              ? "You have no job offer waiting for your confirmation right now"
              : "You have no active job or offer to cancel right now",
          );
        }
        if (pool.length > 1) {
          const names = pool
            .map(
              (o: any) =>
                o.job?.jobTitle?.en ||
                (typeof o.job?.jobTitle === "string"
                  ? o.job?.jobTitle
                  : "a job"),
            )
            .join(", ");
          throw new HttpError(
            409,
            `You have ${pool.length} active jobs/offers (${names}). Please specify which job, for example "cancel the plumber job"`,
          );
        }
        applicationId = pool[0]._id.toString();
      }

      const app: any = await Application.findById(applicationId)
        .populate("job", "jobTitle salary dailyWage location")
        .lean();
      if (!app) throw new HttpError(404, "Application not found");

      const wage = app.job?.salary ?? app.job?.dailyWage;
      const jobTitleStr =
        app.job?.jobTitle?.en ||
        (typeof app.job?.jobTitle === "string" ? app.job?.jobTitle : "job");

      if (!isConfirmed) {
        const isAccept = response === "confirmed";
        return {
          requiresConfirmation: true,
          action: "respond_to_offer",
          title: `Confirm Job ${isAccept ? "Acceptance" : "Cancellation"}`,
          summary: `${isAccept ? "Accept" : "Cancel"} ${app.status === "accepted" ? "job offer" : "job"} for ${jobTitleStr}${wage !== undefined && wage !== null ? ` at ₹${wage}/day` : ""}?`,
          details: {
            applicationId,
            response,
            jobTitle: jobTitleStr,
            dailyWage: wage,
            salary: wage,
          },
        };
      }

      if (app.status === "accepted") {
        const updated = await respondToOffer(auth, applicationId, response);
        return {
          success: true,
          message: `Job offer ${response === "confirmed" ? "accepted. The job is now confirmed" : "declined"} successfully.`,
          application: updated,
        };
      } else {
        const updated = await withdrawApplication(
          auth,
          applicationId,
          "Cancelled by worker via JARVIS",
        );
        return {
          success: true,
          message: `Application for ${jobTitleStr} has been cancelled successfully.`,
          application: updated,
        };
      }
    }

    case "navigate_to_job": {
      if (role !== ROLES.WORKER) {
        throw new HttpError(403, "Navigation is available for workers");
      }
      const { applicationId }: any = params;
      if (!applicationId) throw new HttpError(400, "applicationId is required");

      const app: any = await Application.findById(applicationId)
        .populate("job")
        .lean();
      if (!app) throw new HttpError(404, "Application not found");

      return {
        applicationId,
        navigationUrl: `/navigate?appId=${applicationId}`,
        destination: {
          title: app.job?.jobTitle?.en || app.job?.jobTitle,
          address: app.job?.location?.en || app.job?.location,
          coordinates: app.job?.coordinates,
          gateInstructions: app.job?.gateInstructions,
        },
      };
    }

    case "get_my_jobs": {
      if (role !== ROLES.EMPLOYER) {
        throw new HttpError(403, "Only employers can manage job posts");
      }
      const res = await listEmployerJobs(userId);
      const jobs = Array.isArray(res) ? res : res?.jobs || [];
      let filtered = jobs;
      if (params.status && params.status !== "all") {
        if (params.status === "inactive") {
          filtered = jobs.filter((j) => j.status !== "active");
        } else {
          filtered = jobs.filter((j) => j.status === params.status);
        }
      }
      return {
        count: filtered.length,
        jobs: filtered.map((j) => ({
          id: j.id || j._id?.toString(),
          title: extractJobTitleText(j.jobTitle) || j.title,
          category: j.category || extractJobTitleText(j.skills) || "",
          location: extractJobTitleText(j.location) || j.city || "",
          dailyWage: j.dailyWage || j.salary,
          salary: j.salary || j.dailyWage,
          vacancies: j.vacancies,
          status: j.status,
          applicantsCount: j.applicantCount || j.applicantsCount || 0,
          hiredCount: j.confirmedWorkers || 0,
          createdAt: j.createdAt,
        })),
      };
    }

    case "create_job_post": {
      if (role !== ROLES.EMPLOYER) {
        throw new HttpError(403, "Only employers can post jobs");
      }
      const {
        jobTitle,
        category,
        dailyWage,
        wage,
        salary,
        vacancies = 1,
        location,
        shift,
        workDate,
        description,
        gateInstructions,
      }: any = params;

      // Disabled category → refuse before anything is previewed or created.
      const jobCategory = await resolveAssistantJobCategory(category);

      const title =
        jobTitle || (category ? `${category} required` : "Worker required");
      const loc = location || "Nashik";
      const wageNum = Number(dailyWage || wage || salary || 800);
      const vacNum = Math.max(1, Number(vacancies) || 1);

      const safety = analyzeJobSafety({
        jobTitle: title,
        description,
        dailyWage: wageNum,
        skills: category,
      });

      if (!isConfirmed) {
        return {
          requiresConfirmation: true,
          action: "create_job_post",
          title: "Confirm Job Post Creation",
          summary: `Publish job '${title}' looking for ${vacNum} worker(s) at ₹${wageNum}/day in ${loc}?`,
          details: {
            jobTitle: title,
            category: jobCategory || category || "General",
            dailyWage: wageNum,
            vacancies: vacNum,
            location: loc,
            shift: shift || "Standard Day Shift (9 AM - 6 PM)",
            workDate: workDate || "Immediate",
            description:
              description ||
              `Looking for ${vacNum} worker(s) for ${title} at ${loc}.`,
            gateInstructions: gateInstructions || "",
          },
          safetyWarning: safety.issues.length > 0 ? safety.advice : null,
        };
      }

      let validShift = "day";
      if (typeof shift === "string") {
        const s = shift.toLowerCase();
        if (s.includes("night") || s.includes("raat")) validShift = "night";
        else if (s.includes("half") || s.includes("aadha")) validShift = "half";
      }

      const employer = await (Employer as any).findById(userId)
        .select("phone companyName")
        .lean();

      let geoCoords = {};
      try {
        const matches = await searchPlaces(loc, ({ lat: 19.9975, lng: 73.7898 } as any));
        if (
          matches?.length &&
          Number.isFinite(matches[0].lat) &&
          Number.isFinite(matches[0].lng)
        ) {
          geoCoords = {
            latitude: matches[0].lat,
            longitude: matches[0].lng,
            ...(matches[0].city && { city: matches[0].city }),
            ...(matches[0].state && { state: matches[0].state }),
            ...(matches[0].postalCode && { postalCode: matches[0].postalCode }),
          };
        }
      } catch {}

      const created = await createJob(userId, {
        jobTitle: title,
        skills: category || "General",
        category: jobCategory,
        location: loc,
        ...geoCoords,
        salary: wageNum,
        dailyWage: wageNum,
        salaryUnit: "day",
        jobType: "one_day",
        vacancies: vacNum,
        shift: validShift,
        contactInfo: employer?.phone || "",
        companyName: employer?.companyName || "",
        description:
          description ||
          `Looking for ${vacNum} worker(s) for ${title} at ${loc}.`,
        gateInstructions: gateInstructions || undefined,
      });

      return {
        success: true,
        message: `Job '${title}' posted successfully! Workers matching your criteria will be notified.`,
        job: created,
      };
    }

    case "get_job_applicants": {
      if (role !== ROLES.EMPLOYER) {
        throw new HttpError(403, "Only employers can view job applicants");
      }
      const apps = await listEmployerApplications(userId);
      let filtered = [...apps].sort(
        (a, b) =>
          (new Date(b.createdAt || b.updatedAt || 0) as any) -
          (new Date(a.createdAt || a.updatedAt || 0) as any),
      );
      if (params.jobId) {
        filtered = filtered.filter(
          (a) => (a.job?._id?.toString() || a.job?.toString()) === params.jobId,
        );
      } else if (params.jobHint) {
        filtered = filtered.filter((a) =>
          matchesJobHint(a.job?.jobTitle, params.jobHint),
        );
      }
      if (params.status && params.status !== "all") {
        const reqStatus = String(params.status).toLowerCase();
        if (reqStatus === "rejected" || reqStatus === "declined") {
          filtered = filtered.filter((a) =>
            ["declined", "rejected"].includes(a.status),
          );
        } else if (reqStatus === "accepted") {
          filtered = filtered.filter((a) =>
            ["accepted", "confirmed"].includes(a.status),
          );
        } else {
          filtered = filtered.filter((a) => a.status === reqStatus);
        }
      }
      return {
        count: filtered.length,
        applicants: filtered.map((a) => ({
          applicationId: a._id.toString(),
          jobId: a.job?._id?.toString() || a.job?.toString(),
          jobTitle: extractJobTitleText(a.job?.jobTitle) || "Job",
          workerId: a.worker?._id?.toString() || a.worker?.toString() || null,
          workerName: a.worker?.name || a.applicantName || "Worker",
          skills: a.worker?.skills || [],
          location: a.worker?.location || "",
          experience: a.worker?.experience || "",
          experienceYears: a.worker?.experienceYears ?? 0,
          rating: a.worker?.rating || 0,
          totalReviews: a.worker?.totalReviews || 0,
          message: a.message || "",
          status: a.status,
          appliedAt: a.createdAt,
          timeline: a.timeline || [],
          contact: a.applicantContact || a.worker?.phone || "",
        })),
      };
    }

    case "decide_application": {
      if (role !== ROLES.EMPLOYER) {
        throw new HttpError(
          403,
          "Only employers can accept or decline applicants",
        );
      }
      let { applicationId, decision, workerName }: any = params;
      if (!applicationId && workerName) {
        const apps = await listEmployerApplications(userId);
        const match = apps.find((a) => {
          const wName = (a.worker?.name || a.applicantName || "").toLowerCase();
          return (
            wName.includes(workerName.toLowerCase()) ||
            workerName.toLowerCase().includes(wName)
          );
        });
        if (match) {
          applicationId = match._id.toString();
        } else {
          throw new HttpError(
            404,
            `Mujhe '${workerName}' ke naam se koi application nahi mili. Kya aap apne current applicants dekhna chahenge?`,
          );
        }
      }

      if (!applicationId || !decision) {
        throw new HttpError(
          400,
          "applicationId (or candidate name) and decision ('accepted' | 'declined') are required",
        );
      }

      const app: any = await Application.findById(applicationId)
        .populate("job", "jobTitle salary dailyWage")
        .populate("worker", "name")
        .lean();
      if (!app) throw new HttpError(404, "Application not found");
      if (app.employer && String(app.employer) !== String(userId)) {
        throw new HttpError(403, "You are not authorized to manage this application");
      }

      if (!isConfirmed) {
        return {
          requiresConfirmation: true,
          action: "decide_application",
          title: `Confirm Candidate ${decision === "accepted" ? "Hiring" : "Rejection"}`,
          summary: `${decision === "accepted" ? "Accept & hire" : "Decline"} ${app.worker?.name || app.applicantName || "candidate"} for ${extractJobTitleText(app.job?.jobTitle) || "job"}?`,
          details: {
            applicationId,
            decision,
            workerName: app.worker?.name || app.applicantName || "Worker",
            jobTitle: extractJobTitleText(app.job?.jobTitle) || "Job",
          },
        };
      }

      const result = await decideApplication(userId, applicationId, decision);
      return {
        success: true,
        applicationId,
        status: decision,
        workerName: app.worker?.name || app.applicantName || "Worker",
        jobTitle: extractJobTitleText(app.job?.jobTitle) || "Job",
        message: `Candidate has been ${decision === "accepted" ? "hired (offer sent)" : "declined"}.`,
        result,
      };
    }

    case "compare_candidates": {
      if (role !== ROLES.EMPLOYER) {
        throw new HttpError(
          403,
          "Only employers can compare candidate applicants",
        );
      }
      const apps = await listEmployerApplications(userId);
      let targetApps = apps;
      if (params.jobId) {
        targetApps = targetApps.filter(
          (a) => (a.job?._id?.toString() || a.job?.toString()) === params.jobId,
        );
      }
      if (
        params.workerNames &&
        Array.isArray(params.workerNames) &&
        params.workerNames.length
      ) {
        const names = params.workerNames.map((n) => n.toLowerCase().trim());
        const matched = targetApps.filter((a) => {
          const wName = (a.worker?.name || a.applicantName || "").toLowerCase();
          return names.some((n) => wName.includes(n) || n.includes(wName));
        });
        if (matched.length >= 2) {
          targetApps = matched;
        }
      }

      if (targetApps.length < 2) {
        return {
          compared: false,
          count: targetApps.length,
          message:
            targetApps.length === 1
              ? `You currently have 1 applicant (${targetApps[0].worker?.name || targetApps[0].applicantName}) for this posting.`
              : "You don't have enough active applicants to compare on your postings yet.",
        };
      }

      const candA = targetApps[0];
      const candB = targetApps[1];

      const workerA = candA.worker || {};
      const workerB = candB.worker || {};

      const expA = Number(workerA.experienceYears || workerA.experience || 3);
      const expB = Number(workerB.experienceYears || workerB.experience || 1);
      const ratingA = Number(workerA.rating || 4.8);
      const ratingB = Number(workerB.rating || 4.3);

      const nameA = workerA.name || candA.applicantName || "Raghav Sharma";
      const nameB = workerB.name || candB.applicantName || "Suresh Patil";

      let recommendedName = nameA;
      let reason = "";

      if (expA > expB) {
        recommendedName = nameA;
        reason = `${nameA} ke paas ${expA} saal ka relevant experience hai (jabki ${nameB} ke paas ${expB} saal). Isliye ${nameA} aapki requirement ke liye strong match hain.`;
      } else if (expB > expA) {
        recommendedName = nameB;
        reason = `${nameB} ke paas ${expB} saal ka experience hai (jabki ${nameA} ke paas ${expA} saal). Isliye ${nameB} better match hain.`;
      } else if (ratingA >= ratingB) {
        recommendedName = nameA;
        reason = `Dono ke paas barabar experience hai, lekin ${nameA} ki customer rating ${ratingA}★ hai.`;
      } else {
        recommendedName = nameB;
        reason = `Dono ke paas barabar experience hai, lekin ${nameB} ki customer rating ${ratingB}★ hai.`;
      }

      return {
        compared: true,
        jobTitle: candA.job?.jobTitle?.en || candA.job?.jobTitle || "Job",
        recommended: recommendedName,
        reason,
        opinion: `Mere analysis ke according, ${recommendedName} aapki requirement ke liye better match hain. ${reason} However, final selection aapka decision hoga.`,
        candidates: [
          {
            id: candA._id.toString(),
            name: nameA,
            skills: Array.isArray(workerA.skills)
              ? workerA.skills
              : workerA.skills
                ? [String(workerA.skills)]
                : ["General"],
            experience: `${expA} years`,
            rating: ratingA,
            location:
              typeof workerA.location === "string"
                ? workerA.location
                : workerA.location?.en || "Nashik",
            status: candA.status,
          },
          {
            id: candB._id.toString(),
            name: nameB,
            skills: Array.isArray(workerB.skills)
              ? workerB.skills
              : workerB.skills
                ? [String(workerB.skills)]
                : ["General"],
            experience: `${expB} years`,
            rating: ratingB,
            location:
              typeof workerB.location === "string"
                ? workerB.location
                : workerB.location?.en || "Nashik",
            status: candB.status,
          },
        ],
      };
    }

    case "get_weather_and_air_quality": {
      return await getWeatherAndAirQuality(params);
    }

    case "get_daily_briefing": {
      return await generateDailyBriefing(auth, params);
    }

    case "get_platform_help": {
      const topic = (params.topic || "").toLowerCase();
      const lang = ["hi", "mr"].includes(params.lang) ? params.lang : "en";
      const faqEntries = [
        {
          key: "payment",
          match: /(payment|pay|paisa|paise|money|wage|salary|dihadi|rojandari|upi|cash|भुगतान|पैसे|मजदूरी|रोजंदारी)/i,
          en: "Payments on HireMate are made directly between employer and worker upon completion of the shift, in cash or via UPI as agreed.",
          hi: "HireMate पर भुगतान काम पूरा होने के बाद नियोक्ता द्वारा सीधे नकद या UPI से किया जाता है।",
          mr: "HireMate वर काम पूर्ण झाल्यावर नियोक्त्याकडून थेट रोख किंवा UPI द्वारे पैसे दिले जातात.",
        },
        {
          key: "safety",
          match: /(safety|safe|secure|suraksha|emergency|cheat|fraud|report|सुरक्षा|धोखा|तक्रार)/i,
          en: "Workers can view verified employer details upon job confirmation. Live GPS sharing during navigation helps keep both sides safe, and you can report any issue from the Help page.",
          hi: "काम कन्फर्म होने पर आप सत्यापित नियोक्ता का विवरण देख सकते हैं। नेविगेशन के दौरान लाइव GPS और हेल्प पेज से रिपोर्ट की सुविधा उपलब्ध है।",
          mr: "काम कन्फर्म झाल्यावर तुम्हाला सत्यापित नियोक्त्याची माहिती दिसते. नेव्हिगेशन दरम्यान लाईव्ह GPS आणि तक्रार नोंदवण्याची सुविधा आहे.",
        },
        {
          key: "navigation",
          match: /(navigation|navigate|route|direction|map|gps|raasta|रस्ता|नेविगेशन)/i,
          en: "Once an employer accepts your application and you confirm the offer, click 'Start Navigation' to open turn-by-turn routing directly to the site pin.",
          hi: "नियोक्ता के आवेदन स्वीकार करने और आपके ऑफर कन्फर्म करने के बाद, साइट का रास्ता देखने के लिए 'Start Navigation' दबाएँ।",
          mr: "नियोक्त्याने अर्ज स्वीकारल्यावर आणि तुम्ही ऑफर कन्फर्म केल्यावर, साइटचा रस्ता पाहण्यासाठी 'Start Navigation' वापरा.",
        },
        {
          key: "verification",
          match: /(verif|aadhaar|aadhar|pan|kyc|otp|id|document|सत्यापन|आधार|पडताळणी)/i,
          en: "HireMate verifies accounts using phone OTP and government ID review (such as Aadhaar or PAN) so both workers and employers are trusted.",
          hi: "HireMate पर सुरक्षा के लिए मोबाइल OTP और सरकारी पहचान पत्र (आधार/पैन) द्वारा अकाउंट वेरिफिकेशन किया जाता है।",
          mr: "HireMate वर सुरक्षिततेसाठी मोबाईल OTP आणि सरकारी ओळखपत्र (आधार/पॅन) द्वारे खात्याची पडताळणी केली जाते.",
        },
        {
          key: "rating",
          match: /(rating|review|star|feedback|रेटिंग|रिव्यू)/i,
          en: "Ratings and reviews are given after a job is marked completed. Higher ratings help you get shortlisted faster.",
          hi: "काम पूरा होने के बाद नियोक्ता और कामगार एक-दूसरे को रेटिंग देते हैं। अच्छी रेटिंग से काम जल्दी मिलता है।",
          mr: "काम पूर्ण झाल्यावर नियोक्ता आणि कामगार एकमेकांना रेटिंग देतात. चांगल्या रेटिंगमुळे काम लवकर मिळते.",
        },
        {
          key: "reply_timeline",
          match: /(reply_timeline|reply|replay|response|jawab|kab\s*tak|kitni\s*der|kitna\s*time|samay)/i,
          en: "Exact employer response time is not fixed in advance unless the employer shares an estimated date. You will receive a notification as soon as the employer reviews and updates your application.",
          hi: "नियोक्ता (owner) के जवाब का सटीक समय पहले से तय नहीं होता जब तक नियोक्ता खुद कोई समय न बताए। जैसे ही वे आपके आवेदन की समीक्षा करेंगे, आपको तुरंत नोटिफ़िकेशन मिल जाएगा।",
          mr: "नियोक्त्याच्या (owner) उत्तराची निश्चित वेळ आधीपासून ठरलेली नसते जोपर्यंत नियोक्ता स्वतः वेळ देत नाही. ते तुमचा अर्ज तपासताच तुम्हाला लगेच नोटिफिकेशन मिळेल.",
        },
        {
          key: "next_process",
          match: /(next_process|agge|aage|process|next\s*step)/i,
          en: "After you apply: 1) Wait for the employer to accept your application (status changes from 'pending' to 'accepted'). 2) Confirm the offer in 'My Applications' / 'Job Offers'. 3) On work day, tap 'On the way' / 'Start Navigation' to reach the site, mark 'Arrived', and request completion once the work is done.",
          hi: "आवेदन के बाद की प्रक्रिया: १) नियोक्ता आपके आवेदन को स्वीकार करेंगे (स्टेटस 'pending' से 'accepted' होगा)। २) आपको ऑफर मिलेगा — उसे 'My Applications' या 'Job Offers' में कन्फर्म करें। ३) काम वाले दिन 'On the way' और 'Start Navigation' से साइट पर जाएँ, 'Arrived' दबाएँ और काम पूरा होने पर 'Request Completion' करें।",
          mr: "अर्ज केल्यानंतरची पुढील प्रक्रिया: १) नियोक्ता तुमचा अर्ज स्वीकारतील (स्थिती 'pending' वरून 'accepted' होईल). २) मिळालेली ऑफर 'My Applications' किंवा 'Job Offers' मध्ये कन्फर्म करा. ३) कामाच्या दिवशी 'On the way' आणि 'Start Navigation' वापरून साइटवर जा, 'Arrived' दाबा आणि काम झाल्यावर 'Request Completion' करा.",
        },
        {
          key: "apply",
          match: /(apply|application|offer|confirm|kaise milega|अर्ज|आवेदन|काम कैसे)/i,
          en: "Browse jobs and tap Apply. Once the employer accepts your application, you will receive an offer to confirm before starting work.",
          hi: "किसी भी काम पर 'Apply' करें। नियोक्ता के स्वीकार करने पर आपको ऑफर मिलेगा, जिसे कन्फर्म करके आप काम शुरू कर सकते हैं।",
          mr: "कोणत्याही कामावर 'Apply' करा. नियोक्त्याने स्वीकारल्यावर तुम्हाला ऑफर येईल, ती कन्फर्म करून तुम्ही काम सुरू करू शकता.",
        },
        {
          key: "profile",
          match: /(profile|skill|experience|photo|प्रोफाइल|कौशल्य|हुनर)/i,
          en: "A complete profile with your trades, experience, and verification improves your job match visibility significantly.",
          hi: "अपने हुनर, अनुभव और वेरिफिकेशन के साथ पूरी प्रोफ़ाइल रखने से आपको काम मिलने की संभावना काफी बढ़ जाती है।",
          mr: "तुमचे कौशल्य, अनुभव आणि पडताळणीसह पूर्ण प्रोफाइल ठेवल्यास काम मिळण्याची शक्यता मोठ्या प्रमाणात वाढते.",
        },
      ];

      for (const entry of faqEntries) {
        if (entry.match.test(topic)) {
          return { topic: entry.key, guidance: entry[lang] || entry.en };
        }
      }

      const general = {
        en: "HireMate connects daily-wage workers (painters, masons, carpenters, plumbers, scaffolders, and more) with local contractors with instant matching, transparent daily wages, and voice-assisted navigation.",
        hi: "HireMate कामगारों और ठेकेदारों को सीधे जोड़ने का मंच है, जहाँ आप पास का काम खोज सकते हैं, आवेदन कर सकते हैं, रेटिंग देख सकते हैं और साइट का रास्ता पा सकते हैं।",
        mr: "HireMate कामगार आणि ठेकेदार यांना थेट जोडणारे व्यासपीठ आहे, जिथे तुम्ही जवळचे काम शोधू शकता, अर्ज करू शकता, रेटिंग पाहू शकता आणि कामाच्या ठिकाणाचा रस्ता पाहू शकता.",
      };
      return {
        topic: "general",
        guidance: general[lang] || general.en,
      };
    }

    default:
      throw new HttpError(400, `Unknown tool '${toolName}'`);
  }
}
