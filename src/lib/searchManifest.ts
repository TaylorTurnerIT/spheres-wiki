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
import { buildOrderedTagIds } from "@/lib/tags";
import type {
  ArchetypeEntry,
  ArticleEntry,
  BookMeta,
  BoonEntry,
  ClassEntry,
  ClassTraitEntry,
  DrawbackEntry,
  FeatEntry,
  MagicItemEntry,
  PowerEdition,
  SphereEntry,
  TagEntry,
  TalentEntry,
  TraditionEntry,
} from "@/lib/types";
import {
  resolveEntryStore,
  type SpheresEntryStore,
} from "@/spheres/entryStore";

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

type ManifestStore = SpheresEntryStore;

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
  build: (entry: T, store: ManifestStore) => ManifestEntry | null,
  store: ManifestStore,
  scopeOf?: EditionScope<T>,
  supersededSphereIds?: ReadonlySet<string>,
): void {
  const all = Array.from(entries);
  const bookMetaMap = store.books as Map<string, BookMeta>;
  const isSuperseded = supersededByPolishedChecker(
    all,
    bookMetaMap,
    scopeOf,
    supersededSphereIds,
  );
  for (const entry of all) {
    const item = build(entry, store);
    if (!item) continue;
    const provenance = compactProvenance(
      classifyEntryProvenance(
        store.books.get(entry.sourceBook),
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
  const store = await resolveEntryStore();
  const bookMetaMap = store.books as Map<string, BookMeta>;
  const tagMap = store.tags as Map<string, TagEntry>;
  const manifest: ManifestEntry[] = [];
  const supersededSphereIds = supersededSphereIdsByPolished(
    store.values<SphereEntry>("sphere"),
    bookMetaMap,
  );
  const tags = (entry: any) =>
    buildOrderedTagIds(entry, bookMetaMap, tagMap).join(", ");

  add(
    manifest,
    store.values<SphereEntry>("sphere"),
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
    store,
  );

  add(
    manifest,
    store.values<TalentEntry>("talent"),
    (t, s) => {
      if (!SYSTEMS[t.system]) return null;
      const sph = s.get<SphereEntry>("sphere", t.system, t.sphere);
      return {
        url: url(`/${t.system}/${t.sphere}/${t.id}/`),
        title: t.name,
        system: SYSTEMS[t.system].label,
        type: "talent",
        sphere: sph?.name ?? t.sphere,
        tags: tags(t),
      };
    },
    store,
    TALENT_SCOPE,
    supersededSphereIds,
  );

  add(
    manifest,
    store.values<FeatEntry>("feat"),
    (f, s) => {
      if (!SYSTEMS[f.system]) return null;
      const sph = f.sphere
        ? s.get<SphereEntry>("sphere", f.system, f.sphere)
        : undefined;
      return {
        url: url(getFeatUrl(f, tagMap)),
        title: f.name,
        system: SYSTEMS[f.system].label,
        type: "feat",
        sphere: sph?.name ?? f.sphere,
        tags: tags(f),
      };
    },
    store,
    undefined,
    supersededSphereIds,
  );

  add(
    manifest,
    store.values<MagicItemEntry>("magic-item"),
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
    store,
  );

  add(
    manifest,
    store.values<ClassEntry>("class"),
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
    store,
  );

  add(
    manifest,
    store.values<ArchetypeEntry>("archetype"),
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
    store,
    ARCHETYPE_PAIRING.scopeOf,
  );

  add(
    manifest,
    store.values<ArticleEntry>("article"),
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
    store,
  );

  add(
    manifest,
    store.values<ClassTraitEntry>("class-trait"),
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
    store,
    CLASS_TRAIT_PAIRING.scopeOf,
  );

  add(
    manifest,
    store.values<DrawbackEntry>("drawback"),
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
    store,
    DRAWBACK_PAIRING.scopeOf,
    supersededSphereIds,
  );

  add(
    manifest,
    store.values<BoonEntry>("boon"),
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
    store,
  );

  add(
    manifest,
    store.values<TraditionEntry>("tradition"),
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
    store,
  );

  return manifest;
}
