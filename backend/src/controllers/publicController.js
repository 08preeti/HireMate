import {
  getActiveJobCategories,
  getPublicSettings,
} from "../services/platformSettings.js";
import { getPublicCategoryImage } from "../services/categoryImages.js";
import { sendError } from "../utils/httpError.js";

// Public, unauthenticated, read-only. Never include security, notification or moderation settings.
const noStore = (res) => res.set("Cache-Control", "no-store");

export async function publicSettings(req, res, next) {
  try {
    noStore(res);
    res.json(await getPublicSettings());
  } catch (err) {
    next(err);
  }
}

export async function publicJobCategories(req, res, next) {
  try {
    noStore(res);
    const categories = await getActiveJobCategories();
    res.json({
      categories: categories.map(({ name, slug, type, imageUrl, imageVersion }) => ({
        name,
        slug,
        type: type || "",
        imageUrl: imageUrl || null,
        ...(imageVersion ? { imageVersion } : {}),
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function publicCategoryImage(req, res) {
  try {
    const { contentType, data, version } = await getPublicCategoryImage(req.params.slug);
    const requestedVersion = String(req.query?.v ?? "").trim();
    const versionMatches = requestedVersion !== "" && requestedVersion === String(version);
    res.set({
      "Content-Type": contentType,
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "cross-origin",
      "Cache-Control": versionMatches
        ? "public, max-age=31536000, immutable"
        : "no-store, no-cache, must-revalidate",
    });
    res.send(data);
  } catch (err) {
    sendError(res, err, "Category image not found");
  }
}
