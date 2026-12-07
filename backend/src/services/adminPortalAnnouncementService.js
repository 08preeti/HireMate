import mongoose from "mongoose";
import Announcement from "../models/Announcement.js";
import Notification from "../models/Notification.js";
import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import { HttpError } from "../utils/httpError.js";
import {
  cleanText,
  escapeRegex,
  paginated,
  parsePagination,
} from "../utils/adminPortalUtils.js";
import { auditFromRequest } from "./adminAuditService.js";

const STATUSES = ["draft", "scheduled", "published", "archived"];
const AUDIENCES = ["workers", "employers", "all"];
const PRIORITIES = ["normal", "important", "urgent"];
const BATCH = 1000;

const announcementDto = (item) => ({
  id: String(item._id),
  title: item.title,
  body: item.body,
  audience: item.audience,
  status: item.status,
  priority: item.priority,
  scheduledAt: item.scheduledAt || null,
  publishedAt: item.publishedAt || null,
  archivedAt: item.archivedAt || null,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
  createdBy: item.createdBy
    ? { name: item.createdBy.name || item.createdByName || "", email: item.createdBy.email || item.createdByEmail || "" }
    : item.createdByName
      ? { name: item.createdByName, email: item.createdByEmail || "" }
      : undefined,
  delivery: item.delivery || { status: "not_sent" },
});

/**
 * Real delivery: announcement notifications are written to the existing
 * HireMate Notification collection for the targeted Worker / Employer accounts.
 * There is no email/SMS provider in this deployment, so the portal reports
 * precisely how many in-app notifications were created.
 */
async function deliverAnnouncement(announcement) {
  const attemptedAt = new Date();
  try {
    const recipients = [];
    if (announcement.audience === "workers" || announcement.audience === "all") {
      const workers = await Worker.find({ status: { $ne: "suspended" } }).select("_id").lean();
      recipients.push(...workers.map((worker) => ({ recipient: worker._id, role: "worker" })));
    }
    if (announcement.audience === "employers" || announcement.audience === "all") {
      const employers = await Employer.find({ status: { $ne: "suspended" } }).select("_id").lean();
      recipients.push(...employers.map((employer) => ({ recipient: employer._id, role: "employer" })));
    }

    let created = 0;
    const dedupeKey = `announcement:${announcement._id}`;
    for (let i = 0; i < recipients.length; i += BATCH) {
      const batch = recipients.slice(i, i + BATCH);
      const ops = batch.map(({ recipient, role }) => ({
        updateOne: {
          filter: { recipient, dedupeKey },
          update: {
            $setOnInsert: {
              recipient,
              role,
              type: "announcement",
              title: announcement.title,
              message: announcement.body.slice(0, 500),
              dedupeKey,
            },
          },
          upsert: true,
        },
      }));
      const result = await Notification.bulkWrite(ops, { ordered: false });
      created += result.upsertedCount ?? 0;
    }

    return {
      status: "sent",
      message: `Created ${created} in-app notification${created === 1 ? "" : "s"} for ${recipients.length} active account${recipients.length === 1 ? "" : "s"}.`,
      attemptedAt,
    };
  } catch (err) {
    console.error("Announcement delivery failed:", err.message);
    return { status: "failed", message: "Notification delivery failed.", attemptedAt };
  }
}

async function publishOne(announcement, req) {
  if (announcement.status === "published")
    throw new HttpError(409, "This announcement is already published.");
  if (announcement.status === "archived")
    throw new HttpError(409, "Restore or duplicate this archived announcement before publishing.");

  announcement.status = "published";
  announcement.publishedAt = new Date();
  announcement.delivery = await deliverAnnouncement(announcement);
  await announcement.save();

  await auditFromRequest(req, {
    action: "announcement.published",
    module: "announcements",
    targetType: "announcement",
    targetId: announcement._id,
    targetLabel: announcement.title,
    details: { audience: announcement.audience, deliveryStatus: announcement.delivery.status },
  });
  return announcement;
}

export async function processDueAnnouncements() {
  const due = await Announcement.find({ status: "scheduled", scheduledAt: { $lte: new Date() } }).limit(25);
  for (const announcement of due) {
    try {
      await publishOne(announcement, null);
    } catch (err) {
      console.error("Announcement auto-publish failed:", err.message);
    }
  }
}

export async function listAnnouncements(rawQuery = {}) {
  await processDueAnnouncements();
  const { page, limit, skip } = parsePagination(rawQuery);
  const filter = {};
  if (STATUSES.includes(rawQuery.status)) filter.status = rawQuery.status;
  if (AUDIENCES.includes(rawQuery.audience)) filter.audience = rawQuery.audience;
  const search = cleanText(rawQuery.search);
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ title: rx }, { body: rx }];
  }

  const [items, total] = await Promise.all([
    Announcement.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Announcement.countDocuments(filter),
  ]);

  return paginated(items.map(announcementDto), total, page, limit);
}

export async function getAnnouncementDetail(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Announcement not found");
  const item = await Announcement.findById(id).lean();
  if (!item) throw new HttpError(404, "Announcement not found");
  return announcementDto(item);
}

function parseScheduledAt(value) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, "Choose a valid schedule time.");
  return date;
}

export async function createAnnouncement(req) {
  const title = cleanText(req.body?.title, 160);
  const body = cleanText(req.body?.body, 5000);
  const audience = req.body?.audience;
  const status = req.body?.status || "draft";
  const priority = req.body?.priority || "normal";
  if (title.length < 3) throw new HttpError(400, "Give the announcement a clear title.");
  if (body.length < 10) throw new HttpError(400, "Write at least 10 characters of content.");
  if (!AUDIENCES.includes(audience)) throw new HttpError(400, "Choose a valid audience.");
  if (!["draft", "scheduled", "published"].includes(status))
    throw new HttpError(400, "Choose a valid status.");
  if (!PRIORITIES.includes(priority)) throw new HttpError(400, "Choose a valid priority.");

  const scheduledAt = parseScheduledAt(req.body?.scheduledAt);
  if (status === "scheduled" && !scheduledAt)
    throw new HttpError(400, "Choose a schedule date and time.");
  if (scheduledAt && scheduledAt.getTime() < Date.now() - 60_000)
    throw new HttpError(400, "The schedule time must be in the future.");

  const announcement = await Announcement.create({
    title,
    body,
    audience,
    status,
    priority,
    scheduledAt,
    createdBy: req.admin?._id,
    createdByName: req.admin?.name || "",
    createdByEmail: req.admin?.email || "",
    delivery: { status: "not_sent" },
  });

  if (status === "published") {
    announcement.status = "draft";
    await announcement.save();
    await publishOne(announcement, req);
  } else {
    await auditFromRequest(req, {
      action: "announcement.created",
      module: "announcements",
      targetType: "announcement",
      targetId: announcement._id,
      targetLabel: announcement.title,
      details: { audience, status, priority },
    });
  }

  return announcementDto(announcement.toObject());
}

export async function updateAnnouncement(req) {
  const announcement = await Announcement.findById(req.params.id);
  if (!announcement) throw new HttpError(404, "Announcement not found");
  if (announcement.status === "archived")
    throw new HttpError(409, "Archived announcements cannot be edited.");

  const { title, body, audience, priority, scheduledAt } = req.body || {};
  if (title !== undefined) {
    const value = cleanText(title, 160);
    if (value.length < 3) throw new HttpError(400, "Give the announcement a clear title.");
    announcement.title = value;
  }
  if (body !== undefined) {
    const value = cleanText(body, 5000);
    if (value.length < 10) throw new HttpError(400, "Write at least 10 characters of content.");
    announcement.body = value;
  }
  if (audience !== undefined) {
    if (!AUDIENCES.includes(audience)) throw new HttpError(400, "Choose a valid audience.");
    announcement.audience = audience;
  }
  if (priority !== undefined) {
    if (!PRIORITIES.includes(priority)) throw new HttpError(400, "Choose a valid priority.");
    announcement.priority = priority;
  }
  if (scheduledAt !== undefined) {
    const value = parseScheduledAt(scheduledAt);
    if (value && value.getTime() < Date.now() - 60_000)
      throw new HttpError(400, "The schedule time must be in the future.");
    announcement.scheduledAt = value;
  }
  if (announcement.status === "scheduled" && !announcement.scheduledAt)
    throw new HttpError(400, "A scheduled announcement needs a schedule time.");

  announcement.updatedBy = req.admin?._id;
  await announcement.save();

  await auditFromRequest(req, {
    action: "announcement.updated",
    module: "announcements",
    targetType: "announcement",
    targetId: announcement._id,
    targetLabel: announcement.title,
    details: { fields: Object.keys(req.body || {}) },
  });

  return announcementDto(announcement.toObject());
}

export async function publishAnnouncement(req) {
  const announcement = await Announcement.findById(req.params.id);
  if (!announcement) throw new HttpError(404, "Announcement not found");
  await publishOne(announcement, req);
  return announcementDto(announcement.toObject());
}

export async function scheduleAnnouncement(req) {
  const announcement = await Announcement.findById(req.params.id);
  if (!announcement) throw new HttpError(404, "Announcement not found");
  if (!["draft", "scheduled"].includes(announcement.status))
    throw new HttpError(409, "Only draft announcements can be scheduled.");
  const scheduledAt = parseScheduledAt(req.body?.scheduledAt);
  if (!scheduledAt || scheduledAt.getTime() < Date.now())
    throw new HttpError(400, "Choose a future schedule time.");
  announcement.status = "scheduled";
  announcement.scheduledAt = scheduledAt;
  announcement.updatedBy = req.admin?._id;
  await announcement.save();

  await auditFromRequest(req, {
    action: "announcement.scheduled",
    module: "announcements",
    targetType: "announcement",
    targetId: announcement._id,
    targetLabel: announcement.title,
    details: { scheduledAt },
  });

  return announcementDto(announcement.toObject());
}

export async function archiveAnnouncement(req) {
  const announcement = await Announcement.findById(req.params.id);
  if (!announcement) throw new HttpError(404, "Announcement not found");
  if (announcement.status === "archived")
    throw new HttpError(409, "Announcement is already archived.");
  announcement.status = "archived";
  announcement.archivedAt = new Date();
  announcement.updatedBy = req.admin?._id;
  await announcement.save();

  await auditFromRequest(req, {
    action: "announcement.archived",
    module: "announcements",
    targetType: "announcement",
    targetId: announcement._id,
    targetLabel: announcement.title,
  });

  return { status: announcement.status };
}

export async function deleteAnnouncement(req) {
  const announcement = await Announcement.findById(req.params.id);
  if (!announcement) throw new HttpError(404, "Announcement not found");
  if (announcement.status === "published" || announcement.status === "scheduled")
    throw new HttpError(409, "Archive published or scheduled announcements instead of deleting them.");
  await Announcement.deleteOne({ _id: announcement._id });

  await auditFromRequest(req, {
    action: "announcement.deleted",
    module: "announcements",
    targetType: "announcement",
    targetId: announcement._id,
    targetLabel: announcement.title,
    details: { previousStatus: announcement.status },
  });

  return { deleted: true };
}
