/** Capitalize the first character of a string without altering the rest. */
export function capitalizeFirst(text: string): string {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Convert a kebab-case slug into space-separated title case words. */
export function titleCaseSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((word) => capitalizeFirst(word))
    .join(" ");
}
