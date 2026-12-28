import crypto from "node:crypto";
import path from "node:path";
import { HttpError } from "../utils/httpError.js";

export const MAX_REPORT_EVIDENCE = 3;
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;

const DATA_URL = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i;

const EXT_FOR_MIME = Object.freeze({
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
});

/**
 * Validates real image format from file magic bytes (never trusting extension or claimed MIME).
 */
export function sniffImageType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (
    buf.subarray(0, 4).toString("latin1") === "RIFF" &&
    buf.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/**
 * Strips EXIF, XMP, ICC, comments and text metadata from JPEG buffers by filtering APPn (except
 * APP0/JFIF) and COM segments before SOS (0xFFDA).
 */
export function stripJpegMetadata(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const out = [buf.subarray(0, 2)]; // SOI
  let pos = 2;
  while (pos < buf.length) {
    // Skip any 0xFF padding bytes
    while (pos < buf.length && buf[pos] === 0xff && buf[pos + 1] === 0xff) pos += 1;
    if (pos + 1 >= buf.length || buf[pos] !== 0xff) {
      out.push(buf.subarray(pos));
      break;
    }
    const marker = buf[pos + 1];
    // EOI or standalone markers (TEM, RST0-RST7)
    if (marker === 0xd9) {
      out.push(buf.subarray(pos, pos + 2));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(buf.subarray(pos, pos + 2));
      pos += 2;
      continue;
    }
    // Start of Scan: remainder is compressed image scan + EOI
    if (marker === 0xda) {
      out.push(buf.subarray(pos));
      break;
    }
    if (pos + 4 > buf.length) {
      out.push(buf.subarray(pos));
      break;
    }
    const segLen = buf.readUInt16BE(pos + 2);
    if (segLen < 2 || pos + 2 + segLen > buf.length) {
      out.push(buf.subarray(pos));
      break;
    }
    const end = pos + 2 + segLen;
    // Strip APP1..APP15 (EXIF/XMP/IPTC/ICC/Adobe) and COM (0xFE). Keep APP0 (JFIF) & image tables.
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!drop) out.push(buf.subarray(pos, end));
    pos = end;
  }
  return Buffer.concat(out);
}

const PNG_KEEP_CHUNKS = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "sRGB", "cHRM"]);

/**
 * Strips PNG metadata chunks (`eXIf`, `tEXt`, `zTXt`, `iTXt`, `tIME`, etc.) while keeping pixel data.
 */
export function stripPngMetadata(buf) {
  if (buf.length < 24) return buf;
  const out = [buf.subarray(0, 8)];
  let pos = 8;
  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString("latin1");
    const end = pos + 12 + len;
    if (end > buf.length) {
      out.push(buf.subarray(pos));
      break;
    }
    if (PNG_KEEP_CHUNKS.has(type)) out.push(buf.subarray(pos, end));
    pos = end;
    if (type === "IEND") break;
  }
  return Buffer.concat(out);
}

/**
 * Strips `EXIF` and `XMP ` chunks from WebP RIFF containers and updates RIFF size + VP8X flags.
 */
export function stripWebpMetadata(buf) {
  if (buf.length < 12) return buf;
  const chunks = [];
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const fourcc = buf.subarray(pos, pos + 4).toString("latin1");
    const chunkSize = buf.readUInt32LE(pos + 4);
    const padded = chunkSize + (chunkSize % 2);
    const end = pos + 8 + padded;
    if (end > buf.length) {
      chunks.push(buf.subarray(pos));
      break;
    }
    if (fourcc !== "EXIF" && fourcc !== "XMP ") {
      const chunk = Buffer.from(buf.subarray(pos, end));
      // Clear EXIF (bit 3 = 0x08) and XMP (bit 2 = 0x04) flags in VP8X extended header.
      if (fourcc === "VP8X" && chunkSize >= 4) {
        chunk[8] = chunk[8] & ~0x0c;
      }
      chunks.push(chunk);
    }
    pos = end;
  }
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "latin1");
  header.writeUInt32LE(4 + body.length, 4);
  header.write("WEBP", 8, "latin1");
  return Buffer.concat([header, body]);
}

export function stripImageMetadata(buf, contentType) {
  if (contentType === "image/jpeg") return stripJpegMetadata(buf);
  if (contentType === "image/png") return stripPngMetadata(buf);
  if (contentType === "image/webp") return stripWebpMetadata(buf);
  return buf;
}

export function safeEvidenceFilename(originalName, contentType) {
  const ext = EXT_FOR_MIME[contentType] || "jpg";
  const base = typeof originalName === "string" ? path.basename(originalName, path.extname(originalName)) : "";
  const cleanBase = base
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = crypto.randomBytes(4).toString("hex");
  return `${cleanBase || "evidence"}-${suffix}.${ext}`;
}

export function parseEvidenceInput(items, { existingCount = 0 } = {}) {
  if (items === undefined || items === null) return [];
  if (!Array.isArray(items))
    throw new HttpError(400, "Evidence attachments must be a list of photos.");
  if (!items.length) return [];
  if (existingCount + items.length > MAX_REPORT_EVIDENCE)
    throw new HttpError(400, `You can attach up to ${MAX_REPORT_EVIDENCE} photos per report.`);

  return items.map((item) => {
    const rawUrl = typeof item === "string" ? item : item?.dataUrl || item?.url;
    const rawName = typeof item === "object" && item ? item.name : "";
    if (typeof rawUrl !== "string")
      throw new HttpError(400, "Each attachment must be a JPG, PNG, or WebP photo.");
    const m = DATA_URL.exec(rawUrl.trim());
    if (!m)
      throw new HttpError(400, "Photos must be JPG, PNG, or WebP images.");
    const rawBuf = Buffer.from(m[2], "base64");
    if (!rawBuf.length)
      throw new HttpError(400, "One of the uploaded photos is empty.");
    if (rawBuf.length > MAX_EVIDENCE_BYTES)
      throw new HttpError(400, "Each photo must be 5 MB or smaller.");
    const realType = sniffImageType(rawBuf);
    if (!realType)
      throw new HttpError(400, "One of the files is not a valid JPG, PNG, or WebP image.");
    const data = stripImageMetadata(rawBuf, realType);
    const id = crypto.randomBytes(24).toString("hex");
    const name = safeEvidenceFilename(rawName, realType);
    return {
      id,
      name,
      contentType: realType,
      data,
      sizeBytes: data.length,
      uploadedAt: new Date(),
    };
  });
}
