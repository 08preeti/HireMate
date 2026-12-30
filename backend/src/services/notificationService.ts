import mongoose from "mongoose";
import Notification from "../models/Notification.js";
import Worker from "../models/Worker.js";
import Application from "../models/Application.js";
import Admin from "../models/Admin.js";
import {
  ADMIN_ACCOUNT_TYPES,
  ADMIN_PERMISSIONS,
} from "../constants/adminRoles.js";
import { ROLES } from "../constants/roles.js";
import { HttpError } from "../utils/httpError.js";
import { distanceKm } from "../utils/geo.js";
import { hasSubscribers, hubKey, publish } from "./notificationHub.js";

const MAX_PAGE_SIZE = 50;
const NEARBY_RADIUS_KM = 20;

const clean = (obj) =>
  Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== undefined && v !== null),
  );

async function createMany(docs, label = "notification") {
  if (!docs.length) return { created: 0, existing: 0 };
  try {
    const ops = docs.map(({ recipient, dedupeKey, ...rest }) => ({
      updateOne: {
        filter: { recipient, dedupeKey },
        update: { $setOnInsert: clean(rest) },
        upsert: true,
      },
    }));
    const result = await Notification.bulkWrite(ops, { ordered: false });
    const created = result.upsertedCount ?? 0;
    console.log(
      `[notifications] ${label}: attempted=${docs.length} created=${created} existing=${docs.length - created}`,
    );
    if (created) await pushCreated(result.upsertedIds, docs);
    return { created, existing: docs.length - created };
  } catch (err) {
    const writeErrors = err.writeErrors || err.result?.getWriteErrors?.() || [];
    const real = writeErrors.filter((e) => (e.code ?? e.err?.code) !== 11000);
    if (err.code === 11000 || (writeErrors.length && !real.length))
      return { created: 0, existing: docs.length };
    console.error(
      `[notifications] ${label} FAILED (${docs.length} docs):`,
      err.message,
      real.length ? real.map((e) => e.errmsg || e.err?.errmsg) : err.stack,
    );
    return { created: 0, existing: 0, error: err };
  }
}

async function pushCreated(upsertedIds, docs) {
  try {
    const inserted = Object.entries(upsertedIds ?? {})
      .map(([index, id]) => ({
        id,
        key: hubKey(docs[Number(index)].role, docs[Number(index)].recipient),
      }))
      .filter(({ key }) => hasSubscribers(key));
    if (!inserted.length) return;
    const saved = await Notification.find({
      _id: { $in: inserted.map(({ id }) => id) },
    }).lean();
    for (const n of saved)
      publish(
        hubKey(n.role, n.recipient),
        "notification",
        publicShape(n as any),
        String(n._id),
      );
  } catch (err) {
    console.error("[notifications] live delivery failed:", err.message);
  }
}

const publicShape = ({
  _id,
  type,
  title,
  message,
  job,
  application,
  isRead,
  createdAt,
}) => ({ _id, type, title, message, job, application, isRead, createdAt });

const reasonText = (application) =>
  application.cancellationReason
    ? ` Reason: ${application.cancellationReason}`
    : "";

const text = (field) => field?.en || field?.hi || field?.mr || "";
const jobName = (job) => text(job?.jobTitle) || "a job";

const norm = (value) =>
  String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

const hasPhrase = (haystack, phrase) =>
  !!phrase && ` ${haystack} `.includes(` ${phrase} `);

const SKILL_ALIASES = {
  electrician: ["wireman", "lineman", "auto electrician"],
  "security guard": ["watchman", "gatekeeper"],
  "house maid": ["maid", "housekeeping"],
  "delivery boy": ["delivery rider", "delivery"],
  cleaner: ["sweeper", "cleaning"],
  gardener: ["mali"],
  mason: ["rajmistri", "brick layer"],
  cook: ["chef"],
};

function skillMatches(workerSkills, jobSkills) {
  const hay = norm(jobSkills);
  if (!hay) return false;
  return String(workerSkills || "")
    .split(/[,;|]/)
    .map(norm)
    .filter(Boolean)
    .some((phrase) =>
      [phrase, ...(SKILL_ALIASES[phrase] || [])].some(
        (p) => hasPhrase(hay, p) || hasPhrase(p, hay),
      ),
    );
}

const GENERIC_PLACES = new Set([
  "india",
  "andhra pradesh",
  "assam",
  "bihar",
  "chhattisgarh",
  "delhi",
  "goa",
  "gujarat",
  "haryana",
  "himachal pradesh",
  "jharkhand",
  "karnataka",
  "kerala",
  "madhya pradesh",
  "maharashtra",
  "odisha",
  "punjab",
  "rajasthan",
  "tamil nadu",
  "telangana",
  "uttar pradesh",
  "uttarakhand",
  "west bengal",
]);
const GENERIC_WORDS = new Set([
  "road",
  "nagar",
  "near",
  "city",
  "east",
  "west",
  "north",
  "south",
  "colony",
  "sector",
  "phase",
  "area",
  "chowk",
  "marg",
]);

function locationMatches(workerLocation, jobLocation) {
  const job = norm(jobLocation);
  if (!job) return false;
  return String(workerLocation || "")
    .split(/[,;|\n]/)
    .map(norm)
    .filter((part) => part.length >= 3 && !GENERIC_PLACES.has(part))
    .some((part) => {
      if (hasPhrase(job, part)) return true;
      const words = part
        .split(" ")
        .filter((w) => w.length >= 3 && !GENERIC_WORDS.has(w));
      return words.length > 0 && words.every((w) => hasPhrase(job, w));
    });
}

function isNearby(worker, job) {
  const { lat, lng } = worker.currentLocation || {};
  return !!(
    lat &&
    lng &&
    job.latitude &&
    job.longitude &&
    distanceKm(lat, lng, job.latitude, job.longitude) <= NEARBY_RADIUS_KM
  );
}

// Exported for tests/diagnostics.
export const workerMatchesJob = (worker, job) =>
  skillMatches(worker.skills, text(job.skills) || text(job.jobTitle)) &&
  (locationMatches(worker.location, text(job.location)) ||
    isNearby(worker, job));

export async function notifyMatchingWorkers(job) {
  try {
    // Read workers in batches and keep only the matches, so memory does not grow with the user base.
    let candidates = 0;
    const matched = [];
    const cursor = Worker.find({
      skills: { $exists: true, $nin: [null, ""] },
    })
      .select("skills location currentLocation notificationPrefs")
      .lean()
      .cursor({ batchSize: 500 });
    for await (const w of cursor) {
      candidates += 1;
      if (w.notificationPrefs?.jobMatches !== false && workerMatchesJob(w, job))
        matched.push(w);
    }
    console.log(
      `[notifications] job_match job=${job._id} candidates=${candidates} matched=${matched.length}`,
    );

    await createMany(
      matched.map((w) => ({
        recipient: w._id,
        role: ROLES.WORKER,
        type: "job_match",
        title: "New job matching your skills",
        message: `${jobName(job)}${text(job.location) ? ` in ${text(job.location)}` : ""} — ₹${job.salary}`,
        job: job._id,
        dedupeKey: `job_match:${job._id}`,
      })),
      "job_match",
    );
  } catch (err) {
    console.error(
      "[notifications] job_match FAILED:",
      err.stack || err.message,
    );
  }
}

export function notifyApplicationCreated(application, job) {
  const name = application.applicantName || "A worker";
  return createMany(
    [
      {
        recipient: application.worker,
        role: ROLES.WORKER,
        type: "application_submitted",
        title: "Application submitted",
        message: `You applied for ${jobName(job)}.`,
        job: job._id,
        application: application._id,
        dedupeKey: `application_submitted:${application._id}`,
      },
      {
        recipient: application.employer,
        role: ROLES.EMPLOYER,
        type: "new_application",
        title: "New application",
        message: `${name} applied for ${jobName(job)}.`,
        job: job._id,
        application: application._id,
        dedupeKey: `new_application:${application._id}`,
      },
    ],
    "application_created",
  );
}

const workerIdOf = async (application) =>
  application.worker ||
  (application.applicantContact &&
    (
      await Worker.findOne({ phone: application.applicantContact })
        .select("_id")
        .lean()
    )?._id);

const DECISION_EVENTS = {
  accepted: {
    type: "application_accepted",
    title: "Application accepted - new offer",
    verb: "accepted. You have a new offer to confirm or reject",
  },
  declined: {
    type: "application_declined",
    title: "Application declined",
    verb: "declined",
  },
};

export async function notifyApplicationDecision(application, job, decision) {
  const event = DECISION_EVENTS[decision];
  if (!event) return;
  const workerId = await workerIdOf(application);
  if (!workerId) {
    console.warn(
      `[notifications] ${event.type} skipped: no worker for application ${application._id}`,
    );
    return;
  }
  await createMany(
    [
      {
        recipient: workerId,
        role: ROLES.WORKER,
        type: event.type,
        title: event.title,
        message: `Your application for ${jobName(job)} was ${event.verb}.`,
        job: job._id,
        application: application._id,
        dedupeKey: `${event.type}:${application._id}`,
      },
    ],
    event.type,
  );
}

const OFFER_EVENTS = {
  confirmed: {
    type: "offer_confirmed",
    title: "Offer confirmed",
    verb: "confirmed",
  },
  rejected: {
    type: "offer_rejected",
    title: "Offer rejected",
    verb: "rejected",
  },
};

export async function notifyOfferResponse(application, job, response) {
  const event = OFFER_EVENTS[response];
  if (!event) return;
  const workerId = await workerIdOf(application);
  const confirmed = response === "confirmed";
  await createMany(
    [
      {
        recipient: application.employer,
        role: ROLES.EMPLOYER,
        type: event.type,
        title: event.title,
        message: `${application.applicantName || "A worker"} ${event.verb} the offer for ${jobName(job)}.`,
        job: job?._id,
        application: application._id,
        dedupeKey: `${event.type}:${application._id}`,
      },
      ...(workerId
        ? [
            {
              recipient: workerId,
              role: ROLES.WORKER,
              type: event.type,
              title: confirmed ? "Job confirmed" : "Offer rejected",
              message: confirmed
                ? `You accepted the offer. ${jobName(job)} is confirmed.`
                : `You rejected the offer for ${jobName(job)}.`,
              job: job?._id,
              application: application._id,
              dedupeKey: `${event.type}:${application._id}:worker`,
            },
          ]
        : []),
    ],
    event.type,
  );
}

export async function notifyJobFilled(job, application) {
  await createMany(
    [
      {
        recipient: job.employer,
        role: ROLES.EMPLOYER,
        type: "job_filled",
        title: "Job filled",
        message: `All positions for ${jobName(job)} are now filled. New applications are paused.`,
        job: job._id,
        application: application._id,
        dedupeKey: `job_filled:${application._id}`,
      },
    ],
    "job_filled",
  );
}

export async function notifyApplicationEnded(application, job, status) {
  if (status === "withdrawn") {
    await createMany(
      [
        {
          recipient: application.employer,
          role: ROLES.EMPLOYER,
          type: "application_withdrawn",
          title: "Application withdrawn",
          message: `${application.applicantName || "A worker"} withdrew from ${jobName(job)}.${reasonText(application)}`,
          job: job?._id,
          application: application._id,
          dedupeKey: `application_withdrawn:${application._id}`,
        },
      ],
      "application_withdrawn",
    );
    return;
  }
  const workerId = await workerIdOf(application);
  if (!workerId) return;
  await createMany(
    [
      {
        recipient: workerId,
        role: ROLES.WORKER,
        type: "application_cancelled",
        title: "Job cancelled",
        message: `The employer cancelled your work for ${jobName(job)}.${reasonText(application)}`,
        job: job?._id,
        application: application._id,
        dedupeKey: `application_cancelled:${application._id}`,
      },
    ],
    "application_cancelled",
  );
}

const WORKER_STATUS_EVENTS = {
  on_the_way: {
    type: "worker_on_the_way",
    title: "Worker is on the way",
    verb: "is on the way for",
  },
  arrived: {
    type: "worker_arrived",
    title: "Worker has arrived",
    verb: "has arrived for",
  },
};

export async function notifyWorkerStatusChange(application, status) {
  const event = WORKER_STATUS_EVENTS[status];
  if (!event) return;
  const application_ = await application.populate("job", "jobTitle");
  await createMany(
    [
      {
        recipient: application.employer,
        role: ROLES.EMPLOYER,
        type: event.type,
        title: event.title,
        message: `${application.applicantName || "A worker"} ${event.verb} ${jobName(application_.job)}.`,
        job: application_.job?._id,
        application: application._id,
        dedupeKey: `${event.type}:${application._id}`,
      },
    ],
    event.type,
  );
}

export async function notifyCompletionRequested(application) {
  const populated = await application.populate("job", "jobTitle");
  await createMany(
    [
      {
        recipient: application.employer,
        role: ROLES.EMPLOYER,
        type: "completion_requested",
        title: "Completion requested",
        message: `${application.applicantName || "A worker"} says the work for ${jobName(populated.job)} is finished. Please review and confirm.`,
        job: populated.job?._id,
        application: application._id,
        dedupeKey: `completion_requested:${application._id}:${new Date(application.completionRequestedAt).getTime()}`,
      },
    ],
    "completion_requested",
  );
}

export async function notifyCompletionDecision(application, decision) {
  const workerId = await workerIdOf(application);
  if (!workerId) return;
  const populated = await application.populate("job", "jobTitle");
  const approved = decision === "approved";
  await createMany(
    [
      {
        recipient: workerId,
        role: ROLES.WORKER,
        type: approved ? "completion_approved" : "completion_rejected",
        title: approved ? "Work completed" : "Completion not accepted",
        message: approved
          ? `The employer confirmed that ${jobName(populated.job)} is complete.`
          : `The employer did not accept completion of ${jobName(populated.job)}. Reason: ${application.completionRejection?.reason || "not given"}`,
        job: populated.job?._id,
        application: application._id,
        dedupeKey: approved
          ? `completion_approved:${application._id}`
          : `completion_rejected:${application._id}:${new Date(application.completionRejection?.at || Date.now()).getTime()}`,
      },
    ],
    approved ? "completion_approved" : "completion_rejected",
  );
}

export async function notifyReviewReceived(application, by) {
  const populated = await application.populate("job", "jobTitle");
  const toEmployer = by === "worker";
  const recipient = toEmployer
    ? application.employer
    : await workerIdOf(application);
  if (!recipient) return;
  const stars = toEmployer ? application.employerRating : application.rating;
  await createMany(
    [
      {
        recipient,
        role: toEmployer ? ROLES.EMPLOYER : ROLES.WORKER,
        type: "review_received",
        title: "New review received",
        message: toEmployer
          ? `${application.applicantName || "The worker"} rated you ${stars}/5 for ${jobName(populated.job)}.`
          : `You were rated ${stars}/5 for ${jobName(populated.job)}.`,
        job: populated.job?._id,
        application: application._id,
        dedupeKey: `review_received:${application._id}:${by}`,
      },
    ],
    "review_received",
  );
}

const STOP_COPY = {
  closed: {
    title: "Job closed",
    declined: (name) =>
      `${name} was closed by the employer and your application was declined.`,
    held: (name) =>
      `${name} was closed. Your application stays on hold until the employer reopens the job.`,
    offer: (name) =>
      `${name} was closed to new applicants, but your offer is still valid. Please confirm or reject it.`,
  },
  filled: {
    title: "Job filled",
    declined: (name) =>
      `All positions for ${name} were filled and your application was declined.`,
    offer: (name) =>
      `All positions for ${name} are now filled. Your offer is still valid. Please confirm or reject it.`,
  },
  completed: {
    title: "Job completed",
    declined: (name) =>
      `${name} was completed by the employer and your application was declined.`,
    offer: (name) =>
      `${name} was completed. Your pending offer is still open. Please confirm or reject it.`,
  },
};

export async function notifyJobClosed(
  job,
  { kind = "closed", pending = [], offers = [], declinedPending = false } = {},
) {
  try {
    const copy = STOP_COPY[kind];
    if (!copy) return;
    const name = jobName(job);
    const stamp = new Date(
      job.closedAt || job.completedAt || job.updatedAt || Date.now(),
    ).getTime();
    const docs = [];
    for (const app of pending) {
      const message = declinedPending ? copy.declined(name) : copy.held?.(name);
      if (!message) continue;
      const recipient = await workerIdOf(app);
      if (recipient)
        docs.push({
          recipient,
          role: ROLES.WORKER,
          type: "job_closed",
          title: copy.title,
          message,
          job: job._id,
          application: app._id,
          dedupeKey: `job_${kind}:${job._id}:${stamp}`,
        });
    }
    for (const app of offers) {
      const recipient = await workerIdOf(app);
      if (recipient)
        docs.push({
          recipient,
          role: ROLES.WORKER,
          type: "job_closed",
          title: copy.title,
          message: copy.offer(name),
          job: job._id,
          application: app._id,
          dedupeKey: `job_${kind}:${job._id}:${stamp}`,
        });
    }
    await createMany(docs, `job_${kind}`);
  } catch (err) {
    console.error(
      "[notifications] job_closed FAILED:",
      err.stack || err.message,
    );
  }
}

export async function notifyJobUpdated(job, labels, applications) {
  try {
    if (!labels.length) return;
    const name = jobName(job);
    const list = labels.join(", ");
    const docs = [];
    for (const app of applications) {
      const recipient = await workerIdOf(app);
      if (!recipient) continue;
      const hired = ["confirmed", "on_the_way", "arrived"].includes(app.status);
      docs.push({
        recipient,
        role: ROLES.WORKER,
        type: "job_updated",
        title: hired ? "Your confirmed job was updated" : "Job updated",
        message: hired
          ? `${name} was updated (${list}). Please review the details of your confirmed job.`
          : `${name} was updated (${list}). Please review before you respond.`,
        job: job._id,
        application: app._id,
        dedupeKey: `job_updated:${job._id}:${job.revision}`,
      });
    }
    await createMany(docs, "job_updated");
  } catch (err) {
    console.error(
      "[notifications] job_updated FAILED:",
      err.stack || err.message,
    );
  }
}

const MODERATED_COPY = {
  rejected: {
    title: "Your job was rejected",
    message: (name, reason) =>
      `${name} was rejected. Workers can no longer see it.${reason ? ` Reason: ${reason}` : ""}`,
  },
  suspended: {
    title: "Your job was suspended",
    message: (name, reason) =>
      `${name} was suspended. Workers can no longer see it.${reason ? ` Reason: ${reason}` : ""}`,
  },
  approved: {
    title: "Your job is live",
    message: (name, reason) =>
      `${name} was approved and is now live for workers.${reason ? ` Note: ${reason}` : ""}`,
  },
};

export async function notifyJobModerated(
  job,
  { status, reason = "" }: any = {},
) {
  try {
    const copy = MODERATED_COPY[status];
    if (!copy || !job?.employer) return;
    const cleanReason = String(reason || "").trim();
    const stamp = new Date(job.moderatedAt || Date.now()).getTime();
    await createMany(
      [
        {
          recipient: job.employer,
          role: ROLES.EMPLOYER,
          type: "job_moderated",
          title: copy.title,
          message: copy.message(jobName(job), cleanReason),
          job: job._id,
          meta: { moderationStatus: status, reason: cleanReason },
          dedupeKey: `job_moderated:${job._id}:${status}:${stamp}`,
        },
      ],
      "job_moderated",
    );
  } catch (err) {
    console.error(
      "[notifications] job_moderated FAILED:",
      err.stack || err.message,
    );
  }
}

const UNAVAILABLE_COPY = {
  declined: (name) =>
    `${name} was removed by HireMate moderation, so your application was closed. You can apply again if the job comes back.`,
  cancelled: (name) =>
    `${name} was removed by HireMate moderation, so your job offer was cancelled.`,
  held: (name) =>
    `${name} was removed by HireMate moderation. Your confirmed work was not cancelled automatically. Please check with the employer or contact HireMate support before you go.`,
};

export async function notifyJobUnavailable(
  job,
  _moderationStatus,
  affected = [],
) {
  try {
    if (!affected.length) return;
    const name = jobName(job);
    const docs = [];
    for (const { application, outcome } of affected) {
      const builder = UNAVAILABLE_COPY[outcome];
      if (!builder || !application) continue;
      const recipient = await workerIdOf(application);
      if (!recipient) continue;
      docs.push({
        recipient,
        role: ROLES.WORKER,
        type: "job_unavailable",
        title: "Job no longer available",
        message: builder(name),
        job: job._id,
        application: application._id,
        meta: { outcome },
        dedupeKey: `job_unavailable:${application._id}:${job._id}`,
      });
    }
    await createMany(docs, "job_unavailable");
  } catch (err) {
    console.error(
      "[notifications] job_unavailable FAILED:",
      err.stack || err.message,
    );
  }
}

const scope = (auth) => ({ recipient: auth.id, role: auth.role });

function assertId(id) {
  if (!mongoose.isValidObjectId(id))
    throw new HttpError(400, "Invalid notification id");
}

export async function listNotifications(auth, { page, limit, filter }) {
  const p = Math.max(parseInt(page, 10) || 1, 1);
  const l = Math.min(Math.max(parseInt(limit, 10) || 20, 1), MAX_PAGE_SIZE);
  const query = {
    ...scope(auth),
    ...(filter === "unread" && { isRead: false }),
    ...(filter === "read" && { isRead: true }),
  };

  // .then() turns the query into one promise that can safely be awaited twice.
  const countUnread = Notification.countDocuments({
    ...scope(auth),
    isRead: false,
  }).then((n) => n);
  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(query)
      .sort({ createdAt: -1 })
      .skip((p - 1) * l)
      .limit(l)
      .lean(),
    // With the "unread" filter both totals are the same query: run it once.
    filter === "unread" ? countUnread : Notification.countDocuments(query),
    countUnread,
  ]);
  return {
    notifications,
    total,
    unreadCount,
    page: p,
    limit: l,
    hasMore: p * l < total,
  };
}

export async function getUnreadCount(auth) {
  return {
    unreadCount: await Notification.countDocuments({
      ...scope(auth),
      isRead: false,
    }),
  };
}

export async function markRead(auth, id) {
  assertId(id);
  const notification = await Notification.findOneAndUpdate(
    { _id: id, ...scope(auth) },
    { $set: { isRead: true, readAt: new Date() } },
    { new: true },
  ).lean();
  if (!notification) throw new HttpError(404, "Notification not found");
  return { notification };
}

export async function markAllRead(auth) {
  const { modifiedCount } = await Notification.updateMany(
    { ...scope(auth), isRead: false },
    { $set: { isRead: true, readAt: new Date() } },
  );
  return { updated: modifiedCount };
}

export async function getPreferences(auth) {
  const worker = await Worker.findById(auth.id)
    .select("notificationPrefs")
    .lean();
  if (!worker) throw new HttpError(404, "Account not found");
  return { jobMatches: worker.notificationPrefs?.jobMatches !== false };
}

export async function setPreferences(auth, body) {
  if (typeof body?.jobMatches !== "boolean")
    throw new HttpError(400, "jobMatches must be true or false");
  const worker = await Worker.findByIdAndUpdate(
    auth.id,
    { $set: { "notificationPrefs.jobMatches": body.jobMatches } },
    { new: true },
  )
    .select("notificationPrefs")
    .lean();
  if (!worker) throw new HttpError(404, "Account not found");
  return { jobMatches: worker.notificationPrefs?.jobMatches !== false };
}

export async function deleteNotification(auth, id) {
  assertId(id);
  const deleted = await Notification.findOneAndDelete({
    _id: id,
    ...scope(auth),
  });
  if (!deleted) throw new HttpError(404, "Notification not found");
  return { success: true };
}

/**
 * Tells a suspended user how their appeal was decided. `note` is the admin's message written
 * for the user. Best effort: a notification failure must never undo the decision.
 * Note: a user whose appeal is denied stays suspended and cannot open the notification list,
 * so the same text is also returned by GET /api/appeals/mine (the page they CAN open).
 */
export async function notifyAppealDecision({
  role,
  recipient,
  reference,
  decision,
  note,
  kind = "account_suspension",
}) {
  if (!recipient || !["worker", "employer"].includes(role)) return;
  const approved = decision === "approved";
  const tail = note ? ` Message from the team: ${note}` : "";
  const approvedMsg =
    kind === "warning"
      ? `Your appeal ${reference} was approved and the warning strike was removed.${tail}`
      : kind === "job_suspension"
        ? `Your appeal ${reference} was approved and your job is active again.${tail}`
        : `Your appeal ${reference} was approved and your account is active again.${tail}`;
  const deniedMsg =
    kind === "warning"
      ? `Your appeal ${reference} was reviewed and the warning remains on record.${tail}`
      : kind === "job_suspension"
        ? `Your appeal ${reference} was reviewed and the job remains suspended.${tail}`
        : `Your appeal ${reference} was reviewed and your account stays suspended.${tail}`;
  await createMany(
    [
      {
        recipient,
        role,
        type: approved ? "appeal_approved" : "appeal_denied",
        title: approved ? "Appeal approved" : "Appeal not approved",
        message: approved ? approvedMsg : deniedMsg,
        dedupeKey: `appeal_decision:${reference}`,
      },
    ],
    "appeal_decision",
  );
}

const REPORT_UPDATE_COPY = {
  under_review: {
    type: "report_under_review",
    title: "Your report is being reviewed",
    message: (ref, label) =>
      `Our team has started reviewing your report ${ref}${label ? ` about ${label}` : ""}.`,
  },
  resolved: {
    type: "report_resolved",
    title: "Your report was resolved",
    message: (ref, label) =>
      `Your report ${ref}${label ? ` about ${label}` : ""} has been reviewed and resolved. Thank you for helping keep HireMate safe.`,
  },
  rejected: {
    type: "report_dismissed",
    title: "Your report was closed",
    message: (ref, label) =>
      `Your report ${ref}${label ? ` about ${label}` : ""} was reviewed and closed with no action. You can file a new report if something changes.`,
  },
};

/**
 * Tells the reporter that an admin moved their report forward. The text is deliberately generic:
 * it never contains admin notes, resolution text or admin names. Best effort: a failure here must
 * never undo the admin's status change. Reports without a reporterId (very old ones) are skipped.
 */
export async function notifyReportUpdate(report, status) {
  const copy = REPORT_UPDATE_COPY[status];
  if (!copy || !report?.reporterId) return;
  if (!["worker", "employer"].includes(report.reporterType)) return;
  const isClosing = status === "resolved" || status === "rejected";
  const customMessage =
    isClosing && report.reporterOutcomeMessage
      ? report.reporterOutcomeMessage
      : "";
  const closeStamp =
    isClosing && report.closedAt
      ? `:${new Date(report.closedAt).getTime()}`
      : "";
  await createMany(
    [
      {
        recipient: report.reporterId,
        role: report.reporterType,
        type: copy.type,
        title: copy.title,
        message:
          customMessage || copy.message(report.reference, report.subjectLabel),
        dedupeKey: `report:${report.reference}:${status}${closeStamp}`,
      },
    ],
    "report_update",
  );
}

const SUBJECT_COPY = {
  received: (ref, label, isJob) => ({
    type: "report_received",
    title: isJob
      ? "A report was filed about your job"
      : "A report was filed about you",
    message: `Report ${ref}${label ? ` (${label})` : ""} is waiting for review by our team. The reporter's identity is not shared. You can follow it under My Reports → Reports about me.`,
    dedupeKey: `report_subject:${ref}:received`,
  }),
  disclosure: (ref, label, isJob, text) => ({
    type: "report_received",
    title: isJob
      ? "A report was filed about your job"
      : "A report was filed about you",
    message: text
      ? `${text} (Report ${ref})`
      : `Report ${ref}${label ? ` (${label})` : ""} is under review by our team. See My Reports → Reports about me.`,
    dedupeKey: `report_subject:${ref}:disclosure`,
  }),
  ask_side: (ref, label, isJob, text) => ({
    type: "report_received",
    title: isJob
      ? "Our team asked for your side on a job report"
      : "Our team asked for your side on a report",
    message: `${text} (Report ${ref})`,
    dedupeKey: `report_subject:${ref}:ask_side:${Date.now()}`,
  }),
  outcome: (ref, label, _isJob, text, stamp = "") => ({
    type: "report_outcome",
    title: "A report about you was closed",
    message: text
      ? `${text} (Report ${ref})`
      : `Report ${ref}${label ? ` (${label})` : ""} was reviewed and closed by our team. See My Reports → Reports about me for details.`,
    dedupeKey: `report_subject:${ref}:outcome${stamp ? `:${stamp}` : ""}`,
  }),
  warning: (ref, label, _isJob, text) => ({
    type: "report_warning",
    title: "Warning from the HireMate team",
    message: `${text} (Report ${ref})`,
    dedupeKey: `report_subject:${ref}:warning:${Date.now()}`,
  }),
};

/**
 * Tells the REPORTED party about a report. Never includes who reported them. Best effort.
 * `account` = { type: "worker" | "employer", id } (for a job report this is the job's owner).
 */
export async function notifyReportSubject(report, kind, account, text = "") {
  const build = SUBJECT_COPY[kind];
  if (!build || !account?.id || !["worker", "employer"].includes(account.type))
    return;
  const stamp =
    kind === "outcome" && report.closedAt
      ? new Date(report.closedAt).getTime()
      : "";
  const copy = build(
    report.reference,
    report.subjectLabel,
    report.subjectType === "job",
    text,
    stamp,
  );
  await createMany(
    [
      {
        recipient: account.id,
        role: account.type,
        type: copy.type,
        title: copy.title,
        message: copy.message,
        dedupeKey: copy.dedupeKey,
      },
    ],
    "report_subject",
  );
}

/**
 * Notifies one or more admin accounts (e.g. escalation, overdue alert). Best effort and deduped.
 */
export async function notifyAdmins({
  adminIds = [],
  type,
  title,
  message,
  dedupeKey,
  meta,
}) {
  const uniqueIds = [...new Set(adminIds.map(String))].filter((id) =>
    mongoose.isValidObjectId(id),
  );
  if (!uniqueIds.length) return { created: 0, existing: 0 };
  return createMany(
    uniqueIds.map((id) => ({
      recipient: id,
      role: "admin",
      type,
      title,
      message,
      meta,
      dedupeKey: `${dedupeKey}:${id}`,
    })),
    type,
  );
}

export async function listAdminNotifications(
  adminId,
  { page = 1, limit = 20 } = {},
) {
  return listNotifications({ id: adminId, role: "admin" }, {
    page,
    limit,
  } as any);
}

export async function markAdminNotificationRead(adminId, id) {
  return markRead({ id: adminId, role: "admin" }, id);
}

export async function notifyModerationAdmins({
  type,
  title,
  message,
  dedupeKey,
  meta,
  excludeAdminId,
}: any = {}) {
  const admins = await (Admin as any)
    .find({
      status: "active",
      $or: [
        { accountType: ADMIN_ACCOUNT_TYPES.SUPER_ADMIN },
        { permissions: ADMIN_PERMISSIONS.REPORTS_MANAGE },
      ],
    })
    .select("_id")
    .lean();
  const ids = admins
    .map((a) => String(a._id))
    .filter((id) => !excludeAdminId || id !== String(excludeAdminId));
  return notifyAdmins({ adminIds: ids, type, title, message, dedupeKey, meta });
}

export async function notifySuspensionExpired({ role, recipient }) {
  if (!recipient || !["worker", "employer"].includes(role)) return;
  await createMany(
    [
      {
        recipient,
        role,
        type: "suspension_expired",
        title: "Your temporary suspension has ended",
        message:
          "Your temporary suspension period is over and your account is active again.",
        dedupeKey: `suspension_expired:${role}:${recipient}:${Date.now()}`,
      },
    ],
    "suspension_expired",
  );
}

export async function notifyUserVerification({
  role,
  recipient,
  type,
  title,
  message,
  meta,
  dedupeKey,
}) {
  if (!recipient || !["worker", "employer"].includes(role)) return;
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return;
  await createMany(
    [
      {
        recipient,
        role,
        type,
        title,
        message,
        meta,
        dedupeKey:
          dedupeKey ||
          `${type}:${role}:${recipient}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
      },
    ],
    type,
  );
}

export async function notifyVerificationAdmins({
  type,
  title,
  message,
  meta,
  dedupeKey,
}) {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db)
    return { created: 0, existing: 0 };
  const admins = await (Admin as any)
    .find({
      status: "active",
      $or: [
        { accountType: ADMIN_ACCOUNT_TYPES.SUPER_ADMIN },
        { permissions: ADMIN_PERMISSIONS.USERS_MANAGE },
      ],
    })
    .select("_id")
    .lean();
  const ids = admins.map((a) => String(a._id));
  if (!ids.length) return { created: 0, existing: 0 };
  return notifyAdmins({
    adminIds: ids,
    type,
    title,
    message,
    meta,
    dedupeKey:
      dedupeKey ||
      `${type}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
  });
}
