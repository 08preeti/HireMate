import {
  getEmployerProfile,
  updateEmployerProfile,
} from "../services/employerService.js";
import { sendError } from "../utils/httpError.js";

export async function getProfile(req, res) {
  try {
    const profile = await getEmployerProfile(req.auth.id);
    res.json({ ...profile, employer: profile });
  } catch (err) {
    sendError(res, err, "Could not load profile");
  }
}

export async function updateProfile(req, res) {
  try {
    const profile = await updateEmployerProfile(req.auth.id, req.body);
    res.json({ ...profile, employer: profile });
  } catch (err) {
    sendError(res, err, "Could not update profile");
  }
}
