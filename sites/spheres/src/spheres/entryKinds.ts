// Build-time `EntryKindDescriptor[]` registry for Spheres Wiki.
// Drives searchManifest, tagBrowse, and tagDetail from a single source of truth.

import type { EntryKindDescriptor } from "@spheres-wiki/core/contracts/searchRegistry";
import { isDisplayableSourceBook } from "@spheres-wiki/core/lib/bookCuration";
import { extractEntrySummary } from "@spheres-wiki/core/lib/entrySummary";
import { url } from "@spheres-wiki/core/lib/url";
import {
  archetypeDetailPath,
  classTraitDetailPath,
} from "@spheres-wiki/pf1e/lib/classAttachments";
import {
  getCanonicalFeatCategory,
  getFeatUrl,
} from "@spheres-wiki/pf1e/lib/featCategories";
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
import { canonicalClassId } from "@/spheres/lib/entryIdentity";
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

function bookTitleOf(
  entry: { sourceBook: string },
  store: SpheresEntryStore,
): string | undefined {
  const book = store.books.get(entry.sourceBook);
  return isDisplayableSourceBook(book) ? book.title : undefined;
}

function summaryOf(
  entry: {
    type: string;
    system?: string;
    id: string;
    summary?: string;
    description?: string;
  },
  store: SpheresEntryStore,
): string | undefined {
  const explicit = entry.summary?.trim() || entry.description?.trim();
  if (explicit) return explicit;
  const raw = store.rawEntryOf(entry.type, entry.system, entry.id) as
    | { body?: string }
    | undefined;
  return extractEntrySummary(raw?.body) ?? undefined;
}

function classNameOf(
  entry: { system: string; className: string; canonicalClassName?: string },
  store: SpheresEntryStore,
): string | undefined {
  const canonical = canonicalClassId(entry.className, entry.canonicalClassName);
  const cls =
    store.get<ClassEntry>("class", entry.system, entry.className) ??
    store.get<ClassEntry>("class", entry.system, canonical) ??
    store.get<ClassEntry>("class", "pf1e", entry.className) ??
    store.get<ClassEntry>("class", "pf1e", canonical);
  return cls?.name;
}

function featSubtitleOf(
  feat: FeatEntry,
  store: SpheresEntryStore,
): string | undefined {
  if (feat.sphere) return undefined;
  const cat = getCanonicalFeatCategory(feat, store.tags);
  return store.tags.get(cat)?.label;
}

function drawbackSphereNameOf(
  d: DrawbackEntry,
  store: SpheresEntryStore,
): string | undefined {
  const sphereId = d.sphere ?? d.spheres?.[0];
  if (!sphereId) return undefined;
  return store.get<SphereEntry>("sphere", d.system, sphereId)?.name ?? sphereId;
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
    getManifestFields: (s: SphereEntry, store) => {
      if (!SYSTEMS[s.system]) return null;
      const book = bookTitleOf(s, store);
      const summary = summaryOf(s, store);
      return {
        url: url(`/${s.system}/${s.id}/`),
        title: s.name,
        system: SYSTEMS[s.system].label,
        tags: tagsString(s, store),
        icon: s.icon,
        ...(book ? { book } : {}),
        ...(summary ? { summary } : {}),
      };
    },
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
      const book = bookTitleOf(t, store);
      const summary = summaryOf(t, store);
      return {
        url: url(`/${t.system}/${t.sphere}/${t.id}/`),
        title: t.name,
        system: SYSTEMS[t.system].label,
        sphere: sph?.name ?? t.sphere,
        tags: tagsString(t, store),
        ...(book ? { book } : {}),
        ...(summary ? { summary } : {}),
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
      const subtitle = featSubtitleOf(f, store);
      const book = bookTitleOf(f, store);
      const summary = summaryOf(f, store);
      return {
        url: url(getFeatUrl(f, store.tags)),
        title: f.name,
        system: SYSTEMS[f.system].label,
        sphere: sph?.name ?? f.sphere,
        ...(subtitle ? { subtitle } : {}),
        tags: tagsString(f, store),
        ...(book ? { book } : {}),
        ...(summary ? { summary } : {}),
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
    getManifestFields: (item: MagicItemEntry, store) => {
      if (!SYSTEMS[item.system]) return null;
      const book = bookTitleOf(item, store);
      const summary = summaryOf(item, store);
      return {
        url: url(getMagicItemUrl(item)),
        title: item.name,
        system: SYSTEMS[item.system].label,
        subtitle: getMagicItemCategoryLabel(item.category),
        tags: tagsString(item, store),
        ...(book ? { book } : {}),
        ...(summary ? { summary } : {}),
      };
    },
  },
  {
    ...metaOf("class"),
    getEntries: (store) => store.values<ClassEntry>("class"),
    getHref: (c: ClassEntry) => `/${c.system}/classes/${c.id}/`,
    getManifestFields: (c: ClassEntry, store) => {
      if (!SYSTEMS[c.system]) return null;
      const book = bookTitleOf(c, store);
      const summary = summaryOf(c, store);
      return {
        url: url(`/${c.system}/classes/${c.id}/`),
        title: c.name,
        system: SYSTEMS[c.system].label,
        tags: tagsString(c, store),
        subtitle: c.subtitle,
        image: c.id,
        ...(book ? { book } : {}),
        ...(summary ? { summary } : {}),
      };
    },
  },
  {
    ...metaOf("archetype"),
    getEntries: (store) => store.values<ArchetypeEntry>("archetype"),
    getHref: (a: ArchetypeEntry) => archetypeDetailPath(a),
    getScopeKey: ARCHETYPE_PAIRING.scopeOf,
    getManifestFields: (a: ArchetypeEntry, store) => {
      if (!SYSTEMS[a.system]) return null;
      const subtitle = classNameOf(a, store);
      const book = bookTitleOf(a, store);
      const summary = summaryOf(a, store);
      return {
        url: url(archetypeDetailPath(a)),
        title: a.name,
        system: SYSTEMS[a.system].label,
        ...(subtitle ? { subtitle } : {}),
        tags: tagsString(a, store),
        ...(book ? { book } : {}),
        ...(summary ? { summary } : {}),
      };
    },
  },
  {
    ...metaOf("article"),
    getEntries: (store) => store.values<ArticleEntry>("article"),
    getHref: (a: ArticleEntry) =>
      getCanonicalArticleHref(a.system, a.id) ??
      (a.system ? `/${a.system}/articles/${a.id}/` : `/articles/${a.id}/`),
    getManifestFields: (a: ArticleEntry, store) => {
      const book = bookTitleOf(a, store);
      const summary = summaryOf(a, store);
      return {
        url: resolveArticleUrl(a.system, a.id),
        title: a.name,
        system:
          a.system && SYSTEMS[a.system] ? SYSTEMS[a.system].label : "General",
        tags: tagsString(a, store),
        ...(book ? { book } : {}),
        ...(summary ? { summary } : {}),
      };
    },
  },
  {
    ...metaOf("class-trait"),
    getEntries: (store) => store.values<ClassTraitEntry>("class-trait"),
    getHref: (t: ClassTraitEntry) => classTraitDetailPath(t),
    getScopeKey: CLASS_TRAIT_PAIRING.scopeOf,
    getManifestFields: (t: ClassTraitEntry, store) => {
      if (!SYSTEMS[t.system]) return null;
      const subtitle = classNameOf(t, store);
      const book = bookTitleOf(t, store);
      const summary = summaryOf(t, store);
      return {
        url: url(classTraitDetailPath(t)),
        title: t.name,
        system: SYSTEMS[t.system].label,
        ...(subtitle ? { subtitle } : {}),
        tags: tagsString(t, store),
        ...(book ? { book } : {}),
        ...(summary ? { summary } : {}),
      };
    },
  },
  {
    ...metaOf("drawback"),
    getEntries: (store) => store.values<DrawbackEntry>("drawback"),
    getHref: (d: DrawbackEntry) => drawbackDetailPath(d),
    getScopeKey: DRAWBACK_PAIRING.scopeOf,
    getCascadeIds: sphereCascadeIds,
    getSphereId: (d: DrawbackEntry) => d.sphere ?? d.spheres?.[0],
    getManifestFields: (d: DrawbackEntry, store) => {
      if (d.system !== "power") return null;
      const sphere = drawbackSphereNameOf(d, store);
      const book = bookTitleOf(d, store);
      const summary = summaryOf(d, store);
      return {
        url: url(drawbackDetailPath(d)),
        title: d.name,
        system: SYSTEMS.power.label,
        ...(sphere ? { sphere } : {}),
        subtitle:
          d.drawbackKind === "sphere" ? "Sphere Drawback" : "General Drawback",
        tags: tagsString(d, store),
        ...(book ? { book } : {}),
        ...(summary ? { summary } : {}),
      };
    },
  },
  {
    ...metaOf("boon"),
    getEntries: (store) => store.values<BoonEntry>("boon"),
    getHref: (b: BoonEntry) => boonDetailPath(b),
    getManifestFields: (b: BoonEntry, store) => {
      if (b.system !== "power") return null;
      const book = bookTitleOf(b, store);
      const summary = summaryOf(b, store);
      return {
        url: url(boonDetailPath(b)),
        title: b.name,
        system: SYSTEMS.power.label,
        subtitle: "Magic Boon",
        tags: tagsString(b, store),
        ...(book ? { book } : {}),
        ...(summary ? { summary } : {}),
      };
    },
  },
  {
    ...metaOf("tradition"),
    getEntries: (store) => store.values<TraditionEntry>("tradition"),
    getHref: (t: TraditionEntry) => traditionDetailPath(t),
    getManifestFields: (t: TraditionEntry, store) => {
      if (t.system !== "power") return null;
      const book = bookTitleOf(t, store);
      const summary = summaryOf(t, store);
      return {
        url: url(traditionDetailPath(t)),
        title: t.name,
        system: SYSTEMS.power.label,
        subtitle: "Casting Tradition",
        tags: tagsString(t, store),
        ...(book ? { book } : {}),
        ...(summary ? { summary } : {}),
      };
    },
  },
];
