function addProvenanceFilters(
  provenance: string | undefined,
  filters: Set<string>,
): void {
  const tokens = (provenance ?? "")
    .trim()
    .split(/\s+/)
    .filter((token) => token && token !== "core");
  const publishers: string[] = [];
  let aprilFools = false;
  let edition = "shared";
  let superseded = "none";

  for (const token of tokens) {
    if (token.startsWith("pub:")) {
      const slug = token.slice(4);
      if (slug) publishers.push(slug);
    } else if (token === "april-fools") {
      aprilFools = true;
    } else if (token.startsWith("edition:")) {
      const value = token.slice(8);
      if (value) edition = value;
    } else if (token === "original") {
      edition = "original";
    } else if (token === "superseded:polished") {
      superseded = "polished";
    }
  }

  if (publishers.length === 0) {
    filters.add("publisher:core");
  } else {
    for (const slug of publishers) filters.add(`publisher:${slug}`);
  }
  filters.add(`aprilFools:${aprilFools ? "true" : "false"}`);
  filters.add(`edition:${edition}`);
  filters.add(`superseded:${superseded}`);
}

/** Native facets must carry the same values used by the search result cards. */
export function buildPagefindFilters(
  meta: Record<string, string>,
  extra: string[] = [],
): string[] {
  const filters = new Set(extra.filter(Boolean));
  for (const key of ["system", "type", "sphere"]) {
    if (meta[key]) filters.add(`${key}:${meta[key]}`);
  }
  for (const tag of (meta.tags ?? "").split(",")) {
    if (tag.trim()) filters.add(`tags:${tag.trim()}`);
  }
  addProvenanceFilters(meta.provenance, filters);
  return [...filters];
}
