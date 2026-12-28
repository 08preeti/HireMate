// Pure helpers for matching a job category against the admin-managed category list
// (Setting.jobCategories). No database access here, so validators can use them directly.

const norm = (value) => String(value ?? "").trim().toLowerCase();

/** Turns a category label or slug into a canonical lowercase dash-separated slug. */
export function normalizeCategorySlug(value) {
  return norm(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Looks `input` up by name or slug (case-insensitive) in `categories`.
 * state: "empty" | "active" | "disabled" | "unknown"
 */
export function classifyJobCategory(categories, input) {
  const key = norm(input);
  if (!key) return { state: "empty", category: null };
  const hit = (categories || []).find(
    (c) => norm(c.name) === key || norm(c.slug) === key,
  );
  if (!hit) return { state: "unknown", category: null };
  return { state: hit.active === false ? "disabled" : "active", category: hit };
}

export const sameJobCategory = (a, b) => norm(a) !== "" && norm(a) === norm(b);

export function jobCategoryError(state, input) {
  const label = String(input ?? "").trim();
  return state === "disabled"
    ? `Job category "${label}" is currently disabled. Choose another category.`
    : `Job category "${label}" is not available. Choose one of the listed categories.`;
}

/**
 * Resolves a job's stored `category` field (display name or slug) to its canonical category slug.
 * Never falls back to fragile job-title matching.
 */
export function resolveCategorySlug(categories, input) {
  const { state, category } = classifyJobCategory(categories, input);
  if (state === "empty") return "";
  if (category?.slug) return normalizeCategorySlug(category.slug);
  return normalizeCategorySlug(input);
}

/** Versioned public URL for a category image, or null when no image is configured. */
export function categoryImageUrlFor(slug, version) {
  const cleanSlug = normalizeCategorySlug(slug);
  const ver = Number(version);
  if (!cleanSlug || !Number.isInteger(ver) || ver < 1) return null;
  return `/api/public/job-categories/${encodeURIComponent(cleanSlug)}/image?v=${ver}`;
}

/**
 * Resolves `{ categorySlug, categoryImageUrl }` for a job's `category` against the admin category list
 * (and optional standalone image metadata map).
 */
export function resolveJobCategoryMedia(categories, categoryInput, imageMetaBySlug = null) {
  const categorySlug = resolveCategorySlug(categories, categoryInput);
  if (!categorySlug) return { categorySlug: "", categoryImageUrl: null };
  const fromList = (categories || []).find(
    (c) => normalizeCategorySlug(c.slug || c.name) === categorySlug,
  );
  if (fromList && "imageUrl" in fromList && fromList.imageUrl !== undefined) {
    return {
      categorySlug,
      categoryImageUrl: fromList.imageUrl || null,
    };
  }
  const meta =
    imageMetaBySlug instanceof Map
      ? imageMetaBySlug.get(categorySlug)
      : imageMetaBySlug?.[categorySlug];
  return {
    categorySlug,
    categoryImageUrl: categoryImageUrlFor(categorySlug, meta?.version) || null,
  };
}
