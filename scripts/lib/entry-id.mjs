/**
 * Shared SPEC V59 entry-ID validation and sanitization helpers.
 *
 * Prevents IDs starting with a 6-character hex prefix containing at least one
 * digit (which can resemble hex color literals in downstream CSS/parsers).
 */

const HEX_PREFIX_CHARS_RE = /^[0-9a-fA-F]+$/;
const HAS_DIGIT_RE = /[0-9]/;

/**
 * Return `true` when `id` begins with a 6-character hex prefix containing at
 * least one digit (SPEC V59 violation).
 *
 * @public
 * @param {unknown} id
 * @returns {boolean}
 */
export function hasHexPrefixId(id) {
  if (typeof id !== "string" || id.length < 6) return false;
  const prefix6 = id.slice(0, 6);
  return HEX_PREFIX_CHARS_RE.test(prefix6) && HAS_DIGIT_RE.test(prefix6);
}

/**
 * Ensure an already-slugified ID is V59-safe by prefixing `entry-` when it
 * matches the hex-prefix pattern.
 *
 * @public
 * @param {string} slug
 * @returns {string}
 */
export function ensureV59SafeId(slug) {
  return hasHexPrefixId(slug) ? `entry-${slug}` : slug;
}
