import mongoose from "mongoose";
import CategoryImage from "../models/CategoryImage.js";
import Setting, { DEFAULT_JOB_CATEGORIES } from "../models/Setting.js";
import { HttpError } from "../utils/httpError.js";
import { auditFromRequest } from "./adminAuditService.js";
import { clearSettingsCache } from "./platformSettings.js";
import { categoryImageUrlFor, normalizeCategorySlug } from "../utils/jobCategories.js";
import { safeEvidenceFilename, sniffImageType, stripImageMetadata } from "./reportEvidence.js";

export const MAX_CATEGORY_IMAGE_BYTES = 5 * 1024 * 1024;
const CATEGORY_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATA_URL = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i;

export function parseCategoryImageInput(body: any = {}) {
  const rawImage = typeof body === "string" ? body : body?.image ?? body?.dataUrl;
  const rawName = typeof body === "object" && body ? body.filename ?? body.name : "";
  if (typeof rawImage !== "string" || !rawImage.trim()) {
    throw new HttpError(400, "Please select a JPG, PNG, or WebP image to upload.");
  }
  const m = DATA_URL.exec(rawImage.trim());
  if (!m) {
    throw new HttpError(400, "Category images must be in JPG, PNG, or WebP format.");
  }
  const rawBuf = Buffer.from(m[2], "base64");
  if (!rawBuf.length) {
    throw new HttpError(400, "The uploaded image file is empty.");
  }
  if (rawBuf.length > MAX_CATEGORY_IMAGE_BYTES) {
    throw new HttpError(400, "Category image must be 5 MB or smaller.");
  }
  const realType = sniffImageType(rawBuf);
  if (!realType) {
    throw new HttpError(400, "Invalid or corrupted image file. Upload a valid JPG, PNG, or WebP image.");
  }
  const data = stripImageMetadata(rawBuf, realType);
  const originalName = safeEvidenceFilename(rawName || "category", realType);
  return {
    contentType: realType,
    data,
    sizeBytes: data.length,
    originalName,
  };
}

export async function getCategoryImageMetaMap() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return new Map();
  const rows = await (CategoryImage as any).find({})
    .select("slug version contentType sizeBytes updatedAt")
    .lean();
  return new Map(
    rows.map((row) => [
      normalizeCategorySlug(row.slug),
      {
        slug: normalizeCategorySlug(row.slug),
        version: row.version || 1,
        contentType: row.contentType,
        sizeBytes: row.sizeBytes,
        updatedAt: row.updatedAt || null,
        imageUrl: categoryImageUrlFor(row.slug, row.version || 1),
      },
    ]),
  );
}

async function findConfiguredCategory(slug) {
  let categories = DEFAULT_JOB_CATEGORIES;
  if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
    const doc = await (Setting as any).findOne({ key: "platform" }).select("jobCategories").lean();
    if (Array.isArray(doc?.jobCategories)) categories = doc.jobCategories;
  }
  return categories.find((c) => normalizeCategorySlug(c.slug || c.name) === slug) || null;
}

export async function upsertCategoryImage(req) {
  const slug = normalizeCategorySlug(req.params?.slug);
  if (!slug || !CATEGORY_SLUG.test(slug)) {
    throw new HttpError(400, "Invalid category slug.");
  }
  const category = await findConfiguredCategory(slug);
  if (!category) {
    throw new HttpError(404, `Job category "${slug}" was not found. Save the category first before uploading an image.`);
  }

  const parsed = parseCategoryImageInput(req.body);
  const doc = await (CategoryImage as any).findOneAndUpdate(
    { slug },
    {
      $set: {
        slug,
        contentType: parsed.contentType,
        data: parsed.data,
        sizeBytes: parsed.sizeBytes,
        originalName: parsed.originalName,
        updatedBy: req.admin?._id,
      },
      $inc: { version: 1 },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

  clearSettingsCache();

  await auditFromRequest(req, {
    action: "settings.category_image_updated",
    module: "settings",
    targetType: "category_image",
    targetId: doc._id,
    targetLabel: category.name || slug,
    details: {
      slug,
      contentType: doc.contentType,
      sizeBytes: doc.sizeBytes,
      version: doc.version,
    },
  });

  return {
    slug,
    imageUrl: categoryImageUrlFor(slug, doc.version),
    imageVersion: doc.version,
    contentType: doc.contentType,
    sizeBytes: doc.sizeBytes,
    updatedAt: doc.updatedAt,
  };
}

export async function removeCategoryImage(req) {
  const slug = normalizeCategorySlug(req.params?.slug);
  if (!slug || !CATEGORY_SLUG.test(slug)) {
    throw new HttpError(400, "Invalid category slug.");
  }
  const category = await findConfiguredCategory(slug);
  const deleted = await (CategoryImage as any).findOneAndDelete({ slug });
  if (!category && !deleted) {
    throw new HttpError(404, `Job category "${slug}" was not found.`);
  }

  clearSettingsCache();

  if (deleted) {
    await auditFromRequest(req, {
      action: "settings.category_image_removed",
      module: "settings",
      targetType: "category_image",
      targetId: deleted._id,
      targetLabel: category?.name || slug,
      details: { slug, previousVersion: deleted.version },
    });
  }

  return {
    slug,
    removed: Boolean(deleted),
    imageUrl: null,
    imageVersion: null,
  };
}

export async function cleanupOrphanedCategoryImages(categories) {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return;
  const keepSlugs = (categories || [])
    .map((c) => normalizeCategorySlug(c.slug || c.name))
    .filter(Boolean);
  await CategoryImage.deleteMany(
    keepSlugs.length ? { slug: { $nin: keepSlugs } } : {},
  );
}

export async function getPublicCategoryImage(slugParam) {
  const slug = normalizeCategorySlug(slugParam);
  if (!slug || !CATEGORY_SLUG.test(slug)) {
    throw new HttpError(404, "Category image not found");
  }
  const doc = await (CategoryImage as any).findOne({ slug }).select("+data contentType version updatedAt");
  if (!doc || !doc.data) {
    throw new HttpError(404, "Category image not found");
  }
  const buf = Buffer.isBuffer(doc.data) ? doc.data : Buffer.from(doc.data.buffer || doc.data);
  return {
    slug,
    contentType: doc.contentType,
    data: buf,
    version: doc.version || 1,
    updatedAt: doc.updatedAt,
  };
}
