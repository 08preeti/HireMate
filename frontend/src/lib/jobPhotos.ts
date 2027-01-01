import { API_URL } from "@/config/env";

export const MAX_JOB_PHOTOS = 4;
export const MAX_CATEGORY_IMAGE_BYTES = 5 * 1024 * 1024;
const TARGET_BYTES = 450 * 1024; // the server accepts up to 600 KB per photo
const ALLOWED_CATEGORY_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);
const ALLOWED_CATEGORY_EXT = /\.(jpe?g|png|webp)$/i;

/** Resolves a backend-relative media URL (or data/http URL) against API_URL. */
export const resolveMediaUrl = (url?: string | null): string | null => {
  if (!url) return null;
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return `${API_URL}${url.startsWith("/") ? url : `/${url}`}`;
};

/** URL of one job photo. `version` (the job's revision) makes the browser fetch it again after an edit. */
export const jobPhotoUrl = (
  jobId: string,
  index: number,
  version?: number,
): string =>
  `${API_URL}/api/jobs/${jobId}/photos/${index}${version !== undefined ? `?v=${version}` : ""}`;

export const jobPhotoUrls = (job: {
  _id: string;
  photoCount?: number;
  revision?: number;
}): string[] =>
  Array.from(
    { length: Math.min(job.photoCount ?? 0, MAX_JOB_PHOTOS) },
    (_, i) => jobPhotoUrl(job._id, i, job.revision),
  );

function load(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("decode"));
    };
    img.src = url;
  });
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Could not read image file."));
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

/**
 * Validates and reads a category image (JPG, PNG, WebP up to 5 MB) as a data URL
 * while preserving PNG/WebP formats and crisp quality for category cards.
 */
export async function readCategoryImageFile(file: File): Promise<string> {
  const mime = (file.type || "").toLowerCase();
  const mimeOk = mime
    ? ALLOWED_CATEGORY_MIME.has(mime)
    : ALLOWED_CATEGORY_EXT.test(file.name);
  if (!mimeOk) {
    throw new Error("Please select a JPG, PNG, or WebP image.");
  }
  if (file.size <= 0) {
    throw new Error("The selected image file is empty.");
  }
  if (file.size > MAX_CATEGORY_IMAGE_BYTES) {
    throw new Error("Category image must be 5 MB or smaller.");
  }
  try {
    await load(file);
  } catch {
    throw new Error(
      "This image could not be read. Please use a valid JPG, PNG, or WebP file.",
    );
  }
  return readAsDataUrl(file);
}

/**
 * Shrinks a photo from the phone camera (often 4–8 MB) to a ~1280px JPEG of a few hundred KB, in the
 * browser, so posting works on slow mobile data. Returns a data URL. Throws a message fit to show the user.
 */
export async function compressImage(
  file: File,
  maxSide = 1280,
): Promise<string> {
  if (!file.type.startsWith("image/"))
    throw new Error("Please choose an image file.");
  let img: HTMLImageElement;
  try {
    img = await load(file); // the browser applies the camera's rotation itself
  } catch {
    throw new Error(
      "This photo could not be read. Please use a JPG or PNG image.",
    );
  }
  const scale = Math.min(
    1,
    maxSide / Math.max(img.naturalWidth, img.naturalHeight),
  );
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot process photos.");
  ctx.fillStyle = "#fff"; // PNGs with transparency would turn black as JPEG
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  let quality = 0.82;
  const type = canvas.toDataURL("image/webp").startsWith("data:image/webp")
    ? "image/webp"
    : "image/jpeg";
  let out = canvas.toDataURL(type, quality);
  while (out.length * 0.75 > TARGET_BYTES && quality > 0.4) {
    quality -= 0.1;
    out = canvas.toDataURL(type, quality);
  }
  return out;
}
