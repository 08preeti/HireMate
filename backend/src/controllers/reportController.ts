import {
  addMyReportDetails,
  createReport,
  getMyReport,
  getMyReportEvidence,
  listMyReports,
  listReportsAboutMe,
  markReportedJobFixed,
  replyToReportAboutMe,
  requestReportReReview,
  withdrawMyReport,
} from "../services/reportService.js";
import { sendError } from "../utils/httpError.js";

export async function create(req, res) {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const result = await createReport({
      reporter: { id: req.auth.id, role: req.auth.role },
      targetType: body.targetType,
      targetId: body.targetId,
      reason: body.reason,
      category: body.category,
      attachments: body.attachments,
    });
    res.status(201).json(result);
  } catch (err) {
    sendError(res, err, "Could not submit report");
  }
}

export async function mine(req, res) {
  try {
    res.set("Cache-Control", "no-store");
    res.json(
      await listMyReports(
        { id: req.auth.id, role: req.auth.role },
        { page: req.query.page, limit: req.query.limit },
      ),
    );
  } catch (err) {
    sendError(res, err, "Could not load your reports");
  }
}

export async function mineDetail(req, res) {
  try {
    res.set("Cache-Control", "no-store");
    res.json({
      report: await getMyReport({ id: req.auth.id, role: req.auth.role }, req.params.id),
    });
  } catch (err) {
    sendError(res, err, "Could not load the report");
  }
}

export async function aboutMe(req, res) {
  try {
    res.set("Cache-Control", "no-store");
    res.json(
      await listReportsAboutMe(
        { id: req.auth.id, role: req.auth.role },
        { page: req.query.page, limit: req.query.limit },
      ),
    );
  } catch (err) {
    sendError(res, err, "Could not load reports about you");
  }
}

export async function addDetails(req, res) {
  try {
    res.json(
      await addMyReportDetails(
        { id: req.auth.id, role: req.auth.role },
        req.params.id,
        req.body,
      ),
    );
  } catch (err) {
    sendError(res, err, "Could not add details");
  }
}

export async function withdraw(req, res) {
  try {
    res.json(
      await withdrawMyReport(
        { id: req.auth.id, role: req.auth.role },
        req.params.id,
        req.body,
      ),
    );
  } catch (err) {
    sendError(res, err, "Could not withdraw report");
  }
}

export async function reReview(req, res) {
  try {
    res.json(
      await requestReportReReview(
        { id: req.auth.id, role: req.auth.role },
        req.params.id,
        req.body,
      ),
    );
  } catch (err) {
    sendError(res, err, "Could not request re-review");
  }
}

export async function replyAboutMe(req, res) {
  try {
    res.json(
      await replyToReportAboutMe(
        { id: req.auth.id, role: req.auth.role },
        req.params.id,
        req.body,
      ),
    );
  } catch (err) {
    sendError(res, err, "Could not save your reply");
  }
}

export async function mineEvidence(req, res) {
  try {
    const file = await getMyReportEvidence(
      { id: req.auth.id, role: req.auth.role },
      req.params.id,
      req.params.evidenceId,
    );
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Disposition", `inline; filename="${file.name}"`);
    res.type(file.contentType).send(file.data);
  } catch (err) {
    sendError(res, err, "Could not load evidence");
  }
}

export async function markFixed(req, res) {
  try {
    res.json(
      await markReportedJobFixed(
        { id: req.auth.id, role: req.auth.role },
        req.params.id,
        req.body,
      ),
    );
  } catch (err) {
    sendError(res, err, "Could not mark job as fixed");
  }
}
