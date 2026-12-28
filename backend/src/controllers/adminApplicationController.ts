import { sendError } from "../utils/httpError.js";
import { getApplicationDetail, listApplications } from "../services/adminApplicationService.js";

export async function list(req, res) {
  try {
    res.json(await listApplications(req.query));
  } catch (err) {
    sendError(res, err, "Could not load applications");
  }
}

export async function detail(req, res) {
  try {
    res.json(await getApplicationDetail(req.params.id));
  } catch (err) {
    sendError(res, err, "Could not load the application");
  }
}
