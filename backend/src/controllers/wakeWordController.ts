import crypto from "node:crypto";
import WakeWord from "../models/WakeWord.js";
import { HttpError, sendError } from "../utils/httpError.js";
import { auditFromRequest } from "../services/adminAuditService.js";

const dto = (w) => ({
  id: String(w._id),
  phrase: w.phrase,
  sensitivity: w.sensitivity,
  active: w.active,
  compatible: w.engine === "openwakeword",
  version: new Date(w.updatedAt).getTime(),
});

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err?.code === 11000) err = new HttpError(409, "That wake word already exists");
    if (err?.name === "CastError") err = new HttpError(404, "Wake word not found");
    sendError(res, err, "Wake word request failed");
  }
};

/** The wake-word service loads the model to prove it is compatible before we store it. */
async function readModel(file) {
  const data = Buffer.from(String(file?.data || "").split(",").pop(), "base64");
  if (!/\.onnx$/i.test(file?.filename || "") || !data.length || data.length > 2 * 1024 * 1024)
    throw new HttpError(400, "Upload an openWakeWord .onnx model (up to 2 MB)");
  const url = process.env.WAKEWORD_SERVICE_URL;
  const res = url
    ? await fetch(`${url.replace(/\/$/, "")}/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-wake-secret": process.env.WAKEWORD_SECRET || "" },
        body: JSON.stringify({ data: data.toString("base64") }),
        signal: AbortSignal.timeout(20000),
      }).catch(() => null)
    : null;
  if (res?.status === 422) throw new HttpError(400, "This is not a compatible openWakeWord model");
  if (!res?.ok) throw new HttpError(503, "Wake-word service is unavailable, so the model could not be checked");
  return data;
}

async function fields(body: any = {}) {
  const out: any = {};
  if (body.phrase !== undefined) {
    out.phrase = String(body.phrase).trim().replace(/\s+/g, " ");
    if (out.phrase.length < 2 || out.phrase.length > 40)
      throw new HttpError(400, "Wake word must be 2 to 40 characters");
  }
  if (body.sensitivity !== undefined) {
    out.sensitivity = Number(body.sensitivity);
    if (!(out.sensitivity >= 0 && out.sensitivity <= 1))
      throw new HttpError(400, "Sensitivity must be between 0 and 1");
  }
  if (typeof body.active === "boolean") out.active = body.active;
  if (body.file) {
    out.model = await readModel(body.file);
    out.engine = "openwakeword";
  }
  return out;
}

const audit = (req, verb, doc) =>
  auditFromRequest(req, {
    action: `wake_word.${verb}`,
    module: "settings",
    targetType: "wake_word",
    targetId: doc._id,
    targetLabel: doc.phrase,
  });

export const list = handle(async (req, res) => {
  res.json({ success: true, data: (await WakeWord.find().sort("phrase")).map(dto) });
});

export const create = handle(async (req, res) => {
  const input: any = await fields(req.body);
  if (!input.phrase || !input.model) throw new HttpError(400, "Wake word and .onnx model are required");
  const doc = await WakeWord.create(input);
  await audit(req, "created", doc);
  res.status(201).json({ success: true, data: dto(doc) });
});

export const update = handle(async (req, res) => {
  const doc = await WakeWord.findByIdAndUpdate(req.params.id, await fields(req.body), { new: true });
  if (!doc) throw new HttpError(404, "Wake word not found");
  await audit(req, "updated", doc);
  res.json({ success: true, data: dto(doc) });
});

export const remove = handle(async (req, res) => {
  const doc = await WakeWord.findByIdAndDelete(req.params.id);
  if (!doc) throw new HttpError(404, "Wake word not found");
  await audit(req, "deleted", doc);
  res.json({ success: true, data: null });
});

export const publicList = handle(async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ words: (await WakeWord.find({ active: true, engine: "openwakeword" }).sort("phrase")).map(dto) });
});

export const publicModel = handle(async (req, res) => {
  const secret = process.env.WAKEWORD_SECRET;
  if (!secret || req.get("x-wake-secret") !== secret) throw new HttpError(401, "Not authorised");
  const doc = await WakeWord.findOne({ _id: req.params.id, active: true, engine: "openwakeword" }).select("+model");
  if (!doc) throw new HttpError(404, "Wake word not found");
  res.set("Cache-Control", "no-store").type("application/octet-stream").send(doc.model);
});

/** Short-lived pass for the audio socket, issued only to signed-in users. */
export const ticket = handle(async (req, res) => {
  const secret = process.env.WAKEWORD_SECRET;
  if (!secret) throw new HttpError(503, "Voice wake-up is not configured");
  const expires = String(Math.floor(Date.now() / 1000) + 60);
  const signature = crypto.createHmac("sha256", secret).update(expires).digest("hex");
  res.set("Cache-Control", "no-store").json({ success: true, ticket: `${expires}.${signature}` });
});