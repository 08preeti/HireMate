import Worker from "../models/Worker.js";
import Application from "../models/Application.js";
import Job from "../models/Job.js";
import { HttpError } from "../utils/httpError.js";
import { notifyApplicationCreated } from "./notificationService.js";
import { shapeForWorker } from "./applicationService.js";
import { getEmployerSummaries } from "./workLifecycleService.js";
import { assertJobOpen, healJobStatus } from "./vacancyService.js";
import { distanceKm } from "../utils/geo.js";
import {
  ADMIN_ONLY_JOB_FIELDS,
  publicJobFilter,
} from "../utils/jobModeration.js";
import {
  ACCOUNT_NOT_VERIFIED_CODE,
  isValidPincode,
  validateGovernmentId,
  verificationActionBlock,
} from "../utils/profileVerification.js";

export function assertWorkerVerified(worker) {
  const block = verificationActionBlock(worker, "worker");
  if (block) {
    throw new HttpError(403, block.message, {
      code: ACCOUNT_NOT_VERIFIED_CODE,
      verificationStatus: block.status,
    });
  }
}

const NEARBY_RADIUS_KM = 20;

export async function getProfile(workerId) {
  const worker: any = await Worker.findById(workerId);
  if (!worker) throw new HttpError(404, "Worker not found");

  const [reviews] = await Application.aggregate([
    { $match: { worker: worker._id, isCompleted: true, rating: { $gt: 0 } } },
    { $group: { _id: null, avg: { $avg: "$rating" }, total: { $sum: 1 } } },
  ]);
  const avgRating: number = reviews?.avg ?? 0;

  const { otp, otpExpires, otpAttempts, ...safe } = worker._doc;
  return {
    ...safe,
    rating: avgRating.toFixed(1),
    totalReviews: reviews?.total ?? 0,
  };
}

export async function updateProfile(workerId, body) {
  const {
    location,
    address,
    city,
    state,
    pincode,
    name,
    skills,
    gender,
    about,
    experienceYears,
    experienceDetails,
    serviceAreas,
    availability,
    governmentIdType,
    governmentIdNumber,
  } = body;
  const set: any = {
    ...(location !== undefined && {
      location: String(location).trim().slice(0, 120),
    }),
    ...(name && { name: String(name).trim().slice(0, 80) }),
    ...(skills !== undefined && {
      skills: String(skills).trim().slice(0, 200),
    }),
    ...((gender === "male" || gender === "female") && { gender }),
  };
  if (address !== undefined) {
    const cleanAddr = String(address).trim().slice(0, 200);
    if (cleanAddr && cleanAddr.length < 5) {
      throw new HttpError(
        400,
        "Residential address must be at least 5 characters.",
      );
    }
    set.address = cleanAddr;
  }
  if (city !== undefined) set.city = String(city).trim().slice(0, 80);
  if (state !== undefined) set.state = String(state).trim().slice(0, 80);
  if (pincode !== undefined) {
    const cleanPin = String(pincode).trim();
    if (cleanPin && !isValidPincode(cleanPin)) {
      throw new HttpError(400, "PIN code must be exactly 6 digits.");
    }
    set.pincode = cleanPin;
  }
  if (governmentIdType !== undefined || governmentIdNumber !== undefined) {
    const existing = await Worker.findById(workerId)
      .select("governmentIdType +governmentIdNumber")
      .lean();
    const idType =
      governmentIdType !== undefined
        ? governmentIdType
        : existing?.governmentIdType;
    const idNum =
      governmentIdNumber !== undefined
        ? governmentIdNumber
        : existing?.governmentIdNumber;
    if (idType || idNum) {
      const gov = validateGovernmentId(idType, idNum);
      set.governmentIdType = gov.governmentIdType;
      set.governmentIdNumber = gov.governmentIdNumber;
      set.governmentIdMasked = gov.governmentIdMasked;
    }
  }
  if (about !== undefined) set.about = String(about).trim().slice(0, 800);
  if (experienceDetails !== undefined)
    set.experienceDetails = String(experienceDetails).trim().slice(0, 600);
  const unset: any = {};
  if (experienceYears !== undefined) {
    if (experienceYears === null || experienceYears === "")
      unset.experienceYears = "";
    else {
      const yrs = Number(experienceYears);
      if (!Number.isFinite(yrs) || yrs < 0 || yrs > 60) {
        throw new HttpError(400, "Experience years must be between 0 and 60.");
      }
      set.experienceYears = yrs;
    }
  }
  if (serviceAreas !== undefined)
    set.serviceAreas = serviceAreas
      .map((a) => String(a).trim())
      .filter(Boolean);
  if (availability !== undefined) {
    const { isAvailable, days, from, to } = availability;
    if (isAvailable !== undefined)
      set["availability.isAvailable"] = isAvailable;
    if (days !== undefined) set["availability.days"] = days;
    if (from !== undefined) set["availability.from"] = from;
    if (to !== undefined) set["availability.to"] = to;
  }
  const updated = await Worker.findByIdAndUpdate(
    workerId,
    { $set: set, ...(Object.keys(unset).length && { $unset: unset }) },
    { new: true },
  ).select("-otp -otpExpires -otpAttempts -governmentIdNumber");
  if (!updated) throw new HttpError(404, "Worker not found");
  return updated;
}

export async function listMyApplications(workerId, phone) {
  const applications = await Application.find({
    $or: [{ worker: workerId }, { applicantContact: phone }],
  })
    .sort({ _id: 1 })
    .populate("job");
  const summaries = await getEmployerSummaries(
    applications.map((a) => a.employer),
  );
  return applications.map((a) => ({
    ...shapeForWorker(a),
    employerProfile: summaries.get(String(a.employer)) || {
      completedJobs: 0,
      totalReviews: 0,
      rating: 0,
    },
  }));
}

export async function listJobHistory(workerId) {
  const applications = await Application.find({ worker: workerId })
    .sort({ _id: 1 })
    .populate("job");
  return applications.map(shapeForWorker);
}

export async function findNearbyJobs(lat, lng) {
  if (lat == null || lng == null) {
    throw new HttpError(400, "lat and lng required");
  }

  const wLat = Number(lat);
  const wLng = Number(lng);

  if (!Number.isFinite(wLat) || !Number.isFinite(wLng)) {
    throw new HttpError(400, "Invalid coordinates");
  }

  const jobs = await Job.find({
  status: "active",
  moderationStatus: {
    $in: ["approved", null],
  },
})
  .select(`-contactInfo ${ADMIN_ONLY_JOB_FIELDS}`)
  .sort({ createdAt: -1 });

  return jobs.filter(
    (job) =>
      job.latitude != null &&
      job.longitude != null &&
      Number.isFinite(Number(job.latitude)) &&
      Number.isFinite(Number(job.longitude)) &&
      distanceKm(wLat, wLng, Number(job.latitude), Number(job.longitude)) <=
        NEARBY_RADIUS_KM,
  );
}
export async function acceptJob(workerId, jobId) {
  const worker = await Worker.findById(workerId);
  if (!worker) throw new HttpError(401, "Account not found");
  assertWorkerVerified(worker);

  await healJobStatus(jobId);
  const job = await Job.findById(jobId);
  if (!job) throw new HttpError(404, "Job not found");
  assertJobOpen(job);

  const existing = await Application.findOne({ job: jobId, worker: workerId });
  if (existing) throw new HttpError(400, "Already accepted");

  let application;
  try {
    application = await Application.create({
      job: jobId,
      employer: job.employer,
      worker: workerId,
      applicantName: worker.name || "",
      applicantContact: worker.phone || "",
      message: "",
      isCompleted: false,
    });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(400, "Already accepted");
    throw err;
  }
  await notifyApplicationCreated(application, job);
  return application;
}

export async function updateLocation(workerId, lat, lng) {
  const la = Number(lat);
  const ln = Number(lng);
  if (
    lat == null ||
    lng == null ||
    !Number.isFinite(la) ||
    !Number.isFinite(ln) ||
    Math.abs(la) > 90 ||
    Math.abs(ln) > 180
  ) {
    throw new HttpError(400, "Valid lat and lng required");
  }
  lat = la;
  lng = ln;
  await Worker.findByIdAndUpdate(workerId, { currentLocation: { lat, lng } });
}
