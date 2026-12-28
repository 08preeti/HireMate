import {
  getProfile,
  updateProfile,
  listMyApplications,
  listJobHistory,
  findNearbyJobs,
  acceptJob,
  updateLocation,
} from "../services/workerService.js";
import {
  deleteVerificationDoc,
  getUserVerification,
  streamVerificationDoc,
  submitVerification,
  uploadVerificationDoc,
} from "../services/verificationService.js";
import { HttpError, sendError } from "../utils/httpError.js";
import { validateWorkerProfile } from "../validators/workerValidators.js";

function assertSelf(req, id, message) {
  if (req.auth.id !== id) throw new HttpError(403, message);
}

export async function profile(req, res) {
  try {
    assertSelf(req, req.params.id, "Not authorized to view this profile");
    res.json(await getProfile(req.params.id));
  } catch (err) {
    sendError(res, err, "Server error");
  }
}

export async function update(req, res) {
  try {
    assertSelf(req, req.params.id, "Not authorized to update this profile");
    validateWorkerProfile(req.body);
    res.json(await updateProfile(req.params.id, req.body));
  } catch (err) {
    sendError(res, err, "Update failed");
  }
}

export async function myJobs(req, res) {
  try {
    if (req.auth.phone !== req.params.phone) {
      throw new HttpError(403, "Not authorized to view these applications");
    }
    res.json(await listMyApplications(req.auth.id, req.params.phone));
  } catch (err) {
    sendError(res, err, "Failed to fetch jobs");
  }
}

export async function jobAlerts(req, res) {
  try {
    res.json(await findNearbyJobs(req.query.lat, req.query.lng));
  } catch (err) {
    sendError(res, err, "Failed to fetch alerts");
  }
}

export async function accept(req, res) {
  try {
    assertSelf(req, req.body.workerId, "Not authorized");
    const application = await acceptJob(req.auth.id, req.body.jobId);
    res.json({ message: "Job Accepted", applicationId: application._id });
  } catch (err) {
    sendError(res, err, "Server error");
  }
}

export async function jobHistory(req, res) {
  try {
    assertSelf(req, req.params.workerId, "Not authorized");
    res.json(await listJobHistory(req.params.workerId));
  } catch (err) {
    sendError(res, err, "Error");
  }
}

export async function location(req, res) {
  try {
    assertSelf(req, req.body.workerId, "Not authorized");
    await updateLocation(req.auth.id, req.body.lat, req.body.lng);
    res.json({ message: "Location updated" });
  } catch (err) {
    sendError(res, err, "Failed");
  }
}

export async function verificationStatus(req, res) {
  try {
    res.json(await getUserVerification("worker", req.auth.id));
  } catch (err) {
    sendError(res, err, "Failed to load verification status");
  }
}

export async function verificationUpload(req, res) {
  try {
    res.status(201).json(await uploadVerificationDoc("worker", req.auth.id, req.body || {}));
  } catch (err) {
    sendError(res, err, "Failed to upload document");
  }
}

export async function verificationDelete(req, res) {
  try {
    res.json(await deleteVerificationDoc("worker", req.auth.id, req.params.docId));
  } catch (err) {
    sendError(res, err, "Failed to remove document");
  }
}

export async function verificationDocument(req, res) {
  try {
    const doc = await streamVerificationDoc("worker", req.auth.id, req.params.docId);
    res.set({
      "Content-Type": doc.contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="${doc.filename}"`,
    });
    res.send(doc.data);
  } catch (err) {
    sendError(res, err, "Document not found");
  }
}

export async function verificationSubmit(req, res) {
  try {
    res.json(await submitVerification("worker", req.auth.id));
  } catch (err) {
    sendError(res, err, "Failed to submit verification");
  }
}
