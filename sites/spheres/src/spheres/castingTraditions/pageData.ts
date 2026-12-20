import { render } from "astro:content";
import { url } from "@spheres-wiki/core/lib/url";
import type {
  BuilderBodiesPayload,
  BuilderStore,
} from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import {
  serializeBoon,
  serializeDrawback,
  serializeTradition,
} from "@/spheres/castingTraditions/builderSerialization";
import {
  boonDetailPath,
  buildTraditionDetailEntryLists,
  buildTraditionMetadata,
  drawbackDetailPath,
  formatBoonCost,
  resolveEntryRefLinks,
  traditionDetailPath,
} from "@/spheres/castingTraditions/routes";
import { resolveEntryStore } from "@/spheres/entryStore";
import {
  classifyEntryProvenance,
  compactProvenance,
} from "@/spheres/lib/contentPreferences";
import {
  DRAWBACK_PAIRING,
  supersededEntryKey,
  supersededKeysByPolished,
  supersededSphereIdsByPolished,
} from "@/spheres/lib/editionCounterparts";
import {
  canonicalSphereId,
  contentEntryKey,
} from "@/spheres/lib/entryIdentity";
import {
  renderEmbeddedMarkdownBody,
  renderMarkdownFragment,
} from "@/spheres/lib/renderBody";
import type {
  BookMeta,
  BoonEntry,
  DrawbackEntry,
  PowerEdition,
  SphereEntry,
  TagEntry,
  TraditionEntry,
} from "@/spheres/types";

interface BuilderMaps {
  drawbackMap: ReadonlyMap<string, DrawbackEntry>;
  boonMap: ReadonlyMap<string, BoonEntry>;
  traditionMap: ReadonlyMap<string, TraditionEntry>;
  sphereMap: ReadonlyMap<string, SphereEntry>;
  bookMetaMap: Map<string, BookMeta>;
}

type RawCollectionEntry = Parameters<typeof render>[0] & { body?: string };
type RenderedContent = Awaited<ReturnType<typeof render>>["Content"] | null;

function byNameThenId<T extends { name: string; id: string }>(
  a: T,
  b: T,
): number {
  return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

/**
 * `{system}:{id}` keys of the Ultimate drawbacks, boons, and traditions that a
 * Polished rework replaces. Drawbacks scope pairing by kind/canonical sphere
 * (`DRAWBACK_PAIRING.scopeOf`) plus superseded spheres, while boons and
 * traditions pair by canonical id alone — matching detail pages and search.
 */
function buildSupersededSets({
  drawbackMap,
  boonMap,
  traditionMap,
  sphereMap,
  bookMetaMap,
}: Pick<
  BuilderMaps,
  "drawbackMap" | "boonMap" | "traditionMap" | "sphereMap" | "bookMetaMap"
>) {
  const supersededSphereIds = supersededSphereIdsByPolished(
    sphereMap.values(),
    bookMetaMap,
  );
  return {
    supersededDrawbacks: supersededKeysByPolished(
      drawbackMap.values(),
      bookMetaMap,
      DRAWBACK_PAIRING.scopeOf,
      supersededSphereIds,
    ),
    supersededBoons: supersededKeysByPolished(boonMap.values(), bookMetaMap),
    supersededTraditions: supersededKeysByPolished(
      traditionMap.values(),
      bookMetaMap,
    ),
  };
}

export type CastingTraditionCard = {
  id: string;
  name: string;
  href?: string;
  sourceBookTitle: string;
  tagIds: string[];
  Content?: RenderedContent;
  bodyHtml?: string;
  metadata?: Record<string, string>;
  entryLists?: { label: string; items: { name: string; href?: string }[] }[];
  builderActions?: {
    entryId: string;
    kind: "drawback" | "sphere-drawback" | "boon";
  }[];
  system: "power";
  provenance?: string;
};

type CastingTraditionSection = {
  heading: string;
  items: CastingTraditionCard[];
};

export type CastingTraditionPageData = {
  book?: BookMeta;
  bookMetaMap: Map<string, BookMeta>;
  tagMap: Map<string, TagEntry>;
  allPowerDrawbacks: DrawbackEntry[];
  allPowerBoons: BoonEntry[];
  allPowerTraditions: TraditionEntry[];
  standardTraditionCards: CastingTraditionCard[];
  customTraditionCards: CastingTraditionCard[];
  generalDrawbackCards: CastingTraditionCard[];
  sphereDrawbackSections: CastingTraditionSection[];
  boonCards: CastingTraditionCard[];
};

function powerEntries<T extends { system: string }>(entries: Iterable<T>): T[] {
  return [...entries].filter((entry) => entry.system === "power");
}

async function renderBodies(
  entries: Array<DrawbackEntry | BoonEntry>,
  type: "drawback" | "boon",
  collEntries: Map<string, RawCollectionEntry>,
  bookMetaMap: Map<string, BookMeta>,
): Promise<string[]> {
  return Promise.all(
    entries.map(async (entry) => {
      const collEntry = collEntries.get(
        contentEntryKey(type, "power", entry.id),
      );
      const edition =
        entry.edition ?? bookMetaMap.get(entry.sourceBook)?.edition;
      return collEntry?.body
        ? renderMarkdownFragment(collEntry.body, { edition })
        : "";
    }),
  );
}

type RefTarget = { name: string; href: string };

function buildIncompatibles(
  incompatible: string[] | undefined,
  incompatibleRefMap: Map<string, RefTarget>,
) {
  return resolveEntryRefLinks(
    incompatible?.map((id) => ({ id })),
    incompatibleRefMap,
  );
}

async function getRenderedContent(
  type: string,
  entry: { id: string; edition?: PowerEdition; sourceBook: string },
  collEntries: Map<string, RawCollectionEntry>,
  bookMetaMap: Map<string, BookMeta>,
  minHeadingDepth = 4,
): Promise<{ Content: RenderedContent; bodyHtml?: string }> {
  const collEntry = collEntries.get(contentEntryKey(type, "power", entry.id));
  if (!collEntry) return { Content: null };
  const edition = entry.edition ?? bookMetaMap.get(entry.sourceBook)?.edition;
  return renderEmbeddedMarkdownBody(collEntry, render, {
    edition,
    system: "power",
    minHeadingDepth,
    headingIdPrefix: entry.id,
  });
}

export async function getCastingTraditionPageData(): Promise<CastingTraditionPageData> {
  const store = await resolveEntryStore();
  const collEntries = store.rawEntries as Map<string, RawCollectionEntry>;
  const drawbackMap = store.of<DrawbackEntry>("drawback");
  const boonMap = store.of<BoonEntry>("boon");
  const traditionMap = store.of<TraditionEntry>("tradition");
  const sphereMap = store.of<SphereEntry>("sphere");
  const bookMetaMap = store.books as Map<string, BookMeta>;
  const tagMap = store.tags as Map<string, TagEntry>;

  const generalDrawbacks = [...drawbackMap.values()]
    .filter(
      (entry) => entry.drawbackKind === "general" && entry.system === "power",
    )
    .sort(byNameThenId);
  const sphereDrawbacks = [...drawbackMap.values()]
    .filter(
      (entry) => entry.drawbackKind === "sphere" && entry.system === "power",
    )
    .sort(byNameThenId);
  const dualDrawbacks = [...drawbackMap.values()]
    .filter(
      (entry) =>
        entry.drawbackKind === "dual-sphere" && entry.system === "power",
    )
    .sort(byNameThenId);
  const boons = [...boonMap.values()]
    .filter((entry) => entry.system === "power")
    .sort(byNameThenId);
  const standardTraditions = [...traditionMap.values()]
    .filter(
      (entry) => entry.system === "power" && entry.traditionKind === "standard",
    )
    .sort(byNameThenId);
  const customTraditions = [...traditionMap.values()]
    .filter(
      (entry) => entry.system === "power" && entry.traditionKind !== "standard",
    )
    .sort(byNameThenId);
  const allPowerTraditions = [...traditionMap.values()]
    .filter((entry) => entry.system === "power")
    .sort(byNameThenId);
  const allPowerDrawbacks = [...drawbackMap.values()]
    .filter((entry) => entry.system === "power")
    .sort(byNameThenId);
  const allPowerBoons = [...boonMap.values()]
    .filter((entry) => entry.system === "power")
    .sort(byNameThenId);
  const drawbackRefMap = new Map<string, RefTarget>(
    allPowerDrawbacks.map((entry) => [
      entry.id,
      { name: entry.name, href: url(drawbackDetailPath(entry)) },
    ]),
  );
  const boonRefMap = new Map<string, RefTarget>(
    allPowerBoons.map((entry) => [
      entry.id,
      { name: entry.name, href: url(boonDetailPath(entry)) },
    ]),
  );
  const incompatibleRefMap = new Map<string, RefTarget>([
    ...boonRefMap,
    ...drawbackRefMap,
  ]);
  const powerSpheres = powerEntries(sphereMap.values());
  const sphereById = new Map(powerSpheres.map((entry) => [entry.id, entry]));
  const sphereNameMap = new Map(
    powerSpheres.map((entry) => [entry.id, entry.name]),
  );
  const resolveSphereName = (
    sphereId: string | undefined,
    canonical?: string,
  ): string => {
    if (!sphereId) return "Other";
    const sphere = sphereById.get(sphereId);
    const normalized = canonicalSphereId(
      sphere?.id ?? sphereId,
      canonical ?? sphere?.canonicalId,
    );
    return (
      sphereNameMap.get(sphereId) ?? sphereNameMap.get(normalized) ?? normalized
    );
  };
  const sphereDrawbackGroups = (() => {
    const groups = new Map<string, typeof sphereDrawbacks>();
    for (const entry of sphereDrawbacks) {
      const key = resolveSphereName(entry.sphere, entry.canonicalSphere);
      if (!groups.has(key)) groups.set(key, []);
      const group = groups.get(key);
      if (group) group.push(entry);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  })();

  const allDrawbacksForRender = [
    ...generalDrawbacks,
    ...sphereDrawbacks,
    ...dualDrawbacks,
  ];
  const traditionsForRender = [...standardTraditions, ...customTraditions];
  const [drawbackContents, boonContents, traditionContents] = await Promise.all(
    [
      Promise.all(
        allDrawbacksForRender.map((entry) =>
          getRenderedContent(
            "drawback",
            entry,
            collEntries,
            bookMetaMap,
            entry.drawbackKind === "general" ? 4 : 5,
          ),
        ),
      ),
      Promise.all(
        boons.map((entry) =>
          getRenderedContent("boon", entry, collEntries, bookMetaMap, 4),
        ),
      ),
      Promise.all(
        traditionsForRender.map((entry) =>
          getRenderedContent("tradition", entry, collEntries, bookMetaMap, 4),
        ),
      ),
    ],
  );
  const drawbackContentMap = new Map(
    allDrawbacksForRender.map((entry, index) => [
      entry.id,
      drawbackContents[index],
    ]),
  );
  const boonContentMap = new Map(
    boons.map((entry, index) => [entry.id, boonContents[index]]),
  );
  const traditionContentMap = new Map(
    traditionsForRender.map((entry, index) => [
      entry.id,
      traditionContents[index],
    ]),
  );
  const sourceTitle = (sourceBook: string) =>
    bookMetaMap.get(sourceBook)?.title ?? sourceBook;
  const { supersededDrawbacks, supersededBoons, supersededTraditions } =
    buildSupersededSets({
      drawbackMap,
      boonMap,
      traditionMap,
      sphereMap,
      bookMetaMap,
    });
  const entryProvenance = (
    entry: {
      id: string;
      sourceBook: string;
      edition?: PowerEdition;
      system: string;
    },
    superseded: ReadonlySet<string>,
  ) =>
    compactProvenance(
      classifyEntryProvenance(
        bookMetaMap.get(entry.sourceBook),
        entry.edition,
        entry.system,
        { supersededByPolished: superseded.has(supersededEntryKey(entry)) },
      ),
    );

  const standardTraditionCards: CastingTraditionCard[] = standardTraditions.map(
    (tradition) => ({
      id: tradition.id,
      name: tradition.name,
      href: url(traditionDetailPath(tradition)),
      sourceBookTitle: sourceTitle(tradition.sourceBook),
      tagIds: tradition.tags ?? [],
      Content: traditionContentMap.get(tradition.id)?.Content,
      bodyHtml: traditionContentMap.get(tradition.id)?.bodyHtml,
      metadata: buildTraditionMetadata(tradition, true),
      entryLists: buildTraditionDetailEntryLists(
        tradition,
        drawbackRefMap,
        boonRefMap,
      ),
      system: "power",
      provenance: entryProvenance(tradition, supersededTraditions),
    }),
  );
  const customTraditionCards: CastingTraditionCard[] = customTraditions.map(
    (tradition) => ({
      id: tradition.id,
      name: tradition.name,
      href: url(traditionDetailPath(tradition)),
      sourceBookTitle: sourceTitle(tradition.sourceBook),
      tagIds: tradition.tags ?? [],
      Content: traditionContentMap.get(tradition.id)?.Content,
      bodyHtml: traditionContentMap.get(tradition.id)?.bodyHtml,
      metadata: buildTraditionMetadata(tradition),
      entryLists: buildTraditionDetailEntryLists(
        tradition,
        drawbackRefMap,
        boonRefMap,
      ),
      system: "power",
      provenance: entryProvenance(tradition, supersededTraditions),
    }),
  );
  const drawbackCard = (
    entry: DrawbackEntry,
    kind: "drawback" | "sphere-drawback",
    metadata: Record<string, string> = {},
  ): CastingTraditionCard => ({
    id: entry.id,
    name: entry.name,
    href: url(drawbackDetailPath(entry)),
    sourceBookTitle: sourceTitle(entry.sourceBook),
    tagIds: entry.tags ?? [],
    Content: drawbackContentMap.get(entry.id)?.Content,
    bodyHtml: drawbackContentMap.get(entry.id)?.bodyHtml,
    metadata,
    entryLists: entry.incompatible?.length
      ? [
          {
            label: "Incompatible",
            items: buildIncompatibles(entry.incompatible, incompatibleRefMap),
          },
        ]
      : [],
    builderActions: [{ entryId: entry.id, kind }],
    system: "power",
    provenance: entryProvenance(entry, supersededDrawbacks),
  });
  const generalDrawbackCards = generalDrawbacks.map((entry) =>
    drawbackCard(entry, "drawback", {
      ...(entry.buyoff ? { Buyoff: entry.buyoff } : {}),
      ...(entry.repeat?.max && entry.repeat.max > 1
        ? { "Max Repeat": String(entry.repeat.max) }
        : {}),
    }),
  );
  const sphereDrawbackSections: CastingTraditionSection[] = [
    ...sphereDrawbackGroups.map(([sphereName, items]) => ({
      heading: sphereName,
      items: items.map((entry) =>
        drawbackCard(entry, "sphere-drawback", {
          ...(entry.buyoff ? { Buyoff: entry.buyoff } : {}),
        }),
      ),
    })),
    ...(dualDrawbacks.length > 0
      ? [
          {
            heading: "Dual-Sphere Drawbacks",
            items: dualDrawbacks.map((entry) =>
              drawbackCard(entry, "sphere-drawback", {
                Spheres: (entry.spheres ?? [])
                  .map((id) => resolveSphereName(id))
                  .join(", "),
              }),
            ),
          },
        ]
      : []),
  ];
  const boonCards: CastingTraditionCard[] = boons.map((entry) => ({
    id: entry.id,
    name: entry.name,
    href: url(boonDetailPath(entry)),
    sourceBookTitle: sourceTitle(entry.sourceBook),
    tagIds: entry.tags ?? [],
    Content: boonContentMap.get(entry.id)?.Content,
    bodyHtml: boonContentMap.get(entry.id)?.bodyHtml,
    metadata: {
      "Boon Cost": formatBoonCost(entry.boonCost),
    },
    builderActions: [{ entryId: entry.id, kind: "boon" as const }],
    system: "power",
    provenance: entryProvenance(entry, supersededBoons),
  }));

  return {
    book: bookMetaMap.get("ultimate-spheres-of-power"),
    bookMetaMap,
    tagMap,
    allPowerDrawbacks,
    allPowerBoons,
    allPowerTraditions,
    standardTraditionCards,
    customTraditionCards,
    generalDrawbackCards,
    sphereDrawbackSections,
    boonCards,
  };
}

interface BuiltBuilderArtifacts {
  store: BuilderStore;
  bodies: BuilderBodiesPayload;
}

let cachedBuilderArtifacts: Promise<BuiltBuilderArtifacts> | null = null;

async function buildCastingTraditionBuilderArtifacts(
  maps: BuilderMaps,
  collEntries: Map<string, RawCollectionEntry>,
): Promise<BuiltBuilderArtifacts> {
  const drawbacks = powerEntries(maps.drawbackMap.values());
  const boons = powerEntries(maps.boonMap.values()).sort(byNameThenId);
  const traditions = powerEntries(maps.traditionMap.values()).sort(
    byNameThenId,
  );
  const sphereById = new Map(
    powerEntries(maps.sphereMap.values()).map((entry) => [entry.id, entry]),
  );
  const allDrawbacks = drawbacks
    .filter(
      (entry) =>
        entry.drawbackKind === "general" ||
        entry.drawbackKind === "sphere" ||
        entry.drawbackKind === "dual-sphere",
    )
    .sort(byNameThenId);
  const { supersededDrawbacks, supersededBoons, supersededTraditions } =
    buildSupersededSets(maps);
  const [drawbackBodies, boonBodies] = await Promise.all([
    renderBodies(allDrawbacks, "drawback", collEntries, maps.bookMetaMap),
    renderBodies(boons, "boon", collEntries, maps.bookMetaMap),
  ]);

  const drawbackBodyMap: Record<string, string> = {};
  const serializedDrawbacks = allDrawbacks.map((entry, index) => {
    const html = drawbackBodies[index] ?? "";
    if (html) drawbackBodyMap[entry.id] = html;
    return serializeDrawback(
      entry,
      html,
      maps.bookMetaMap,
      sphereById,
      supersededDrawbacks.has(supersededEntryKey(entry)),
    );
  });

  const boonBodyMap: Record<string, string> = {};
  const serializedBoons = boons.map((entry, index) => {
    const html = boonBodies[index] ?? "";
    if (html) boonBodyMap[entry.id] = html;
    return serializeBoon(
      entry,
      html,
      maps.bookMetaMap,
      supersededBoons.has(supersededEntryKey(entry)),
    );
  });

  return {
    store: {
      drawbacks: serializedDrawbacks,
      boons: serializedBoons,
      traditions: traditions.map((entry) =>
        serializeTradition(
          entry,
          maps.bookMetaMap,
          supersededTraditions.has(supersededEntryKey(entry)),
        ),
      ),
    },
    bodies: {
      drawbacks: drawbackBodyMap,
      boons: boonBodyMap,
    },
  };
}

function getBuilderArtifactsFromContent(): Promise<BuiltBuilderArtifacts> {
  if (!cachedBuilderArtifacts) {
    cachedBuilderArtifacts = (async () => {
      const store = await resolveEntryStore();
      const maps: BuilderMaps = {
        drawbackMap: store.of<DrawbackEntry>("drawback"),
        boonMap: store.of<BoonEntry>("boon"),
        traditionMap: store.of<TraditionEntry>("tradition"),
        sphereMap: store.of<SphereEntry>("sphere"),
        bookMetaMap: store.books as Map<string, BookMeta>,
      };
      return buildCastingTraditionBuilderArtifacts(
        maps,
        store.rawEntries as Map<string, RawCollectionEntry>,
      );
    })();
  }
  return cachedBuilderArtifacts;
}

export async function buildCastingTraditionBuilderStoreFromContent(): Promise<BuilderStore> {
  return (await getBuilderArtifactsFromContent()).store;
}

export async function buildCastingTraditionBuilderBodiesFromContent(): Promise<BuilderBodiesPayload> {
  return (await getBuilderArtifactsFromContent()).bodies;
}
