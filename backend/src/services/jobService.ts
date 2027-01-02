import mongoose from "mongoose";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import { ROLES } from "../constants/roles.js";
import { withVacancyCounts, withVacancyCountsFor } from "./vacancyService.js";
import { HttpError } from "../utils/httpError.js";
import { notifyMatchingWorkers } from "./notificationService.js";
import { enqueueJob } from "./jobQueue.js";
import { JOB_TYPES, registerBackgroundJobHandlers } from "./jobHandlers.js";
import { composeDescription } from "../constants/jobRules.js";
import { loggable } from "../utils/privacy.js";
import { resolvePhotos } from "./jobPhotos.js";
import { withSchemaDefaults } from "../utils/leanDefaults.js";
import {
  resolveNewJobCategory,
  attachCategoryMediaToJob,
  attachCategoryMediaToJobs,
} from "./platformSettings.js";
import { assertEmployerCanPostJobs } from "./employerApprovalService.js";
import { assertEmployerCanCreateOrReopenJob } from "./employerSubscriptionService.js";
import { expireFeaturedJobs } from "./featuredJobService.js";
import { createReport } from "./reportService.js";
import {
  ADMIN_ONLY_JOB_FIELDS,
  isJobPublic,
  publicJobFilter,
} from "../utils/jobModeration.js";
import { autoApproveJobsEnabled } from "./jobModerationPolicy.js";

const everyLanguage = (value) => ({ en: value, hi: value, mr: value });

function stripAdminModerationFields(jobObj) {
  delete jobObj.moderationReason;
  delete jobObj.moderatedBy;
  delete jobObj.moderatedAt;
  return jobObj;
}

export async function createJob(employerId, fields) {
  await assertEmployerCanPostJobs(employerId);
  await assertEmployerCanCreateOrReopenJob(employerId);
  const summaryMode = fields.summary !== undefined;
  const description = summaryMode
    ? composeDescription(fields)
    : (fields.description ?? "");
  const {
    jobTitle,
    skills,
    location,
    summary,
    vacancies,
    description: _legacy,
    photos: photoInput,
    moderationStatus: _ignoredModerationStatus,
    moderationReason: _ignoredModerationReason,
    moderatedBy: _ignoredModeratedBy,
    moderatedAt: _ignoredModeratedAt,
    ...rest
  } = fields;
  const photos = photoInput?.length ? resolvePhotos(photoInput) : undefined;
  // Single gate for every way a job gets created (form, JARVIS): no new job in a disabled category.
  const category =
    rest.category !== undefined
      ? await resolveNewJobCategory(rest.category)
      : undefined;
  const moderationStatus = (await autoApproveJobsEnabled())
    ? "approved"
    : "pending";
  const job = await Job.create({
    ...rest,
    ...(category !== undefined && { category }),
    jobTitle: everyLanguage(jobTitle),
    description: everyLanguage(description),
    skills: everyLanguage(skills ?? ""),
    location: everyLanguage(location),
    ...(summaryMode && { summary }),
    vacancies,
    filledPositions: 0,
    ...(photos && { photos, photoCount: photos.length }),
    employer: employerId,
    status: "active",
    moderationStatus,
  });
  if (moderationStatus === "approved") {
    registerBackgroundJobHandlers();
    void enqueueJob(
      JOB_TYPES.NOTIFY_MATCHING_WORKERS,
      { jobId: String(job._id), job: job.toObject?.() ?? job },
      { dedupeKey: `job_match:${job._id}` },
    ).catch((err) => {
      console.error("[queue] notify enqueue failed, running inline:", err?.message);
      void notifyMatchingWorkers(job);
    });
  }
  const { photos: _bytes, ...plain } = withVacancyCounts(job);
  return attachCategoryMediaToJob(plain);
}

export async function listActiveJobs(query: { page?: unknown; limit?: unknown } = {}) {
  await expireFeaturedJobs().catch(() => {});
  const filter = { status: "active", ...publicJobFilter() };
  const hasPagination = query.page !== undefined || query.limit !== undefined;
  const page = Math.max(1, Number.parseInt(String(query.page ?? "1"), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(query.limit ?? "20"), 10) || 20));

  let dbQuery = Job.find(filter)
    .select(`-contactInfo ${ADMIN_ONLY_JOB_FIELDS}`)
    .sort({ isFeatured: -1, createdAt: -1, _id: 1 });
  if (hasPagination) dbQuery = dbQuery.skip((page - 1) * limit).limit(limit);

  const [jobs, total] = await Promise.all([
    dbQuery.lean(),
    hasPagination ? Job.countDocuments(filter) : Promise.resolve(0),
  ]);
  const omitted = `contactInfo ${ADMIN_ONLY_JOB_FIELDS}`
    .replace(/-/g, "")
    .split(/\s+/);
  const counted = await withVacancyCountsFor(
    withSchemaDefaults(Job.schema, jobs, omitted),
  );
  const items = await attachCategoryMediaToJobs(counted);
  if (!hasPagination) return items;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNext: page < totalPages,
      hasPrevious: page > 1,
    },
  };
}

export async function getPublicJob(id, auth) {
  const job = await Job.findById(id).select("-contactInfo");
  if (!job) throw new HttpError(404, "Job not found");
  const isOwner =
    auth?.role === ROLES.EMPLOYER && String(job.employer) === String(auth.id);

  if (auth?.role !== ROLES.WORKER) {
    if (!isJobPublic(job) && !isOwner)
      throw new HttpError(404, "Job not found");
    const [counted] = await withVacancyCountsFor([job]);
    if (!isOwner) stripAdminModerationFields(counted);
    return attachCategoryMediaToJob(counted);
  }

  const mine = [{ worker: auth.id }];
  if (auth.phone) mine.push({ applicantContact: auth.phone } as any);
  if (!isJobPublic(job)) {
    const hasApplied = await Application.exists({ job: job._id, $or: mine });
    if (!hasApplied) throw new HttpError(404, "Job not found");
  }

  const accepted = await Application.exists({
    job: job._id,
    $or: mine,
    status: {
      $in: ["accepted", "confirmed", "on_the_way", "arrived", "completed"],
    },
  });
  if (!accepted) {
    const [counted] = await withVacancyCountsFor([job]);
    stripAdminModerationFields(counted);
    return attachCategoryMediaToJob(counted);
  }

  const [withContact] = await withVacancyCountsFor([job]);
  withContact.contactInfo =
    (await Job.findById(id).select("contactInfo").lean())?.contactInfo || "";
  stripAdminModerationFields(withContact);
  return attachCategoryMediaToJob(withContact);
}

export async function getJob(id) {
  const job = await Job.findById(id);
  if (!job) throw new HttpError(404, "Job not found");
  return job;
}

export async function reportJob(id, workerId, reasonInput, category) {
  await getJob(id);
  if (
    reasonInput !== undefined &&
    reasonInput !== null &&
    typeof reasonInput !== "string"
  )
    throw new HttpError(400, "Reason must be text");
  // Saved as a real Report so it appears in the Super Admin Reports queue.
  const result = await createReport({
    reporter: { id: workerId, role: ROLES.WORKER },
    targetType: "job",
    targetId: id,
    reason: reasonInput ?? "",
    category,
  } as any);
  return {
    success: true,
    message: "Report submitted. We will review this job.",
    reference: result.reference,
  };
}

export async function getJobPhoto(id, index) {
  const i = Number(index);
  if (!mongoose.isValidObjectId(id) || !Number.isInteger(i) || i < 0)
    throw new HttpError(404, "Photo not found");
  // Fetch only the requested photo, not every photo stored on the job.
  const job: any = await Job.findById(id, {
    moderationStatus: 1,
    photos: { $slice: [i, 1] },
  });
  if (
    !job ||
    job.moderationStatus === "rejected" ||
    job.moderationStatus === "suspended"
  )
    throw new HttpError(404, "Photo not found");
  const photo = job?.photos?.[0];
  if (!photo) throw new HttpError(404, "Photo not found");
  return { contentType: photo.contentType, data: photo.data };
}
