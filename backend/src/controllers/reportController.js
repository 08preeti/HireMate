import { createReport, getMyReport, listMyReports, listReportsAboutMe } from "../services/reportService.js";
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
