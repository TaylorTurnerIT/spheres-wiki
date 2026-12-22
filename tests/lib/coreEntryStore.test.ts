import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createEntryLinkIndex } from "@spheres-wiki/core/content/entryLinkIndex";
import {
  buildCoreEntryStore,
  resolveCoreEntryStore,
} from "@spheres-wiki/core/content/entryStore";
import {
  composeWikiPlugins,
  getPluginAutoTags,
  getRegisteredEntryTypes,
  inferEntryFromPath,
} from "@spheres-wiki/core/content/pluginRegistry";
import { createWikiLoader } from "@spheres-wiki/core/content/wikiLoader";
import {
  createCoreBaseFields,
  type RawCollectionEntry,
  type WikiPlugin,
} from "@spheres-wiki/core/contracts/entryPlugin";
import { toScopedEntryKey } from "@spheres-wiki/core/lib/entryKey";
import { createCorePlugin } from "@spheres-wiki/core/plugins/corePlugin";
import { createPf1ePlugin } from "@spheres-wiki/pf1e/plugins/pf1ePlugin";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { buildSpheresEntryStore } from "@/spheres/entryStore";
import { assignSystemUniqueIds } from "@/spheres/lib/entryIdentity";
import { SPHERES_ENTRY_TYPES } from "@/spheres/wikiPlugins";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function createCustomKineticistPlugin(): WikiPlugin {
  return {
    name: "kineticist-demo",
    entryTypes: [
      {
        type: "wild-talent",
        schema: z.object({
          type: z.literal("wild-talent"),
          ...createCoreBaseFields(),
          element: z.string(),
        }),
        pathPriority: 20,
        inferFromPath(parts) {
          if (parts.length === 3 && parts[0] === "elements") {
            return { type: "wild-talent", element: parts[1], id: parts[2] };
          }
          return null;
        },
        urlOf(entry) {
          if (
            typeof entry.system !== "string" ||
            typeof entry.element !== "string" ||
            typeof entry.id !== "string"
          ) {
            return null;
          }
          return `/${entry.system}/${entry.element}/${entry.id}/`;
        },
      },
    ],
  };
}

describe("CoreEntryStore & WikiPlugin engine (Gate 4B)", () => {
  it("composes standalone core + custom plugins with zero Spheres or PF1e coupling", () => {
    const registry = composeWikiPlugins([
      createCorePlugin(),
      createCustomKineticistPlugin(),
    ]);
    const knownSystems = new Set(["kineticist"]);

    expect(
      inferEntryFromPath(
        registry,
        "kineticist/elements/fire/blue-flame.md",
        knownSystems,
      ),
    ).toEqual({
      type: "wild-talent",
      element: "fire",
      id: "blue-flame",
      system: "kineticist",
    });

    const store = buildCoreEntryStore({
      registry,
      knownSystems,
      routableSystems: knownSystems,
      books: [
        {
          slug: "occult-adventures",
          publishedDate: "2015-07-29",
          entries: [
            {
              type: "wild-talent",
              id: "blue-flame",
              name: "Blue Flame Blast",
              system: "kineticist",
              sourceBook: "occult-adventures",
              tags: [],
              element: "fire",
            } as any,
          ],
        },
        {
          slug: "errata-2018",
          publishedDate: "2018-01-01",
          entries: [
            {
              type: "wild-talent",
              id: "blue-flame-errata",
              modifies: "blue-flame",
              name: "Blue Flame Blast (Revised)",
              system: "kineticist",
              sourceBook: "errata-2018",
              tags: ["composite"],
            } as any,
          ],
        },
      ],
    });

    expect(store.hasType("wild-talent")).toBe(true);
    expect(store.types()).toContain("wild-talent");
    const entry = store.get<any>("wild-talent", "kineticist", "blue-flame");
    expect(entry?.name).toBe("Blue Flame Blast (Revised)");
    expect(entry?.sourceBook).toBe("occult-adventures");
    expect(store.sourceBookOf("wild-talent", "kineticist", "blue-flame")).toBe(
      "occult-adventures",
    );
    expect(
      store.patchBooksOf("wild-talent", "kineticist", "blue-flame"),
    ).toEqual(["errata-2018"]);
    expect(store.urlOf(entry)).toBe("/kineticist/fire/blue-flame/");
    expect([...store.values("wild-talent")]).toHaveLength(1);
  });

  it("rejects duplicate entry types across composed plugins", () => {
    expect(() =>
      composeWikiPlugins([createCorePlugin(), createCorePlugin()]),
    ).toThrow(/Duplicate entry type "tag"/);
  });

  it("builds a synchronous link index that skips staged books and staged systems", () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "core-link-index-"));
    tempDirs.push(root);

    mkdirSync(path.join(root, "public-book/kineticist/elements/fire"), {
      recursive: true,
    });
    mkdirSync(path.join(root, "staged-book/kineticist/elements/water"), {
      recursive: true,
    });
    mkdirSync(path.join(root, "public-book/mythic/elements/air"), {
      recursive: true,
    });

    writeFileSync(
      path.join(root, "public-book/_book.yaml"),
      'title: Public Book\npublisher: Paizo\npublishedDate: "2020-01-01"\n',
    );
    writeFileSync(
      path.join(root, "staged-book/_book.yaml"),
      'title: Staged Book\npublisher: Paizo\npublishedDate: "2020-01-01"\nstaged: true\n',
    );
    writeFileSync(
      path.join(root, "public-book/kineticist/elements/fire/fan-of-flames.md"),
      "---\nid: fan-of-flames\nname: Fan of Flames\n---\nBody.\n",
    );
    writeFileSync(
      path.join(root, "staged-book/kineticist/elements/water/tidal-wave.md"),
      "---\nid: tidal-wave\nname: Tidal Wave\n---\nBody.\n",
    );
    writeFileSync(
      path.join(root, "public-book/mythic/elements/air/mythic-gust.md"),
      "---\nid: mythic-gust\nname: Mythic Gust\n---\nBody.\n",
    );

    const registry = composeWikiPlugins([
      createCorePlugin(),
      createCustomKineticistPlugin(),
    ]);
    const index = createEntryLinkIndex({
      contentDir: root,
      registry,
      knownSystems: new Set(["kineticist", "mythic"]),
      routableSystems: new Set(["kineticist"]),
      stagedSystems: new Set(["mythic"]),
    });

    expect(index.getEntryUrl("wild-talent", "fan-of-flames")).toBe(
      "/kineticist/fire/fan-of-flames/",
    );
    expect(index.getEntryUrlByName("wild-talent", "Fan of Flames")).toBe(
      "/kineticist/fire/fan-of-flames/",
    );
    expect(index.getEntryUrl("wild-talent", "tidal-wave")).toBeNull();
    expect(index.getEntryUrl("wild-talent", "mythic-gust")).toBeNull();
  });

  it("supports spheres plugin post-resolve sphere tag injection on buildSpheresEntryStore", () => {
    const store = buildSpheresEntryStore([
      {
        slug: "ultimate-spheres-of-power",
        publishedDate: "2020-02-01",
        edition: "ultimate",
        entries: [
          {
            type: "sphere",
            id: "alteration",
            name: "Alteration",
            system: "power",
            sourceBook: "ultimate-spheres-of-power",
            tags: [],
            icon: "alteration",
          } as any,
        ],
      },
    ]);

    expect(store.tags.get("alteration-sphere")?.label).toBe("Alteration");
    const sphere = store.get("sphere", "power", "alteration");
    expect(sphere ? store.urlOf(sphere) : null).toBe("/power/alteration/");
  });

  it("applies errata patches and preserves tag-derived feat URLs in createEntryLinkIndex", () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "core-link-errata-"));
    tempDirs.push(root);

    mkdirSync(path.join(root, "core-book/power/tags"), { recursive: true });
    mkdirSync(path.join(root, "core-book/power/feats"), { recursive: true });
    mkdirSync(path.join(root, "errata-book/power/feats"), { recursive: true });

    writeFileSync(
      path.join(root, "core-book/_book.yaml"),
      'title: Core Book\npublisher: DDS\npublishedDate: "2020-01-01"\n',
    );
    writeFileSync(
      path.join(root, "errata-book/_book.yaml"),
      'title: Errata Book\npublisher: DDS\npublishedDate: "2021-01-01"\n',
    );
    writeFileSync(
      path.join(root, "core-book/power/tags/combat.md"),
      "---\nid: combat\nlabel: Combat\npriority: 10\ndescription: Combat feat.\nfeatCategory: true\n---\n",
    );
    writeFileSync(
      path.join(root, "core-book/power/feats/power-attack.md"),
      '---\nid: power-attack\nname: Power Attack\ntags: ["combat"]\n---\nBase body.\n',
    );
    writeFileSync(
      path.join(root, "errata-book/power/feats/power-attack-fix.md"),
      "---\nid: power-attack-fix\nmodifies: power-attack\nname: Power Attack (Revised)\n---\nPatched body.\n",
    );

    const registry = composeWikiPlugins([
      createCorePlugin(),
      createPf1ePlugin(),
    ]);
    const index = createEntryLinkIndex({
      contentDir: root,
      registry,
      knownSystems: new Set(["power"]),
      routableSystems: new Set(["power"]),
      stagedSystems: new Set(),
    });

    expect(index.getEntryUrl("feat", "power-attack", "/", "power")).toBe(
      "/power/feats/combat/power-attack/",
    );
    expect(
      index.getEntryUrlByName("feat", "Power Attack (Revised)", "/", "power"),
    ).toBe("/power/feats/combat/power-attack/");

    const boundStore = buildCoreEntryStore({
      registry,
      knownSystems: new Set(["power"]),
      routableSystems: new Set(["power"]),
      books: [
        {
          slug: "core-book",
          publishedDate: "2020-01-01",
          entries: [
            {
              type: "feat",
              id: "bound-feat",
              name: "Bound Feat",
              system: "power",
              sourceBook: "core-book",
              tags: [],
            },
          ],
        },
      ],
    });
    index.bindStore(boundStore);
    expect(index.getEntryUrl("feat", "bound-feat", "/", "power")).toBe(
      "/power/feats/general/bound-feat/",
    );
    expect(index.getEntryUrl("feat", "power-attack", "/", "power")).toBeNull();
  });

  it("updates store.rawEntries data, body, and digest when errata patches apply", async () => {
    const registry = composeWikiPlugins([
      createCorePlugin(),
      createCustomKineticistPlugin(),
    ]);
    const rawMap = new Map<string, RawCollectionEntry[]>([
      [
        "base-book",
        [
          {
            id: "kineticist/elements/fire/blue-flame.md",
            collection: "base-book",
            body: "Original body.",
            digest: "d-base",
            rendered: { html: "<p>Original body.</p>" },
            data: { name: "Blue Flame", element: "fire" },
          } as RawCollectionEntry,
        ],
      ],
      [
        "patch-book",
        [
          {
            id: "kineticist/elements/fire/blue-flame-patch.md",
            collection: "patch-book",
            body: "Revised body.",
            digest: "d-patch",
            data: { name: "Blue Flame (Revised)", modifies: "blue-flame" },
          },
        ],
      ],
    ]);

    const store = await resolveCoreEntryStore({
      registry,
      bookMetaModules: {
        "/src/content/base-book/_book.yaml": {
          default: {
            title: "Base Book",
            publisher: "Paizo",
            publishedDate: "2020-01-01",
          },
        },
        "/src/content/patch-book/_book.yaml": {
          default: {
            title: "Patch Book",
            publisher: "Paizo",
            publishedDate: "2021-01-01",
          },
        },
      },
      markdownPaths: [
        "/src/content/base-book/kineticist/elements/fire/blue-flame.md",
        "/src/content/patch-book/kineticist/elements/fire/blue-flame-patch.md",
      ],
      getCollection: async (slug) => rawMap.get(slug) ?? [],
      knownSystems: new Set(["kineticist"]),
      routableSystems: new Set(["kineticist"]),
      stagedSystems: new Set(),
    });

    const raw = store.rawEntryOf("wild-talent", "kineticist", "blue-flame");
    expect(raw?.collection).toBe("base-book");
    expect(raw?.body).toBe("Revised body.");
    expect(raw?.digest).toBe("d-base|d-patch");
    expect(
      (raw as Record<string, unknown> | undefined)?.rendered,
    ).toBeUndefined();
    expect(raw?.data.name).toBe("Blue Flame (Revised)");
    expect(raw?.data.sourceBook).toBe("base-book");
    expect(raw?.data.modifies).toBeUndefined();
    expect(
      store.of("wild-talent").get(toScopedEntryKey("kineticist", "blue-flame"))
        ?.name,
    ).toBe("Blue Flame (Revised)");

    const renderedPatchStore = await resolveCoreEntryStore({
      registry,
      bookMetaModules: {
        "/src/content/base-book/_book.yaml": {
          default: {
            title: "Base Book",
            publisher: "Paizo",
            publishedDate: "2020-01-01",
          },
        },
        "/src/content/patch-book/_book.yaml": {
          default: {
            title: "Patch Book",
            publisher: "Paizo",
            publishedDate: "2021-01-01",
          },
        },
      },
      markdownPaths: [
        "/src/content/base-book/kineticist/elements/fire/blue-flame.md",
        "/src/content/patch-book/kineticist/elements/fire/blue-flame-patch.md",
      ],
      getCollection: async (slug) =>
        slug === "patch-book"
          ? [
              {
                id: "kineticist/elements/fire/blue-flame-patch.md",
                collection: "patch-book",
                body: "Revised body.",
                digest: "d-patch",
                rendered: { html: "<p>Revised body.</p>" },
                data: { name: "Blue Flame (Revised)", modifies: "blue-flame" },
              } as RawCollectionEntry,
            ]
          : (rawMap.get(slug) ?? []),
      knownSystems: new Set(["kineticist"]),
      routableSystems: new Set(["kineticist"]),
      stagedSystems: new Set(),
    });
    const rawWithRendered = renderedPatchStore.rawEntryOf(
      "wild-talent",
      "kineticist",
      "blue-flame",
    ) as Record<string, unknown> | undefined;
    expect(rawWithRendered?.rendered).toEqual({
      html: "<p>Revised body.</p>",
    });
  });

  it("fails fast on conflicting plugin extensions, duplicate editionPolicy, and unregistered targets", () => {
    expect(() =>
      composeWikiPlugins([
        {
          ...createCorePlugin(),
          baseFieldExtensions: { edition: z.string().optional() },
        },
        {
          name: "other",
          entryTypes: [],
          baseFieldExtensions: { edition: z.string().optional() },
        },
      ]),
    ).toThrow(/Duplicate base field extension "edition"/);

    expect(() =>
      composeWikiPlugins([
        createCorePlugin(),
        {
          name: "ext-a",
          entryTypes: [],
          schemaExtensions: { article: { extra: z.string().optional() } },
        },
        {
          name: "ext-b",
          entryTypes: [],
          schemaExtensions: { article: { extra: z.number().optional() } },
        },
      ]),
    ).toThrow(/Duplicate schema extension for "article" "extra"/);

    const fakePolicy = {
      compareRecords: () => 0,
      effectiveEdition: () => undefined,
      relatedPredicates: () => [],
    };
    expect(() =>
      composeWikiPlugins([
        { ...createCorePlugin(), editionPolicy: fakePolicy },
        { name: "policy-b", entryTypes: [], editionPolicy: fakePolicy },
      ]),
    ).toThrow(/Duplicate editionPolicy/);

    expect(() =>
      composeWikiPlugins([
        createCorePlugin(),
        {
          name: "bad-ext",
          entryTypes: [],
          schemaExtensions: { nonexistent: { x: z.string().optional() } },
        },
      ]),
    ).toThrow(/unregistered entry type "nonexistent"/);
  });

  it("derives SPHERES_ENTRY_TYPES from registry and wires autoTags", () => {
    expect(SPHERES_ENTRY_TYPES).toContain("talent");
    expect(SPHERES_ENTRY_TYPES).toContain("drawback");
    expect(SPHERES_ENTRY_TYPES).toContain("archetype");
    const registry = composeWikiPlugins([
      createCorePlugin(),
      createPf1ePlugin(),
    ]);
    expect(getRegisteredEntryTypes(registry)).toContain("magic-item");
    expect(
      getPluginAutoTags(registry, {
        type: "feat",
        hasPrerequisites: true,
        dualSphere: "dark",
      }),
    ).toEqual(["feat", "has-prerequisites", "dual-sphere"]);
  });

  it("skips re-rendering entries that already have rendered content in wikiLoader and passes fileURL on fallback", async () => {
    const renderMarkdown = vi.fn(async (md: string) => ({
      html: `<p>${md}</p>`,
      metadata: { imagePaths: ["/img.png"] },
    }));
    const entries: Array<{
      id: string;
      data: Record<string, unknown>;
      body: string;
      filePath: string;
      rendered?: { html: string; metadata?: { imagePaths?: string[] } };
    }> = [
      {
        id: "already-rendered",
        data: {},
        body: "Hello",
        filePath: "/repo/sites/spheres/src/content/book/a.md",
        rendered: { html: "<p>Cached</p>" },
      },
      {
        id: "warm-cache-stale",
        data: {},
        body: "Warm",
        filePath: "/repo/sites/spheres/src/content/book/c.md",
        rendered: { html: "<p>Stale</p>" },
      },
      {
        id: "needs-render",
        data: {},
        body: "World",
        filePath: "/repo/sites/spheres/src/content/book/b.md",
      },
    ];
    const storeMap = new Map(entries.map((e) => [e.id, e]));

    const loader = createWikiLoader({
      slug: "book",
      normalize: (raw) => raw,
      baseLoader: {
        name: "mock-glob",
        load: async (ctx: {
          parseData: (args: {
            id: string;
            filePath?: string;
            data: Record<string, unknown>;
          }) => Promise<Record<string, unknown>>;
        }) => {
          await ctx.parseData({
            id: "already-rendered",
            filePath: "/repo/sites/spheres/src/content/book/a.md",
            data: {},
          });
          await ctx.parseData({
            id: "needs-render",
            filePath: "/repo/sites/spheres/src/content/book/b.md",
            data: {},
          });
        },
      },
    });

    await loader.load({
      store: {
        values: () => storeMap.values(),
        set: (entry) => {
          storeMap.set(entry.id, entry);
          return true;
        },
      },
      parseData: async (args) => args.data,
      renderMarkdown,
    });

    expect(renderMarkdown).toHaveBeenCalledTimes(2);
    expect(renderMarkdown.mock.calls.map((c) => c[0])).toEqual([
      "Warm",
      "World",
    ]);
    expect(renderMarkdown.mock.calls[0]?.[1]?.fileURL?.pathname).toContain(
      "book/c.md",
    );
    expect(renderMarkdown.mock.calls[1]?.[1]?.fileURL?.pathname).toContain(
      "book/b.md",
    );
    expect(storeMap.get("already-rendered")?.rendered?.html).toBe(
      "<p>Cached</p>",
    );
    expect(storeMap.get("warm-cache-stale")?.rendered?.html).toBe(
      "<p>Warm</p>",
    );
    expect(storeMap.get("needs-render")?.rendered?.html).toBe("<p>World</p>");
  });

  it("rewrites missing collision relationship fields on drawback, tradition, and archetype", () => {
    const assigned = assignSystemUniqueIds([
      {
        sourceBook: "base",
        sourceBookTitle: "Base Book",
        publishedDate: "2020-01-01",
        sourceIndex: 0,
        entry: { type: "sphere", id: "dark", system: "power" } as any,
      },
      {
        sourceBook: "late",
        sourceBookTitle: "Late Book",
        publishedDate: "2022-01-01",
        sourceIndex: 0,
        entry: { type: "sphere", id: "dark", system: "power" } as any,
      },
      {
        sourceBook: "base",
        sourceBookTitle: "Base Book",
        publishedDate: "2020-01-01",
        sourceIndex: 1,
        entry: { type: "feat", id: "strike", system: "power" } as any,
      },
      {
        sourceBook: "late",
        sourceBookTitle: "Late Book",
        publishedDate: "2022-01-01",
        sourceIndex: 1,
        entry: { type: "feat", id: "strike", system: "power" } as any,
      },
      {
        sourceBook: "base",
        sourceBookTitle: "Base Book",
        publishedDate: "2020-01-01",
        sourceIndex: 2,
        entry: { type: "class-trait", id: "rage", system: "power" } as any,
      },
      {
        sourceBook: "late",
        sourceBookTitle: "Late Book",
        publishedDate: "2022-01-01",
        sourceIndex: 2,
        entry: { type: "class-trait", id: "rage", system: "power" } as any,
      },
      {
        sourceBook: "base",
        sourceBookTitle: "Base Book",
        publishedDate: "2020-01-01",
        sourceIndex: 3,
        entry: { type: "class", id: "mage", system: "power" } as any,
      },
      {
        sourceBook: "late",
        sourceBookTitle: "Late Book",
        publishedDate: "2022-01-01",
        sourceIndex: 3,
        entry: { type: "class", id: "mage", system: "power" } as any,
      },
      {
        sourceBook: "base",
        sourceBookTitle: "Base Book",
        publishedDate: "2020-01-01",
        sourceIndex: 4,
        entry: { type: "archetype", id: "knight", system: "power" } as any,
      },
      {
        sourceBook: "late",
        sourceBookTitle: "Late Book",
        publishedDate: "2022-01-01",
        sourceIndex: 4,
        entry: {
          type: "archetype",
          id: "knight",
          system: "power",
          spheres: ["dark"],
          compatibleWith: ["knight"],
          associatedTraits: ["rage"],
          associatedFeats: ["strike"],
        } as any,
      },
      {
        sourceBook: "base",
        sourceBookTitle: "Base Book",
        publishedDate: "2020-01-01",
        sourceIndex: 5,
        entry: { type: "tradition", id: "wizardry", system: "power" } as any,
      },
      {
        sourceBook: "late",
        sourceBookTitle: "Late Book",
        publishedDate: "2022-01-01",
        sourceIndex: 5,
        entry: {
          type: "tradition",
          id: "wizardry",
          system: "power",
          parentTradition: "wizardry",
          classes: ["mage"],
        } as any,
      },
      {
        sourceBook: "late",
        sourceBookTitle: "Late Book",
        publishedDate: "2022-01-01",
        sourceIndex: 6,
        entry: {
          type: "drawback",
          id: "shadowed",
          system: "power",
          spheres: ["dark"],
          grants: [{ id: "strike", kind: "feat" }],
        } as any,
      },
    ]);

    const lateArchetype = assigned.find(
      (r) => r.entry.type === "archetype" && r.sourceBook === "late",
    )?.entry as Record<string, unknown>;
    expect(lateArchetype.spheres).toEqual(["dark-lb"]);
    expect(lateArchetype.canonicalSpheres).toEqual(["dark"]);
    expect(lateArchetype.compatibleWith).toEqual(["knight-lb"]);
    expect(lateArchetype.associatedTraits).toEqual(["rage-lb"]);
    expect(lateArchetype.associatedFeats).toEqual(["strike-lb"]);

    const lateTradition = assigned.find(
      (r) => r.entry.type === "tradition" && r.sourceBook === "late",
    )?.entry as Record<string, unknown>;
    expect(lateTradition.parentTradition).toBe("wizardry-lb");
    expect(lateTradition.canonicalParentTradition).toBe("wizardry");
    expect(lateTradition.classes).toEqual(["mage-lb"]);
    expect(lateTradition.canonicalClasses).toEqual(["mage"]);

    const lateDrawback = assigned.find(
      (r) => r.entry.type === "drawback" && r.sourceBook === "late",
    )?.entry as Record<string, unknown>;
    expect(lateDrawback.spheres).toEqual(["dark-lb"]);
    expect(lateDrawback.canonicalSpheres).toEqual(["dark"]);
    expect(lateDrawback.grants).toEqual([{ id: "strike-lb", kind: "feat" }]);
  });

  it("resolves canonical article overrides for both system-scoped and systemless articles", () => {
    const plugin = createCorePlugin({
      canonicalArticleRoutes: {
        about: "/about/",
        "power/casting-traditions": "/power/casting-traditions/",
      },
    });
    const articleType = plugin.entryTypes.find((t) => t.type === "article");
    expect(articleType?.urlOf({ id: "about" })).toBe("/about/");
    expect(articleType?.urlOf({ id: "unmapped" })).toBe("/articles/unmapped/");
    expect(
      articleType?.urlOf({ system: "power", id: "casting-traditions" }),
    ).toBe("/power/casting-traditions/");
    expect(articleType?.urlOf({ system: "power", id: "wild-magic" })).toBe(
      "/power/articles/wild-magic/",
    );
  });
});
