import { sendError } from "../utils/httpError.js";
import {
  getJobDetail,
  getJobFilterOptions,
  listJobs,
} from "../services/adminJobService.js";

export async function list(req, res) {
  try {
    res.json(await listJobs(req.query));
  } catch (err) {
    sendError(res, err, "Could not load jobs");
  }
}

export async function filters(_req, res) {
  try {
    res.json(await getJobFilterOptions());
  } catch (err) {
    sendError(res, err, "Could not load job filters");
  }
}

export async function detail(req, res) {
  try {
    res.json(await getJobDetail(req.params.id));
  } catch (err) {
    sendError(res, err, "Could not load the job");
  }
}
