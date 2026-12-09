// Pure helpers for matching a job category against the admin-managed category list
// (Setting.jobCategories). No database access here, so validators can use them directly.

const norm = (value) => String(value ?? "").trim().toLowerCase();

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
