import { sendError } from "../utils/httpError.js";
import {
  getWorkerDetail,
  listWorkers,
} from "../services/adminWorkerService.js";

export async function list(req, res) {
  try {
    res.json(await listWorkers(req.query));
  } catch (err) {
    sendError(res, err, "Could not load workers");
  }
}

export async function detail(req, res) {
  try {
    res.json(await getWorkerDetail(req.params.id));
  } catch (err) {
    sendError(res, err, "Could not load the worker");
  }
}
