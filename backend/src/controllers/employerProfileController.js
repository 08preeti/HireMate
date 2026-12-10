import {
  getEmployerProfile,
  updateEmployerProfile,
} from "../services/employerProfileService.js";
import { sendError } from "../utils/httpError.js";

export async function getProfile(req, res) {
  try {
    res.json({ employer: await getEmployerProfile(req.auth.id) });
  } catch (err) {
    sendError(res, err, "Could not load profile");
  }
}

export async function updateProfile(req, res) {
  try {
    res.json({ employer: await updateEmployerProfile(req.auth.id, req.body) });
  } catch (err) {
    sendError(res, err, "Could not update profile");
  }
}