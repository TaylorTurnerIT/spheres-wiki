/**
 * Portable OGL Section 15 compliance verifier wrapping `@spheres-wiki/pf1e/lib/ogl.ts` (Gate C5).
 */

import { findMissingOglBooks } from "@spheres-wiki/pf1e/lib/ogl.ts";

/**
 * Verify every commercial live book has either an `oglNotice` in `_book.yaml`
 * or an explicit entry in `legal.md` Section 15.
 *
 * @public
 * @param {ReadonlyMap<string, import("@spheres-wiki/core/contracts/entryPlugin.ts").CoreBookMeta>} bookMetaMap
 * @param {string} legalMd
 * @param {Set<string>} liveSlugs
 * @param {import("@spheres-wiki/pf1e/lib/ogl.ts").OglOptions} [options]
 * @returns {{ passed: boolean; missingBooks: import("@spheres-wiki/core/contracts/entryPlugin.ts").CoreBookMeta[]; errors: string[] }}
 */
export function verifyOglCompliance(bookMetaMap, legalMd, liveSlugs, options) {
  const missingBooks = findMissingOglBooks(
    bookMetaMap,
    legalMd,
    liveSlugs,
    options,
  );
  const errors = missingBooks.map(
    (book) =>
      `Book "${book.slug}" (${book.title} by ${book.publisher}) has live entries but lacks oglNotice and is not listed in legal.md Section 15`,
  );
  return { passed: errors.length === 0, missingBooks, errors };
}
