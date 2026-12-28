import { sendError } from "../utils/httpError.js";
import { getMyAppealState, submitAppeal } from "../services/appealService.js";

export async function mine(req, res) {
  try {
    res.json(await getMyAppealState(req.auth, req.user));
  } catch (err) {
    sendError(res, err, "Could not load your appeal");
  }
}

export async function submit(req, res) {
  try {
    const appeal = await submitAppeal(req.auth, req.user, req.body);
    res.status(201).json({
      message: "Appeal submitted. We will review it and notify you.",
      appeal,
    });
  } catch (err) {
    sendError(res, err, "Could not submit your appeal");
  }
}
