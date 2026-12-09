import {
  getActiveJobCategories,
  getPublicSettings,
} from "../services/platformSettings.js";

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
    res.json({ categories: categories.map(({ name, slug }) => ({ name, slug })) });
  } catch (err) {
    next(err);
  }
}
