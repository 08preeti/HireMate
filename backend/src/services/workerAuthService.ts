import { randomInt, timingSafeEqual } from "node:crypto";
import Worker from "../models/Worker.js";
import { env } from "../config/env.js";
import { HttpError } from "../utils/httpError.js";
import { signWorkerToken } from "../utils/token.js";
import { isAccountBlocked, accountSuspendedError } from "../utils/accountStatus.js";
import { ROLES } from "../constants/roles.js";
import { sendOtpSms } from "./smsService.js";
import { ensureWorkerFreeCredits } from "./workerCreditService.js";

const OTP_TTL_MS = 15 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const sameOtp = (stored, given) => {
  const a = Buffer.from(String(stored));
  const b = Buffer.from(String(given));
  return a.length === b.length && timingSafeEqual(a, b);
};

async function assertValidOtp(worker, otp) {
  if (!worker || !worker.otp)
    throw new HttpError(400, "OTP not found. Please request a new one.");
  if (new Date() > new Date(worker.otpExpires))
    throw new HttpError(400, "OTP expired. Please request a new one.");
  if ((worker.otpAttempts ?? 0) >= MAX_OTP_ATTEMPTS)
    throw new HttpError(
      429,
      "Too many wrong attempts. Please request a new OTP.",
    );
  if (sameOtp(worker.otp, otp)) return;

  const updated = await Worker.findOneAndUpdate(
    { _id: worker._id, otp: worker.otp },
    { $inc: { otpAttempts: 1 } },
    { new: true },
  );
  if (updated && updated.otpAttempts >= MAX_OTP_ATTEMPTS)
    await Worker.updateOne(
      { _id: worker._id },
      { otp: null, otpExpires: null },
    );
  throw new HttpError(400, "Wrong OTP. Please try again.");
}

export async function sendWorkerOtp(phone) {
  const otp = String(randomInt(100000, 1000000));
  const expires = new Date(Date.now() + OTP_TTL_MS);

  const save = () =>
    Worker.findOneAndUpdate(
      { phone },
      { otp, otpExpires: expires, otpAttempts: 0 },
      { upsert: true, new: true },
    );
  try {
    await save();
  } catch (err) {
    if (err.code !== 11000) throw err;
    await save();
  }

  const smsSent = await sendOtpSms(phone, otp);

  const includeOtp = !env.isProduction && !smsSent;
  return {
    success: true,
    message: smsSent ? "OTP sent to your phone" : "OTP sent",
    ...(includeOtp ? { otp } : {}),
  };
}

// Runs after the OTP is proven, so only the phone's owner sees the suspension
// reason (send-otp answers the same for every number). The used OTP is cleared.
async function assertWorkerNotSuspended(worker) {
  if (!isAccountBlocked(worker)) return;
  await Worker.updateOne(
    { _id: worker._id },
    { otp: null, otpExpires: null, otpAttempts: 0 },
  );
  throw accountSuspendedError(worker, ROLES.WORKER);
}

const publicWorker = (doc) => {
  const {
    otp: _otp,
    otpExpires: _otpExpires,
    otpAttempts: _otpAttempts,
    ...safe
  } = typeof doc.toObject === "function" ? doc.toObject() : doc;
  return safe;
};

const cleanGender = (g) => (g === "male" || g === "female" ? g : "");

export async function verifyWorkerOtp({
  phone,
  otp,
  name,
  skills,
  location,
  gender,
}) {
  const worker = await Worker.findOne({ phone });
  await assertValidOtp(worker, otp);
  await assertWorkerNotSuspended(worker);

  if (!worker.name && !name)
    throw new HttpError(400, "Name required for new registration");

  await Worker.findByIdAndUpdate(worker._id, {
    otp: null,
    otpExpires: null,
    otpAttempts: 0,
  });

  if (!worker.name) {
    const now = new Date();
    const updated = await Worker.findByIdAndUpdate(
      worker._id,
      {
        name,
        skills: skills || "",
        location: location || "",
        gender: cleanGender(gender),
        verified: false,
        verificationStatus: "pending",
        $push: {
          verificationHistory: {
            event: "registered",
            status: "pending",
            note: "New worker account registered — pending profile verification",
            actorType: "worker",
            actorId: worker._id,
            at: now,
          },
        },
      },
      { new: true },
    );
    await ensureWorkerFreeCredits(updated._id).catch(() => {});
    return {
      success: true,
      worker: publicWorker(updated),
      token: signWorkerToken(updated),
    };
  }

  await ensureWorkerFreeCredits(worker._id).catch(() => {});
  return {
    success: true,
    worker: publicWorker(worker),
    token: signWorkerToken(worker),
  };
}

export async function registerWorker({
  name,
  skills,
  location,
  gender,
  contact,
  otp,
}) {
  if (!name || !contact)
    throw new HttpError(400, "Name and contact are required");
  if (!otp)
    throw new HttpError(400, "OTP required. Verify your phone number first.");

  const worker = await Worker.findOne({ phone: contact });
  await assertValidOtp(worker, otp);
  await assertWorkerNotSuspended(worker);

  const isNew = !worker.name && !worker.verificationStatus;
  const now = new Date();
  const updated = await Worker.findByIdAndUpdate(
    worker._id,
    {
      name,
      skills,
      location,
      gender: cleanGender(gender),
      otp: null,
      otpExpires: null,
      otpAttempts: 0,
      ...(isNew && {
        verified: false,
        verificationStatus: "pending",
        $push: {
          verificationHistory: {
            event: "registered",
            status: "pending",
            note: "New worker account registered — pending profile verification",
            actorType: "worker",
            actorId: worker._id,
            at: now,
          },
        },
      }),
    },
    { new: true },
  );
  await ensureWorkerFreeCredits(updated._id).catch(() => {});
  return { ...publicWorker(updated), token: signWorkerToken(updated) };
}
