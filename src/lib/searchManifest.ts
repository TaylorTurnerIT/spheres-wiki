import { SYSTEMS } from "@/config/site";
import { url } from "@/core/lib/url";
import { getCanonicalArticleHref } from "@/lib/articleRoutes";
import {
  boonDetailPath,
  drawbackDetailPath,
  traditionDetailPath,
} from "@/lib/castingTraditions/routes";
import {
  archetypeDetailPath,
  classTraitDetailPath,
} from "@/lib/classAttachments";
import {
  type ContentProvenance,
  classifyEntryProvenance,
  compactProvenance,
} from "@/lib/contentPreferences";
import {
  ARCHETYPE_PAIRING,
  CLASS_TRAIT_PAIRING,
  DRAWBACK_PAIRING,
  type EditionScope,
  supersededByPolishedChecker,
  supersededSphereIdsByPolished,
  TALENT_SCOPE,
} from "@/lib/editionCounterparts";
import { getFeatUrl } from "@/lib/featCategories";
import {
  getMagicItemCategoryLabel,
  getMagicItemUrl,
} from "@/lib/magicItemCategories";
import { resolveEntries } from "@/lib/resolveEntries";
import { systemIdKey } from "@/lib/systems";
import { buildOrderedTagIds } from "@/lib/tags";
import type { PowerEdition } from "@/lib/types";

export type ManifestEntry = {
  url: string;
  title: string;
  system: string;
  type: string;
  sphere?: string;
  tags?: string;
  provenance?: ContentProvenance;
  icon?: string;
  subtitle?: string;
  image?: string;
};

type ManifestMaps = Awaited<ReturnType<typeof resolveEntries>>;

type ManifestSource = {
  id: string;
  sourceBook: string;
  canonicalId?: string;
  edition?: PowerEdition;
  system?: string;
};

function add<T extends ManifestSource>(
  manifest: ManifestEntry[],
  entries: Iterable<T>,
  build: (entry: T, maps: ManifestMaps) => ManifestEntry | null,
  maps: ManifestMaps,
  scopeOf?: EditionScope<T>,
  supersededSphereIds?: ReadonlySet<string>,
): void {
  const all = Array.from(entries);
  const isSuperseded = supersededByPolishedChecker(
    all,
    maps.bookMetaMap,
    scopeOf,
    supersededSphereIds,
  );
  for (const entry of all) {
    const item = build(entry, maps);
    if (!item) continue;
    const provenance = compactProvenance(
      classifyEntryProvenance(
        maps.bookMetaMap.get(entry.sourceBook),
        entry.edition,
        entry.system,
        { supersededByPolished: isSuperseded(entry) },
      ),
    );
    if (provenance) item.provenance = provenance;
    manifest.push(item);
  }
}

function resolveArticleUrl(system: string | undefined, id: string): string {
  const canonicalHref = getCanonicalArticleHref(system, id);
  if (canonicalHref) return url(canonicalHref);
  return system ? url(`/${system}/articles/${id}/`) : url(`/articles/${id}/`);
}

/**
 * Build the /search/ browse-all manifest: every public entry rendered as a
 * result card. Shared by the search page (SSR count + first cards) and the
 * search/data.json endpoint the client fetches on load.
 */
export async function buildSearchManifest(): Promise<ManifestEntry[]> {
  const maps = await resolveEntries();
  const { sphereMap, tagMap, bookMetaMap } = maps;
  const manifest: ManifestEntry[] = [];
  const supersededSphereIds = supersededSphereIdsByPolished(
    sphereMap.values(),
    bookMetaMap,
  );
  const tags = (entry: any) =>
    buildOrderedTagIds(entry, bookMetaMap, tagMap).join(", ");

  add(
    manifest,
    sphereMap.values(),
    (s) => {
      if (!SYSTEMS[s.system]) return null;
      return {
        url: url(`/${s.system}/${s.id}/`),
        title: s.name,
        system: SYSTEMS[s.system].label,
        type: "sphere",
        tags: tags(s),
        icon: s.icon,
      };
    },
    maps,
  );

  add(
    manifest,
    maps.talentMap.values(),
    (t, m) => {
      if (!SYSTEMS[t.system]) return null;
      const sph = m.sphereMap.get(systemIdKey(t.system, t.sphere));
      return {
        url: url(`/${t.system}/${t.sphere}/${t.id}/`),
        title: t.name,
        system: SYSTEMS[t.system].label,
        type: "talent",
        sphere: sph?.name ?? t.sphere,
        tags: tags(t),
      };
    },
    maps,
    TALENT_SCOPE,
    supersededSphereIds,
  );

  add(
    manifest,
    maps.featMap.values(),
    (f, m) => {
      if (!SYSTEMS[f.system]) return null;
      const sph = m.sphereMap.get(systemIdKey(f.system, f.sphere ?? ""));
      return {
        url: url(getFeatUrl(f, tagMap)),
        title: f.name,
        system: SYSTEMS[f.system].label,
        type: "feat",
        sphere: sph?.name ?? f.sphere,
        tags: tags(f),
      };
    },
    maps,
    undefined,
    supersededSphereIds,
  );

  add(
    manifest,
    maps.magicItemMap.values(),
    (item) => {
      if (!SYSTEMS[item.system]) return null;
      return {
        url: url(getMagicItemUrl(item)),
        title: item.name,
        system: SYSTEMS[item.system].label,
        type: "magic-item",
        subtitle: getMagicItemCategoryLabel(item.category),
        tags: tags(item),
      };
    },
    maps,
  );

  add(
    manifest,
    maps.classMap.values(),
    (c) => {
      if (!SYSTEMS[c.system]) return null;
      return {
        url: url(`/${c.system}/classes/${c.id}/`),
        title: c.name,
        system: SYSTEMS[c.system].label,
        type: "class",
        tags: tags(c),
        subtitle: c.subtitle,
        image: c.id,
      };
    },
    maps,
  );

  add(
    manifest,
    maps.archetypeMap.values(),
    (a) => {
      if (!SYSTEMS[a.system]) return null;
      return {
        url: url(archetypeDetailPath(a)),
        title: a.name,
        system: SYSTEMS[a.system].label,
        type: "archetype",
        tags: tags(a),
      };
    },
    maps,
    ARCHETYPE_PAIRING.scopeOf,
  );

  add(
    manifest,
    maps.articleMap.values(),
    (a) => {
      return {
        url: resolveArticleUrl(a.system, a.id),
        title: a.name,
        system:
          a.system && SYSTEMS[a.system] ? SYSTEMS[a.system].label : "General",
        type: "article",
        tags: tags(a),
      };
    },
    maps,
  );

  add(
    manifest,
    maps.classTraitMap.values(),
    (t) => {
      if (!SYSTEMS[t.system]) return null;
      return {
        url: url(classTraitDetailPath(t)),
        title: t.name,
        system: SYSTEMS[t.system].label,
        type: "class-trait",
        tags: tags(t),
      };
    },
    maps,
    CLASS_TRAIT_PAIRING.scopeOf,
  );

  add(
    manifest,
    maps.drawbackMap.values(),
    (d) => {
      if (d.system !== "power") return null;
      return {
        url: url(drawbackDetailPath(d)),
        title: d.name,
        system: SYSTEMS.power.label,
        type: "drawback",
        tags: tags(d),
      };
    },
    maps,
    DRAWBACK_PAIRING.scopeOf,
    supersededSphereIds,
  );

  add(
    manifest,
    maps.boonMap.values(),
    (b) => {
      if (b.system !== "power") return null;
      return {
        url: url(boonDetailPath(b)),
        title: b.name,
        system: SYSTEMS.power.label,
        type: "boon",
        tags: tags(b),
      };
    },
    maps,
  );

  add(
    manifest,
    maps.traditionMap.values(),
    (t) => {
      if (t.system !== "power") return null;
      return {
        url: url(traditionDetailPath(t)),
        title: t.name,
        system: SYSTEMS.power.label,
        type: "tradition",
        tags: tags(t),
      };
    },
    maps,
  );

  return manifest;
}
