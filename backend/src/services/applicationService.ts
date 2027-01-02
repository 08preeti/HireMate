import mongoose from "mongoose";
import Application from "../models/Application.js";
import Job from "../models/Job.js";
import Worker from "../models/Worker.js";
import { HttpError } from "../utils/httpError.js";
import {
  JOURNEY_TRANSITIONS,
  validateReason,
} from "../validators/applicationValidators.js";
import {
  EMPLOYER_CANCELLABLE,
  WORKER_CANCELLABLE,
  reasonRequired,
} from "../constants/workRules.js";
import { LOCATION_SHARING_STATUSES } from "../constants/locationRules.js";
import { publishChanged } from "./trackingHub.js";
import { assertJobApproved } from "../utils/jobModeration.js";
import { assertEmployerCanPostJobs } from "./employerApprovalService.js";
import { assertWorkerVerified } from "./workerService.js";
import {
  consumeCreditForApplication,
  compensateFailedApplicationCredit,
} from "./workerCreditService.js";
import { assertJobCanAcceptApplication } from "./employerSubscriptionService.js";
import {
  RESERVING_STATUSES,
  assertJobOpen,
  healJobStatus,
  reserveVacancy,
  releaseVacancy,
  runAtomic,
  withVacancyCountsFor,
} from "./vacancyService.js";
import {
  notifyApplicationCreated,
  notifyApplicationDecision,
  notifyApplicationEnded,
  notifyJobFilled,
  notifyOfferResponse,
  notifyWorkerStatusChange,
} from "./notificationService.js";

const UNDECIDED = ["pending", "declined", "rejected", "withdrawn", "cancelled"];

const LOCATION_SHARING = LOCATION_SHARING_STATUSES;

const entry = (event, by) => ({ event, by, at: new Date() });

export const ownsApplication = (auth, application) =>
  (application.worker && application.worker.toString() === auth.id) ||
  (auth.phone && application.applicantContact === auth.phone);

const WORKER_FIELDS_FOR_EMPLOYER =
  "name phone skills location gender rating totalReviews";

function shapeForEmployer(application) {
  const contactAllowed = !UNDECIDED.includes(application.status);
  const locationAllowed =
    contactAllowed &&
    application.locationConsent === true &&
    !application.isCompleted &&
    LOCATION_SHARING.includes(application.status);

  if (!contactAllowed) delete application.applicantContact;
  if (!locationAllowed) delete application.liveLocation;
  if (application.worker && !contactAllowed) delete application.worker.phone;
  return application;
}

export function shapeForWorker(application) {
  const plain =
    typeof application.toObject === "function"
      ? application.toObject()
      : application;
  if (
    UNDECIDED.includes(plain.status) &&
    plain.job &&
    typeof plain.job === "object"
  ) {
    delete plain.job.contactInfo;
  }
  return plain;
}

async function attachJobCounts(applications) {
  // One call for the whole list, so older jobs without a counter are counted in a single query.
  const withJob = applications.filter(
    (a) => a.job && typeof a.job === "object",
  );
  const counted = await withVacancyCountsFor(withJob.map((a) => a.job));
  withJob.forEach((a, i) => {
    a.job = counted[i];
  });
}

export async function listEmployerApplications(employerId) {
  const applications = await Application.find({ employer: employerId })
    .sort({ createdAt: -1, _id: 1 }) // _id keeps records with equal timestamps in their previous order
    .populate("job")
    .populate("worker", WORKER_FIELDS_FOR_EMPLOYER)
    .lean();
  await attachJobCounts(applications);
  return applications.map(shapeForEmployer);
}

export async function listLiveApplications(employerId) {
  const applications = await Application.find({
    employer: employerId,
    isCompleted: false,
    status: { $nin: UNDECIDED },
  })
    .sort({ _id: 1 }) // the order clients already receive, now that an index can serve this query
    .populate("job")
    .populate("worker", WORKER_FIELDS_FOR_EMPLOYER)
    .lean();
  await attachJobCounts(applications);
  return applications.map(shapeForEmployer);
}

export async function decideApplication(employerId, applicationId, decision) {
  if (!mongoose.isValidObjectId(applicationId))
    throw new HttpError(400, "Invalid application id");

  const application = await Application.findById(applicationId);
  if (!application) throw new HttpError(404, "Not found");

  const job = await Job.findById(application.job);
  const ownsIt =
    application.employer.toString() === employerId &&
    (!job || job.employer.toString() === employerId);
  if (!ownsIt) throw new HttpError(403, "Not authorized");
  if (!job) throw new HttpError(404, "Job not found");
  // Never confirm a new worker on a job that moderation has taken offline, or for an unverified employer.
  if (decision === "accepted") {
    await assertEmployerCanPostJobs(employerId);
    assertJobApproved(job);
  }

  const pendingFilter = {
    _id: application._id,
    employer: employerId,
    status: "pending",
  };
  const alreadyDecided = () =>
    new HttpError(
      409,
      `Application is already ${application.status.replace(/_/g, " ")}`,
    );

  let decided;
  if (decision === "accepted") {
    decided = await runAtomic(async (session, onUndo) => {
      await reserveVacancy(job._id, session);
      onUndo(() => releaseVacancy(job._id));
      const updated = await Application.findOneAndUpdate(
        pendingFilter,
        {
          $set: { status: decision },
          $push: { timeline: entry(decision, "employer") },
        },
        { new: true, session },
      );
      if (!updated) throw alreadyDecided();
      return updated;
    });
  } else {
    decided = await Application.findOneAndUpdate(
      pendingFilter,
      {
        $set: { status: decision },
        $push: { timeline: entry(decision, "employer") },
      },
      { new: true },
    );
    if (!decided) throw alreadyDecided();
  }

  await notifyApplicationDecision(decided, job, decision);
  if (decision === "accepted" && job.status === "active") {
    const after = await Job.findById(job._id).select(
      "status employer jobTitle",
    );
    if (after?.status === "filled") await notifyJobFilled(after, decided);
  }
  return decided;
}

export async function applyToJob(workerId, jobId, { applicantName, message }) {
  const worker = await Worker.findById(workerId);
  if (!worker) throw new HttpError(401, "Account not found");
  assertWorkerVerified(worker);

  const name = applicantName || worker.name;
  const contact = worker.phone;
  if (!name || !contact) throw new HttpError(400, "Name and contact required");

  if (!mongoose.isValidObjectId(jobId))
    throw new HttpError(400, "Invalid job id");
  await healJobStatus(jobId);
  const job = await Job.findById(jobId);
  if (!job) throw new HttpError(404, "Job not found");
  assertJobOpen(job);

  const existing = await Application.findOne({
    job: job._id,
    $or: [{ worker: worker._id }, { applicantContact: contact }],
  });
  if (existing) throw new HttpError(400, "Already applied");

  await assertJobCanAcceptApplication(job);

  const application = await runAtomic(async (session, onUndo) => {
    const appId = new mongoose.Types.ObjectId();
    const creditTx = await consumeCreditForApplication({
      workerId: worker._id,
      jobId: job._id,
      applicationId: appId,
      session,
    });
    onUndo(() =>
      compensateFailedApplicationCredit({
        workerId: worker._id,
        jobId: job._id,
        applicationId: appId,
        bucket: creditTx?.bucket === "free" ? "free" : "purchased",
      }),
    );

    try {
      const appDoc = {
        _id: appId,
        job: job._id,
        employer: job.employer,
        worker: worker._id,
        applicantName: name,
        applicantContact: contact,
        message: typeof message === "string" ? message.trim() : undefined,
      };
      const created = session
        ? await Application.create([appDoc], { session })
        : await Application.create(appDoc);
      return Array.isArray(created) ? created[0] : created;
    } catch (err: any) {
      if (err.code === 11000) throw new HttpError(400, "Already applied");
      throw err;
    }
  });
  await notifyApplicationCreated(application, job);
  return application;
}

export async function respondToOffer(auth, applicationId, response) {
  if (!mongoose.isValidObjectId(applicationId))
    throw new HttpError(400, "Invalid application id");

  const application = await Application.findById(applicationId);
  if (!application) throw new HttpError(404, "Not found");
  if (!ownsApplication(auth, application))
    throw new HttpError(403, "Not authorized");
  if (auth?.id) {
    const worker = await Worker.findById(auth.id);
    if (worker) assertWorkerVerified(worker);
  }

  const updated = await runAtomic(async (session, onUndo) => {
    const changed = await Application.findOneAndUpdate(
      { _id: application._id, status: "accepted" },
      {
        $set: { status: response },
        $push: { timeline: entry(response, "worker") },
      },
      { new: true, session },
    );
    if (!changed) {
      const current = application.status;
      throw new HttpError(
        409,
        UNDECIDED.includes(current) && current !== "rejected"
          ? "There is no offer to respond to"
          : `Offer is already ${current.replace(/_/g, " ")}`,
      );
    }
    if (response === "rejected") {
      onUndo(() =>
        Application.updateOne(
          { _id: changed._id, status: "rejected" },
          {
            $set: { status: "accepted" },
            $pull: { timeline: { event: "rejected" } },
          },
        ),
      );
      await releaseVacancy(changed.job, session);
    }
    return changed;
  });

  const job = await Job.findById(updated.job);
  await notifyOfferResponse(updated, job, response);
  return updated;
}

async function endApplication(
  application,
  newStatus,
  by,
  reason = "",
  extraFilter = {},
) {
  const previous = application.status;
  const heldVacancy = RESERVING_STATUSES.includes(previous);
  return runAtomic(async (session, onUndo) => {
    const ended = await Application.findOneAndUpdate(
      { _id: application._id, status: previous, ...extraFilter },
      {
        $set: {
          status: newStatus,
          locationConsent: false,
          ...(reason && { cancellationReason: reason }),
        },
        $unset: { liveLocation: "", locationConsentAt: "" },
        $push: {
          timeline: {
            ...entry(newStatus, by),
            ...(reason && { note: reason }),
          },
        },
      },
      { new: true, session },
    );
    if (!ended)
      throw new HttpError(409, "Application status changed, please refresh");
    publishChanged(ended._id);
    if (heldVacancy) {
      onUndo(() =>
        Application.updateOne(
          { _id: ended._id, status: newStatus },
          {
            $set: { status: previous },
            $unset: { cancellationReason: "" },
            $pull: { timeline: { event: newStatus } },
          },
        ),
      );
      await releaseVacancy(ended.job, session);
    }
    return ended;
  });
}

export async function withdrawApplication(auth, applicationId, reasonInput) {
  if (!mongoose.isValidObjectId(applicationId))
    throw new HttpError(400, "Invalid application id");
  const application = await Application.findById(applicationId);
  if (!application) throw new HttpError(404, "Not found");
  if (!ownsApplication(auth, application))
    throw new HttpError(403, "Not authorized");
  if (auth?.id) {
    const worker = await Worker.findById(auth.id);
    if (worker) assertWorkerVerified(worker);
  }
  if (!WORKER_CANCELLABLE.includes(application.status)) {
    throw new HttpError(
      409,
      `Cannot withdraw an application that is ${application.status.replace(/_/g, " ")}`,
    );
  }
  const reason = validateReason(reasonInput, {
    required: reasonRequired(application),
    label: "Reason for cancelling",
  });
  const ended = await endApplication(
    application,
    "withdrawn",
    "worker",
    reason,
    { completionRequestedAt: null },
  );
  await notifyApplicationEnded(
    ended,
    await Job.findById(ended.job),
    "withdrawn",
  );
  return ended;
}

export async function cancelApplication(
  employerId,
  applicationId,
  reasonInput,
) {
  if (!mongoose.isValidObjectId(applicationId))
    throw new HttpError(400, "Invalid application id");
  const application = await Application.findById(applicationId);
  if (!application) throw new HttpError(404, "Not found");
  if (application.employer.toString() !== employerId)
    throw new HttpError(403, "Not authorized");
  await assertEmployerCanPostJobs(employerId);
  if (!EMPLOYER_CANCELLABLE.includes(application.status)) {
    throw new HttpError(
      409,
      `Cannot cancel an application that is ${application.status.replace(/_/g, " ")}`,
    );
  }
  const reason = validateReason(reasonInput, {
    required: reasonRequired(application),
    label: "Reason for cancelling",
  });
  const ended = await endApplication(
    application,
    "cancelled",
    "employer",
    reason,
  );
  await notifyApplicationEnded(
    ended,
    await Job.findById(ended.job),
    "cancelled",
  );
  return ended;
}

export async function markReviewed(employerId, applicationId) {
  if (!mongoose.isValidObjectId(applicationId))
    throw new HttpError(400, "Invalid application id");
  const application =
    await Application.findById(applicationId).select("employer");
  if (!application) throw new HttpError(404, "Not found");
  if (application.employer.toString() !== employerId)
    throw new HttpError(403, "Not authorized");
  await Application.updateOne(
    {
      _id: application._id,
      status: "pending",
      "timeline.event": { $ne: "reviewed" },
    },
    { $push: { timeline: entry("reviewed", "employer") } },
  );
}

export async function updateApplicationStatus(auth, applicationId, status) {
  if (!mongoose.isValidObjectId(applicationId))
    throw new HttpError(400, "Invalid application id");

  const application = await Application.findById(applicationId);
  if (!application) throw new HttpError(404, "Not found");
  if (!ownsApplication(auth, application))
    throw new HttpError(403, "Not authorized");
  if (auth?.id) {
    const worker = await Worker.findById(auth.id);
    if (worker) assertWorkerVerified(worker);
  }

  const allowedFrom = JOURNEY_TRANSITIONS[status] || [];
  if (!allowedFrom.includes(application.status)) {
    throw new HttpError(
      409,
      application.status === "accepted"
        ? "Confirm the offer before starting the job"
        : `Cannot change status from ${application.status.replace(/_/g, " ")} to ${status.replace(/_/g, " ")}`,
    );
  }

  const updated = await Application.findOneAndUpdate(
    { _id: application._id, status: application.status },
    { $set: { status }, $push: { timeline: entry(status, "worker") } },
    { new: true },
  );
  if (!updated)
    throw new HttpError(409, "Application status changed, please refresh");
  publishChanged(updated._id);
  await notifyWorkerStatusChange(updated, status);
}

export async function setLocationConsent(auth, applicationId, consent) {
  if (!mongoose.isValidObjectId(applicationId))
    throw new HttpError(400, "Invalid application id");

  const application = await Application.findById(applicationId);
  if (!application) throw new HttpError(404, "Not found");
  if (!ownsApplication(auth, application))
    throw new HttpError(403, "Not authorized");
  if (auth?.id) {
    const worker = await Worker.findById(auth.id);
    if (worker) assertWorkerVerified(worker);
  }

  if (!consent) {
    await Application.updateOne(
      { _id: application._id },
      {
        $set: { locationConsent: false },
        $unset: { liveLocation: "", locationConsentAt: "" },
      },
    );
    publishChanged(application._id);
    return false;
  }

  const updated = await Application.findOneAndUpdate(
    {
      _id: application._id,
      isCompleted: false,
      status: { $in: LOCATION_SHARING },
    },
    {
      $set: { locationConsent: true, locationConsentAt: new Date() },
      $unset: { liveLocation: "" },
    },
    { new: true },
  );
  if (!updated)
    throw new HttpError(
      409,
      "Location can only be shared for a confirmed, active job",
    );
  publishChanged(updated._id);
  return true;
}

export async function getRatingByName(name) {
  const [row] = await Application.aggregate([
    {
      $match: {
        applicantName: String(name),
        isCompleted: true,
        rating: { $gt: 0 },
      },
    },
    { $group: { _id: null, avg: { $avg: "$rating" }, total: { $sum: 1 } } },
  ]);
  if (!row) return { rating: 0, total: 0 };
  return { rating: row.avg.toFixed(1), total: row.total };
}
