import { SYSTEMS } from "@/config/site";
import {
  type ContentProvenance,
  classifyEntryProvenance,
} from "@/lib/contentPreferences";
import {
  type EditionScope,
  supersededByPolishedChecker,
  supersededSphereIdsByPolished,
  TALENT_SCOPE,
} from "@/lib/editionCounterparts";
import { contentEntryKey } from "@/lib/entryIdentity";
import { getFeatUrl } from "@/lib/featCategories";
import {
  getMagicItemCategoryLabel,
  getMagicItemUrl,
} from "@/lib/magicItemCategories";
import { getCollEntriesMap, resolveEntries } from "@/lib/resolveEntries";
import { buildSystemIdIndex, resolveSystem, systemIdKey } from "@/lib/systems";
import { buildOrderedTagIds } from "@/lib/tags";
import type { TagEntry } from "@/lib/types";

export type TagDetailRow = {
  id: string;
  name: string;
  system: string;
  href: string;
  sphereId?: string;
  entryType: "talent" | "feat" | "magic-item" | "sphere" | "class" | "drawback";
  sphereName: string;
  sourceBook: string;
  provenance: ContentProvenance;
  tags: string[];
  tier?: string;
  /** Ordered badge ids for the row, excluding the browsed tag itself
      (re-showing it on its own detail page is pure redundancy). */
  badges: string[];
};

/** Rows rendered into the static HTML; the tail is served by
    tags/[tag]/data.json and rendered client-side (lib/tagDetailClient). */
export const TAG_DETAIL_SSR_CAP = 300;

export type TagDetailGroup = {
  systemLabel: string;
  entries: TagDetailRow[];
};

export type TagDetail = {
  tag: TagEntry;
  groups: TagDetailGroup[];
  collEntry: any;
  bookTitle: string;
  /** tag id -> label, for rendering badge rows without the full tagMap */
  tagLabels: Record<string, string>;
};

type Maps = Awaited<ReturnType<typeof resolveEntries>>;

const FALLBACK_SPHERE_LABEL: Record<TagDetailRow["entryType"], string> = {
  talent: "talent",
  feat: "General",
  "magic-item": "Magic Item",
  sphere: "sphere",
  class: "Class",
  drawback: "Casting Traditions",
};

type SupersededCheckers = Record<
  TagDetailRow["entryType"],
  (entry: any) => boolean
>;

/** One Polished-supersession checker per entry type; build once per walk. */
function buildSupersededCheckers(maps: Maps): SupersededCheckers {
  const { talentMap, featMap, magicItemMap, sphereMap, classMap, drawbackMap } =
    maps;
  const sphereIds = supersededSphereIdsByPolished(
    sphereMap.values(),
    maps.bookMetaMap,
  );
  const checker = (
    entries: Map<string, any>,
    scopeOf?: EditionScope<any>,
    cascade?: ReadonlySet<string>,
  ) =>
    supersededByPolishedChecker(
      entries.values(),
      maps.bookMetaMap,
      scopeOf,
      cascade,
    );
  return {
    // Talents pair within their sphere.
    talent: checker(talentMap, TALENT_SCOPE, sphereIds),
    feat: checker(featMap, undefined, sphereIds),
    "magic-item": checker(magicItemMap),
    sphere: checker(sphereMap),
    class: checker(classMap),
    drawback: checker(drawbackMap, undefined, sphereIds),
  };
}

// fallow-ignore-next-line complexity
function rowsFor(
  tagId: string,
  system: string,
  maps: Maps,
  sphereIndex: Map<string, any>,
  superseded: SupersededCheckers,
): TagDetailRow[] {
  const {
    talentMap,
    featMap,
    magicItemMap,
    sphereMap,
    classMap,
    drawbackMap,
    bookMetaMap,
    tagMap,
  } = maps;
  const rows: TagDetailRow[] = [];

  const badges = (entry: any) =>
    buildOrderedTagIds(entry, bookMetaMap, tagMap, { showHidden: true });
  const has = (entry: any) => badges(entry).includes(tagId);

  const sources: {
    entries: Iterable<[string, any]>;
    entryType: TagDetailRow["entryType"];
    href: (entry: any) => string;
    sphereOf: (entry: any) => string | undefined;
    /** Replaces the fallback label of entries that have no sphere. */
    labelOf?: (entry: any) => string;
  }[] = [
    {
      entries: talentMap,
      entryType: "talent",
      href: (t) => `/${system}/${t.sphere}/${t.id}/`,
      sphereOf: (t) => t.sphere,
    },
    {
      entries: featMap,
      entryType: "feat",
      href: (f) => getFeatUrl(f, tagMap),
      sphereOf: (f) => f.sphere,
    },
    {
      entries: magicItemMap,
      entryType: "magic-item",
      href: (m) => getMagicItemUrl(m),
      sphereOf: () => undefined,
      labelOf: (m) => getMagicItemCategoryLabel(m.category),
    },
    {
      entries: sphereMap,
      entryType: "sphere",
      href: (sp) => `/${system}/${sp.id}/`,
      sphereOf: (sp) => sp.id,
    },
    {
      entries: classMap,
      entryType: "class",
      href: (c) => `/${system}/classes/${c.id}/`,
      sphereOf: () => undefined,
    },
    {
      entries: drawbackMap,
      entryType: "drawback",
      href: (d) => `/${system}/casting-traditions/#${d.id}`,
      sphereOf: (d) => d.sphere ?? d.spheres?.[0],
    },
  ];

  for (const { entries, entryType, href, sphereOf, labelOf } of sources) {
    const isSuperseded = superseded[entryType];
    for (const [, entry] of entries) {
      if (entry.system !== system || !has(entry)) continue;
      const sphereId = sphereOf(entry);
      const sphere = sphereIndex.get(systemIdKey(system, sphereId ?? ""));
      rows.push({
        id: entry.id,
        name: entry.name,
        system,
        href: href(entry),
        sphereId,
        entryType,
        sphereName:
          sphere?.name ??
          sphereId ??
          labelOf?.(entry) ??
          FALLBACK_SPHERE_LABEL[entryType],
        sourceBook: entry.sourceBook,
        provenance: classifyEntryProvenance(
          bookMetaMap.get(entry.sourceBook),
          entry.edition,
          entry.system,
          { supersededByPolished: isSuperseded(entry) },
        ),
        tags: entry.tags,
        tier: entry.tier,
        badges: badges(entry).filter((id) => id !== tagId),
      });
    }
  }

  rows.sort((a, b) => a.name.localeCompare(b.name));
  return rows;
}

let cache: Map<string, TagDetail> | null = null;

/**
 * Tag → grouped entry rows for the tag detail pages. Shared by the
 * tags/[tag] page (server-rendered head) and the tags/[tag]/data.json
 * endpoint (client-rendered tail). Memoized — the walk is O(tags × entries).
 */
// fallow-ignore-next-line complexity
export async function buildTagDetails(): Promise<Map<string, TagDetail>> {
  if (cache) return cache;
  const maps = await resolveEntries();
  const allCollEntries = await getCollEntriesMap();
  const sphereIndex = buildSystemIdIndex(maps.sphereMap.values());
  const tagLabels = Object.fromEntries(
    [...maps.tagMap.values()].map((t) => [t.id, t.label || t.id]),
  );

  const superseded = buildSupersededCheckers(maps);

  cache = new Map();
  for (const [, tag] of maps.tagMap) {
    const groups: TagDetailGroup[] = [];
    for (const system of Object.keys(SYSTEMS)) {
      const entries = rowsFor(tag.id, system, maps, sphereIndex, superseded);
      if (entries.length > 0) {
        groups.push({
          systemLabel: resolveSystem(system)?.label ?? system,
          entries,
        });
      }
    }
    cache.set(tag.id, {
      tag,
      groups,
      collEntry: allCollEntries.get(contentEntryKey("tag", undefined, tag.id)),
      bookTitle:
        tag.sourceBook === "__built-in__"
          ? "Built-in"
          : (maps.bookMetaMap.get(tag.sourceBook)?.title ?? tag.sourceBook),
      tagLabels,
    });
  }
  return cache;
}
