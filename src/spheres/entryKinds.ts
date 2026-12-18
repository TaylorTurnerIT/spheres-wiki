// Build-time `EntryKindDescriptor[]` registry for Spheres Wiki.
// Drives searchManifest, tagBrowse, and tagDetail from a single source of truth.

import type { EntryKindDescriptor } from "@spheres-wiki/core/contracts/searchRegistry";
import { url } from "@spheres-wiki/core/lib/url";
import {
  archetypeDetailPath,
  classTraitDetailPath,
} from "@spheres-wiki/pf1e/lib/classAttachments";
import { getFeatUrl } from "@spheres-wiki/pf1e/lib/featCategories";
import { SYSTEMS } from "@/config/site";
import {
  boonDetailPath,
  drawbackDetailPath,
  traditionDetailPath,
} from "@/spheres/castingTraditions/routes";
import type { SpheresEntryStore } from "@/spheres/entryStore";
import { getCanonicalArticleHref } from "@/spheres/lib/articleRoutes";
import {
  ARCHETYPE_PAIRING,
  CLASS_TRAIT_PAIRING,
  DRAWBACK_PAIRING,
  supersededSphereIdsByPolished,
  TALENT_SCOPE,
} from "@/spheres/lib/editionCounterparts";
import {
  getMagicItemCategoryLabel,
  getMagicItemCategoryTagId,
  getMagicItemUrl,
} from "@/spheres/lib/magicItemCategories";
import { buildOrderedTagIds } from "@/spheres/lib/tags";
import { SPHERES_SEARCH_KINDS } from "@/spheres/searchConfig";
import type {
  ArchetypeEntry,
  ArticleEntry,
  BoonEntry,
  ClassEntry,
  ClassTraitEntry,
  DrawbackEntry,
  FeatEntry,
  MagicItemEntry,
  SphereEntry,
  TalentEntry,
  TraditionEntry,
} from "@/spheres/types";

const KIND_META_BY_ID = new Map(SPHERES_SEARCH_KINDS.map((k) => [k.id, k]));

function metaOf(id: string) {
  const meta = KIND_META_BY_ID.get(id);
  if (!meta) throw new Error(`Unknown search kind id: ${id}`);
  return meta;
}

function resolveArticleUrl(system: string | undefined, id: string): string {
  const canonicalHref = getCanonicalArticleHref(system, id);
  if (canonicalHref) return url(canonicalHref);
  return system ? url(`/${system}/articles/${id}/`) : url(`/articles/${id}/`);
}

function tagsString(entry: any, store: SpheresEntryStore): string {
  return buildOrderedTagIds(entry, store.books, store.tags).join(", ");
}

function sphereCascadeIds(store: SpheresEntryStore): ReadonlySet<string> {
  return supersededSphereIdsByPolished(
    store.values<SphereEntry>("sphere"),
    store.books,
  );
}

export const SPHERES_ENTRY_KINDS: readonly EntryKindDescriptor<
  any,
  SpheresEntryStore
>[] = [
  {
    ...metaOf("sphere"),
    getEntries: (store) => store.values<SphereEntry>("sphere"),
    getHref: (s: SphereEntry) => `/${s.system}/${s.id}/`,
    getManifestFields: (s: SphereEntry, store) =>
      SYSTEMS[s.system]
        ? {
            url: url(`/${s.system}/${s.id}/`),
            title: s.name,
            system: SYSTEMS[s.system].label,
            tags: tagsString(s, store),
            icon: s.icon,
          }
        : null,
  },
  {
    ...metaOf("talent"),
    getEntries: (store) => store.values<TalentEntry>("talent"),
    getHref: (t: TalentEntry) => `/${t.system}/${t.sphere}/${t.id}/`,
    getScopeKey: TALENT_SCOPE,
    getCascadeIds: sphereCascadeIds,
    getSphereId: (t: TalentEntry) => t.sphere,
    getManifestFields: (t: TalentEntry, store) => {
      if (!SYSTEMS[t.system]) return null;
      const sph = store.get<SphereEntry>("sphere", t.system, t.sphere);
      return {
        url: url(`/${t.system}/${t.sphere}/${t.id}/`),
        title: t.name,
        system: SYSTEMS[t.system].label,
        sphere: sph?.name ?? t.sphere,
        tags: tagsString(t, store),
      };
    },
  },
  {
    ...metaOf("feat"),
    getEntries: (store) => store.values<FeatEntry>("feat"),
    getHref: (f: FeatEntry, store) => getFeatUrl(f, store.tags),
    getCascadeIds: sphereCascadeIds,
    getSphereId: (f: FeatEntry) => f.sphere,
    getManifestFields: (f: FeatEntry, store) => {
      if (!SYSTEMS[f.system]) return null;
      const sph = f.sphere
        ? store.get<SphereEntry>("sphere", f.system, f.sphere)
        : undefined;
      return {
        url: url(getFeatUrl(f, store.tags)),
        title: f.name,
        system: SYSTEMS[f.system].label,
        sphere: sph?.name ?? f.sphere,
        tags: tagsString(f, store),
      };
    },
  },
  {
    ...metaOf("magic-item"),
    getEntries: (store) => store.values<MagicItemEntry>("magic-item"),
    getHref: (item: MagicItemEntry) => getMagicItemUrl(item),
    getItemCategory: (item: MagicItemEntry) => ({
      label: getMagicItemCategoryLabel(item.category),
      tagId: getMagicItemCategoryTagId(item.category),
    }),
    getManifestFields: (item: MagicItemEntry, store) =>
      SYSTEMS[item.system]
        ? {
            url: url(getMagicItemUrl(item)),
            title: item.name,
            system: SYSTEMS[item.system].label,
            subtitle: getMagicItemCategoryLabel(item.category),
            tags: tagsString(item, store),
          }
        : null,
  },
  {
    ...metaOf("class"),
    getEntries: (store) => store.values<ClassEntry>("class"),
    getHref: (c: ClassEntry) => `/${c.system}/classes/${c.id}/`,
    getManifestFields: (c: ClassEntry, store) =>
      SYSTEMS[c.system]
        ? {
            url: url(`/${c.system}/classes/${c.id}/`),
            title: c.name,
            system: SYSTEMS[c.system].label,
            tags: tagsString(c, store),
            subtitle: c.subtitle,
            image: c.id,
          }
        : null,
  },
  {
    ...metaOf("archetype"),
    getEntries: (store) => store.values<ArchetypeEntry>("archetype"),
    getHref: (a: ArchetypeEntry) => archetypeDetailPath(a),
    getScopeKey: ARCHETYPE_PAIRING.scopeOf,
    getManifestFields: (a: ArchetypeEntry, store) =>
      SYSTEMS[a.system]
        ? {
            url: url(archetypeDetailPath(a)),
            title: a.name,
            system: SYSTEMS[a.system].label,
            tags: tagsString(a, store),
          }
        : null,
  },
  {
    ...metaOf("article"),
    getEntries: (store) => store.values<ArticleEntry>("article"),
    getHref: (a: ArticleEntry) =>
      getCanonicalArticleHref(a.system, a.id) ??
      (a.system ? `/${a.system}/articles/${a.id}/` : `/articles/${a.id}/`),
    getManifestFields: (a: ArticleEntry, store) => ({
      url: resolveArticleUrl(a.system, a.id),
      title: a.name,
      system:
        a.system && SYSTEMS[a.system] ? SYSTEMS[a.system].label : "General",
      tags: tagsString(a, store),
    }),
  },
  {
    ...metaOf("class-trait"),
    getEntries: (store) => store.values<ClassTraitEntry>("class-trait"),
    getHref: (t: ClassTraitEntry) => classTraitDetailPath(t),
    getScopeKey: CLASS_TRAIT_PAIRING.scopeOf,
    getManifestFields: (t: ClassTraitEntry, store) =>
      SYSTEMS[t.system]
        ? {
            url: url(classTraitDetailPath(t)),
            title: t.name,
            system: SYSTEMS[t.system].label,
            tags: tagsString(t, store),
          }
        : null,
  },
  {
    ...metaOf("drawback"),
    getEntries: (store) => store.values<DrawbackEntry>("drawback"),
    getHref: (d: DrawbackEntry) => drawbackDetailPath(d),
    getScopeKey: DRAWBACK_PAIRING.scopeOf,
    getCascadeIds: sphereCascadeIds,
    getSphereId: (d: DrawbackEntry) => d.sphere ?? d.spheres?.[0],
    getManifestFields: (d: DrawbackEntry, store) =>
      d.system === "power"
        ? {
            url: url(drawbackDetailPath(d)),
            title: d.name,
            system: SYSTEMS.power.label,
            tags: tagsString(d, store),
          }
        : null,
  },
  {
    ...metaOf("boon"),
    getEntries: (store) => store.values<BoonEntry>("boon"),
    getHref: (b: BoonEntry) => boonDetailPath(b),
    getManifestFields: (b: BoonEntry, store) =>
      b.system === "power"
        ? {
            url: url(boonDetailPath(b)),
            title: b.name,
            system: SYSTEMS.power.label,
            tags: tagsString(b, store),
          }
        : null,
  },
  {
    ...metaOf("tradition"),
    getEntries: (store) => store.values<TraditionEntry>("tradition"),
    getHref: (t: TraditionEntry) => traditionDetailPath(t),
    getManifestFields: (t: TraditionEntry, store) =>
      t.system === "power"
        ? {
            url: url(traditionDetailPath(t)),
            title: t.name,
            system: SYSTEMS.power.label,
            tags: tagsString(t, store),
          }
        : null,
  },
];
