// Spheres-specific edition-scoped link helper.

/** A link whose `provenance` token hides it outside its reading edition. */
type EditionLink = { href: string; provenance?: string };

/**
 * The links for a page that exists in both Power editions. A page with an
 * Original route yields one link per edition, each carrying the
 * `data-provenance` token that hides it in the other edition's reading mode.
 */
export function editionLinks(page: {
  href: string;
  originalHref?: string;
}): EditionLink[] {
  if (!page.originalHref) return [{ href: page.href }];
  return [
    { href: page.href, provenance: "edition:ultimate" },
    { href: page.originalHref, provenance: "edition:original" },
  ];
}
