/**
 * Rendering utilities shared by active script helpers.
 */

// ─── Slug generation ──────────────────────────────────────────────────────────

/**
 * Convert a display name to a kebab-case slug.
 * Strips apostrophes/quotes and non-alphanumeric characters.
 */
export function kebab(name) {
  return name
    .toLowerCase()
    .replace(/[‘’''`]/g, "") // strip apostrophes/quotes
    .replace(/[^a-z0-9\s-]/g, "") // strip non-alphanum
    .trim()
    .replace(/\s+/g, "-");
}
