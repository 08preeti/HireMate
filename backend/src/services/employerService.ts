import Application from "../models/Application.js";
import Employer from "../models/Employer.js";
import Worker from "../models/Worker.js";
import { HttpError } from "../utils/httpError.js";
import { listEmployerJobs } from "./employerJobService.js";
import { getEmployerAccount } from "./employerApprovalService.js";
import {
  isValidPincode,
  validateGovernmentId,
} from "../utils/profileVerification.js";
import { cleanEmployerProfile } from "../validators/employerProfileValidators.js";

const trimStr = (val, max = 200) =>
  typeof val === "string" ? val.trim().slice(0, max) : "";

export async function getEmployerProfile(employerId) {
  const employer = await (Employer as any)
    .findById(employerId)
    .select(
      "-password -approvedBy -rejectedBy -suspendedBy -verificationReviewedBy",
    )
    .lean();
  if (!employer) throw new HttpError(404, "Employer not found");
  const account = await getEmployerAccount(employerId);
  return {
    ...employer,
    ...account,
  };
}

export async function updateEmployerProfile(employerId, body: any = {}) {
  const set: any = {};
  if (body.companyName !== undefined) {
    const v = trimStr(body.companyName, 120);
    if (v.length < 2)
      throw new HttpError(400, "Company name must be at least 2 characters.");
    set.companyName = v;
  }
  if (body.contactName !== undefined) {
    const v = trimStr(body.contactName, 80);
    if (v.length > 0 && v.length < 2)
      throw new HttpError(
        400,
        "Contact person name must be at least 2 characters.",
      );
    set.contactName = v;
  }
  if (body.phone !== undefined) {
    const compact = trimStr(body.phone, 24).replace(/[\s-]/g, "");
    if (compact && !/^\+?\d{10,15}$/.test(compact)) {
      throw new HttpError(400, "Contact phone must be 10 to 15 digits.");
    }
    set.phone = compact;
  }
  if (body.industry !== undefined) set.industry = trimStr(body.industry, 80);
  if (body.address !== undefined) {
    const cleanAddr = trimStr(body.address, 200);
    if (cleanAddr && cleanAddr.length < 5) {
      throw new HttpError(
        400,
        "Business address must be at least 5 characters.",
      );
    }
    set.address = cleanAddr;
  }
  if (body.city !== undefined) set.city = trimStr(body.city, 80);
  if (body.state !== undefined) set.state = trimStr(body.state, 80);
  if (body.pincode !== undefined) {
    const cleanPin = trimStr(body.pincode, 10);
    if (cleanPin && !isValidPincode(cleanPin)) {
      throw new HttpError(400, "PIN code must be exactly 6 digits.");
    }
    set.pincode = cleanPin;
  }
  if (body.companySize !== undefined)
    set.companySize = trimStr(body.companySize, 40);
  if (body.website !== undefined) {
    let v = trimStr(body.website, 200);
    if (!v || /^(n\/?a|none|nil|-)$/i.test(v)) {
      set.website = "";
    } else {
      if (
        !/^https?:\/\//i.test(v) &&
        /^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(v)
      ) {
        v = `https://${v}`;
      }
      if (!/^https?:\/\/\S+\.\S+/i.test(v)) {
        throw new HttpError(
          400,
          "Enter a valid website URL (e.g. https://company.com) or leave it blank.",
        );
      }
      set.website = v;
    }
  }
  if (body.about !== undefined) set.about = trimStr(body.about, 800);
  if (body.photo !== undefined) {
    set.photo = (cleanEmployerProfile({ photo: body.photo }) as any).photo;
  }
  if (
    body.governmentIdType !== undefined ||
    body.governmentIdNumber !== undefined
  ) {
    const existing = await (Employer as any)
      .findById(employerId)
      .select("governmentIdType +governmentIdNumber")
      .lean();
    const idType =
      body.governmentIdType !== undefined
        ? body.governmentIdType
        : existing?.governmentIdType;
    const idNum =
      body.governmentIdNumber !== undefined
        ? body.governmentIdNumber
        : existing?.governmentIdNumber;
    if (idType || idNum) {
      const gov = validateGovernmentId(idType, idNum);
      set.governmentIdType = gov.governmentIdType;
      set.governmentIdNumber = gov.governmentIdNumber;
      set.governmentIdMasked = gov.governmentIdMasked;
    }
  }

  const updated = await (Employer as any)
    .findByIdAndUpdate(employerId, { $set: set }, { new: true })
    .select(
      "-password -approvedBy -rejectedBy -suspendedBy -verificationReviewedBy",
    )
    .lean();
  if (!updated) throw new HttpError(404, "Employer not found");
  const account = await getEmployerAccount(employerId);
  return { ...updated, ...account };
}

export async function getDashboard(employerId) {
  const [{ jobs, summary }, account] = await Promise.all([
    listEmployerJobs(employerId),
    getEmployerAccount(employerId),
  ]);
  return {
    account,
    totalJobs: summary.totalJobs,
    totalApplications: summary.totalApplications,
    jobs,
    stats: summary,
  };
}

export async function listWorkers(query: { page?: unknown; limit?: unknown } = {}) {
  const filter = { name: { $exists: true, $nin: [null, ""] } };
  const hasPagination = query.page !== undefined || query.limit !== undefined;
  const page = Math.max(1, Number.parseInt(String(query.page ?? "1"), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(query.limit ?? "20"), 10) || 20));

  let dbQuery = Worker.find(filter)
    .select("name skills location gender rating totalReviews createdAt")
    .sort({ createdAt: -1, _id: 1 });
  dbQuery = hasPagination
    ? dbQuery.skip((page - 1) * limit).limit(limit)
    : dbQuery.limit(500);

  const [workers, total] = await Promise.all([
    dbQuery.lean(),
    hasPagination ? Worker.countDocuments(filter) : Promise.resolve(0),
  ]);

  const busyIds = new Set(
    (
      await Application.find({
        worker: { $in: workers.map((w) => w._id) },
        status: { $in: ["on_the_way", "arrived"] },
        isCompleted: { $ne: true },
      }).distinct("worker")
    ).map(String),
  );

  const mapped = workers.map((w) => ({ ...w, busy: busyIds.has(String(w._id)) }));
  if (!hasPagination) return { total: workers.length, workers: mapped };
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    total,
    workers: mapped,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNext: page < totalPages,
      hasPrevious: page > 1,
    },
  };
}
