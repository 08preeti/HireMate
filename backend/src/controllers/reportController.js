import { createReport } from "../services/reportService.js";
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
