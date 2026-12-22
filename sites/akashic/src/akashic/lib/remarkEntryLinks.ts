import { createRemarkEntryLinks } from "@spheres-wiki/core/lib/remarkEntryLinks.ts";
import { SPHERES_EXTERNAL_MANIFEST } from "../../data/spheres-link-manifest.ts";

const AKASHIC_ENTRY_TYPES = [
  "veil",
  "class",
  "class-feature",
  "archetype",
  "archetype-feature",
  "constellation",
  "investiture",
  "feat",
  "maneuver",
  "magic-item",
  "article",
  "tag",
] as const;

function resolveLocalEntryUrl(
  type: string,
  id: string,
  base: string,
): string | null {
  const prefix = base.endsWith("/") ? base : `${base}/`;
  if (type === "veil") return `${prefix}veils/${id}/`;
  if (type === "class") return `${prefix}classes/${id}/`;
  if (type === "archetype") return `${prefix}archetypes/${id}/`;
  if (type === "constellation") return `${prefix}astral/constellations/${id}/`;
  if (type === "investiture") return `${prefix}astral/investitures/${id}/`;
  if (type === "feat") return `${prefix}feats/${id}/`;
  if (type === "maneuver") return `${prefix}feats/maneuvers/${id}/`;
  if (type === "magic-item") return `${prefix}items/${id}/`;
  if (type === "article" && id === "veilweaving-rules") {
    return `${prefix}rules/`;
  }
  if (type === "article") return `${prefix}rules/${id}/`;
  return null;
}

const remarkAkashicEntryLinks = createRemarkEntryLinks({
  entryTypes: AKASHIC_ENTRY_TYPES,
  getEntryUrl: (type, id, base) => resolveLocalEntryUrl(type, id, base),
  getEntryUrlByName: () => null,
  externalManifests: {
    spheres: SPHERES_EXTERNAL_MANIFEST,
  },
});

export default remarkAkashicEntryLinks;
