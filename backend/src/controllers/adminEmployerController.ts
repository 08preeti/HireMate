import { sendError } from "../utils/httpError.js";
import {
  getEmployerDetail,
  listEmployers,
} from "../services/adminEmployerService.js";

export async function list(req, res) {
  try {
    res.json(await listEmployers(req.query));
  } catch (err) {
    sendError(res, err, "Could not load employers");
  }
}

export async function detail(req, res) {
  try {
    res.json(await getEmployerDetail(req.params.id));
  } catch (err) {
    sendError(res, err, "Could not load the employer");
  }
}
