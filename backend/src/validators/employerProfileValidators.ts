import { HttpError } from "../utils/httpError.js";
import { sniff } from "../services/jobPhotos.js";

const PHONE = /^\+?\d{10,15}$/;
export const MAX_PROFILE_PHOTO_BYTES = 150 * 1024;

/** field -> max length. Every field is optional; only the ones sent are changed. */
const TEXT_LIMITS = {
  contactName: 80,
  city: 60,
  state: 60,
};

const PHOTO_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

function cleanPhoto(value) {
  if (typeof value !== "string") throw new HttpError(400, "Invalid photo");
  if (value === "") return ""; // remove the photo
  // Base64 inflates by ~4/3, so this cheap length check runs before any decoding.
  if (value.length > MAX_PROFILE_PHOTO_BYTES * 1.4)
    throw new HttpError(400, "Photo is too large. Please choose a smaller image");
  const m = PHOTO_URL.exec(value);
  if (!m) throw new HttpError(400, "Photo must be a JPG, PNG or WebP image");
  const data = Buffer.from(m[2], "base64");
  if (data.length > MAX_PROFILE_PHOTO_BYTES)
    throw new HttpError(400, "Photo is too large. Please choose a smaller image");
  if (!sniff(data)) throw new HttpError(400, "That file is not a valid image");
  return value;
}

/**
 * Validates the editable employer profile fields and returns only the cleaned fields that were sent.
 * Email and password are deliberately not editable here.
 */
export function cleanEmployerProfile(body: any = {}) {
  const out: any = {};
  const str = (key) => {
    if (typeof body[key] !== "string") throw new HttpError(400, `Invalid ${key}`);
    return body[key].trim();
  };

  if (body.companyName !== undefined) {
    const name = str("companyName");
    if (name.length < 2 || name.length > 100)
      throw new HttpError(400, "Company name must be between 2 and 100 characters");
    out.companyName = name;
  }

  for (const [key, max] of Object.entries(TEXT_LIMITS)) {
    if (body[key] === undefined) continue;
    const value = str(key);
    if (value.length > max)
      throw new HttpError(400, `${key} must be ${max} characters or fewer`);
    out[key] = value;
  }

  if (body.phone !== undefined) {
    const phone = str("phone").replace(/[\s-]/g, "");
    if (phone && !PHONE.test(phone))
      throw new HttpError(400, "Enter a valid phone number");
    out.phone = phone;
  }

  if (body.photo !== undefined) out.photo = cleanPhoto(body.photo);

  return out;
}