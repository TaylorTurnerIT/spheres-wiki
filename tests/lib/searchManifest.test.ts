import { decodeQuickManifestEntries } from "@spheres-wiki/core/lib/headerSearchClient";
import {
  encodeCompactSearchManifest,
  encodeQuickManifestEntries,
  type ManifestEntry,
} from "@spheres-wiki/core/lib/searchManifest";
import {
  decodeCompactSearchManifest,
  decodeCompactSearchManifestChunked,
  isCompactSearchManifest,
  slugifyManifestTitle,
} from "@spheres-wiki/core/lib/searchManifestDecoder";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as getSearchDataJson } from "../../sites/spheres/src/pages/search/data.json";
import * as entryStore from "../../sites/spheres/src/spheres/entryStore";
import { buildSearchManifest } from "../../sites/spheres/src/spheres/lib/searchManifest";
import type {
  ArticleEntry,
  BookMeta,
} from "../../sites/spheres/src/spheres/types";

const powerBook: BookMeta = {
  slug: "ultimate-spheres-of-power",
  title: "Ultimate Spheres of Power",
  publisher: "Drop Dead Studios",
  publishedDate: "2020-01-01",
};

function makeArticle(id: string, name: string, system?: string): ArticleEntry {
  return {
    type: "article",
    id,
    name,
    system,
    sourceBook: powerBook.slug,
    tags: [],
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("buildSearchManifest article URLs", () => {
  it("uses canonical routes for authored power articles and generic routes for other articles", async () => {
    vi.stubEnv("BASE_URL", "/");

    const articles: ArticleEntry[] = [
      makeArticle("casting-traditions", "Casting Traditions", "power"),
      makeArticle("using-spheres-of-power", "Using Spheres of Power", "power"),
      makeArticle(
        "how-to-build-spherecaster",
        "How to Build a Spherecaster",
        "power",
      ),
      makeArticle("wild-magic", "Wild Magic", "power"),
      makeArticle("glossary", "Glossary"),
    ];

    const store = entryStore.buildSpheresEntryStore(
      [
        {
          slug: powerBook.slug,
          publishedDate: powerBook.publishedDate,
          sourceBookTitle: powerBook.title,
          entries: articles,
        },
      ],
      { bookMetaMap: new Map([[powerBook.slug, powerBook]]) },
    );
    vi.spyOn(entryStore, "resolveEntryStore").mockResolvedValue(store);

    const manifest = await buildSearchManifest();
    const urlsByTitle = new Map(
      manifest.map((entry) => [entry.title, entry.url]),
    );

    expect(urlsByTitle.get("Casting Traditions")).toBe(
      "/power/casting-traditions/",
    );
    expect(urlsByTitle.get("Using Spheres of Power")).toBe(
      "/power/using-spheres-of-power/",
    );
    expect(urlsByTitle.get("How to Build a Spherecaster")).toBe(
      "/power/how-to-build-spherecaster/",
    );
    expect(urlsByTitle.get("Wild Magic")).toBe("/power/articles/wild-magic/");
    expect(urlsByTitle.get("Glossary")).toBe("/articles/glossary/");
  });

  it("emits standalone detail URLs for Power drawbacks, boons, and traditions", async () => {
    vi.stubEnv("BASE_URL", "/");

    const store = entryStore.buildSpheresEntryStore(
      [
        {
          slug: powerBook.slug,
          publishedDate: powerBook.publishedDate,
          sourceBookTitle: powerBook.title,
          entries: [
            {
              type: "drawback",
              id: "somatic-casting",
              name: "Somatic Casting",
              system: "power",
              drawbackKind: "general",
              drawbackValue: 1,
              sourceBook: powerBook.slug,
              tags: [],
            },
            {
              type: "boon",
              id: "easy-focus",
              name: "Easy Focus",
              system: "power",
              boonCost: 1,
              sourceBook: powerBook.slug,
              tags: [],
            },
            {
              type: "tradition",
              id: "traditional-magic",
              name: "Traditional Magic",
              system: "power",
              traditionKind: "standard",
              cam: { mode: "fixed", abilities: ["int"] },
              drawbacks: [{ id: "somatic-casting" }],
              boons: [{ id: "easy-focus" }],
              sourceBook: powerBook.slug,
              tags: [],
            },
          ] as any,
        },
      ],
      { bookMetaMap: new Map([[powerBook.slug, powerBook]]) },
    );
    vi.spyOn(entryStore, "resolveEntryStore").mockResolvedValue(store);

    const manifest = await buildSearchManifest();
    const urlsByTitle = new Map(
      manifest.map((entry) => [entry.title, entry.url]),
    );

    expect(urlsByTitle.get("Somatic Casting")).toBe(
      "/power/casting-traditions/drawbacks/somatic-casting/",
    );
    expect(urlsByTitle.get("Easy Focus")).toBe(
      "/power/casting-traditions/boons/easy-focus/",
    );
    expect(urlsByTitle.get("Traditional Magic")).toBe(
      "/power/casting-traditions/traditions/traditional-magic/",
    );
  });

  it("emits edition provenance only for Power entries and not Champions entries from the same book", async () => {
    vi.stubEnv("BASE_URL", "/");

    const usopBook: BookMeta = {
      ...powerBook,
      edition: "ultimate",
    };
    const origBook: BookMeta = {
      slug: "spheres-of-power",
      title: "Spheres of Power",
      publisher: "Drop Dead Studios",
      publishedDate: "2014-09-01",
      edition: "original",
    };

    const store = entryStore.buildSpheresEntryStore(
      [
        {
          slug: usopBook.slug,
          publishedDate: usopBook.publishedDate,
          sourceBookTitle: usopBook.title,
          edition: usopBook.edition,
          entries: [
            {
              type: "feat",
              id: "power-ult-feat",
              name: "Power Ultimate Feat",
              system: "power",
              sourceBook: usopBook.slug,
              tags: [],
            },
            {
              type: "feat",
              id: "champ-usop-feat",
              name: "Champions USoP Feat",
              system: "champions",
              sourceBook: usopBook.slug,
              tags: [],
            },
          ],
        },
        {
          slug: origBook.slug,
          publishedDate: origBook.publishedDate,
          sourceBookTitle: origBook.title,
          edition: origBook.edition,
          entries: [
            {
              type: "feat",
              id: "power-orig-feat",
              name: "Power Original Feat",
              system: "power",
              sourceBook: origBook.slug,
              tags: [],
            },
          ],
        },
      ],
      {
        bookMetaMap: new Map([
          [usopBook.slug, usopBook],
          [origBook.slug, origBook],
        ]),
      },
    );
    vi.spyOn(entryStore, "resolveEntryStore").mockResolvedValue(store);

    const manifest = await buildSearchManifest();
    const provByTitle = new Map(
      manifest.map((entry) => [entry.title, entry.provenance]),
    );

    expect(provByTitle.get("Power Ultimate Feat")).toBe(
      "pub:drop-dead-studios edition:ultimate",
    );
    expect(provByTitle.get("Power Original Feat")).toBe(
      "pub:drop-dead-studios edition:original",
    );
    expect(provByTitle.get("Champions USoP Feat")).toBe(
      "pub:drop-dead-studios",
    );
  });
});

describe("compact search manifest codec (#322)", () => {
  it("round-trips entries losslessly across default slugs, custom slugs, edge URLs, tags, and optional fields", () => {
    const entries: ManifestEntry[] = [
      {
        url: "/power/dark/",
        title: "Dark",
        system: "Spheres of Power",
        type: "sphere",
        tags: "sphere",
        provenance: "pub:diamond-recreational-studios edition:polished",
        icon: "dark",
      },
      {
        url: "/power/dark-sop/",
        title: "Dark",
        system: "Spheres of Power",
        type: "sphere",
        tags: "sphere",
        provenance: "pub:drop-dead-studios edition:original",
        icon: "dark",
      },
      {
        url: "/power/dark/flaming-riastrad/",
        title: "Flaming Ríastrad",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Dark",
        book: "Ultimate Spheres of Power",
        tags: "talent, basic, has-prerequisites",
        provenance: "pub:drop-dead-studios edition:ultimate",
      },
      {
        url: "/power/magic-items/charm/amulet-of-spell-warding/",
        title: "Amulet of Spell Warding",
        system: "Spheres of Power",
        type: "magic-item",
        tags: "magic-item, charm",
        subtitle: "Charm",
      },
      {
        url: "/",
        title: "Home",
        system: "General",
        type: "article",
        tags: "",
      },
      {
        url: "/articles/no-trailing-slash",
        title: "No Trailing Slash",
        system: "",
        type: "",
      },
    ];

    const compact = encodeCompactSearchManifest(entries);
    expect(compact.v).toBe(2);
    // Title-matching slug ("Dark" -> "dark", "Amulet of Spell Warding" -> "amulet-of-spell-warding") is elided as 0
    expect(compact.c.slug[0]).toBe(0);
    expect(compact.c.slug[1]).toBe("dark-sop");
    expect(compact.c.slug[2]).toBe(0);
    expect(compact.c.slug[3]).toBe(0);
    expect(slugifyManifestTitle("Flaming Ríastrad")).toBe("flaming-riastrad");

    const decoded = decodeCompactSearchManifest(compact);
    expect(decoded).toEqual(
      entries.map(({ icon: _icon, image: _image, ...rest }) => {
        const cleaned = { ...rest };
        if (!cleaned.tags) delete cleaned.tags;
        return cleaned;
      }),
    );
  });

  it("handles empty manifests and rejects malformed payloads", () => {
    const emptyCompact = encodeCompactSearchManifest([]);
    expect(decodeCompactSearchManifest(emptyCompact)).toEqual([]);

    expect(isCompactSearchManifest(null)).toBe(false);
    expect(isCompactSearchManifest([])).toBe(false);
    expect(isCompactSearchManifest({ v: 1 })).toBe(false);
    expect(isCompactSearchManifest({ v: 2, invalid: true })).toBe(false);
    expect(() =>
      decodeCompactSearchManifest({
        ...emptyCompact,
        c: { ...emptyCompact.c, title: ["Only Title"] },
      }),
    ).toThrow("Invalid search manifest payload");
    expect(() =>
      decodeCompactSearchManifest({
        ...emptyCompact,
        c: { ...emptyCompact.c, sub: [0] },
      }),
    ).toThrow("Invalid search manifest payload");
  });

  it("serves compact v2 JSON from /search/data.json", async () => {
    vi.stubEnv("BASE_URL", "/");
    const store = entryStore.buildSpheresEntryStore(
      [
        {
          slug: powerBook.slug,
          publishedDate: powerBook.publishedDate,
          sourceBookTitle: powerBook.title,
          entries: [makeArticle("wild-magic", "Wild Magic", "power")],
        },
      ],
      { bookMetaMap: new Map([[powerBook.slug, powerBook]]) },
    );
    vi.spyOn(entryStore, "resolveEntryStore").mockResolvedValue(store);

    const response = await getSearchDataJson();
    expect(response.headers.get("Content-Type")).toContain("application/json");
    const payload = await response.json();
    expect(isCompactSearchManifest(payload)).toBe(true);
    expect(decodeCompactSearchManifest(payload)).toEqual([
      {
        url: "/power/articles/wild-magic/",
        title: "Wild Magic",
        system: "Spheres of Power",
        type: "article",
        book: "Ultimate Spheres of Power",
        provenance: "pub:drop-dead-studios",
      },
    ]);
  });

  it("suffix-interns recurring kebab(title)-<suffix> slugs and round-trips losslessly", () => {
    const entries: ManifestEntry[] = [
      {
        url: "/power/dark-sop/",
        title: "Dark",
        system: "Spheres of Power",
        type: "sphere",
      },
      {
        url: "/power/light-sop/",
        title: "Light",
        system: "Spheres of Power",
        type: "sphere",
      },
      {
        url: "/power/alteration/size-change-ttsh/",
        title: "Size Change",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Alteration",
      },
      {
        url: "/power/alteration/blank-form-ttsh/",
        title: "Blank Form",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Alteration",
      },
      {
        url: "/power/warp/unique-custom-slug/",
        title: "Teleport",
        system: "Spheres of Power",
        type: "talent",
        sphere: "Warp",
      },
    ];
    const compact = encodeCompactSearchManifest(entries);
    expect(compact.sfx).toEqual(["-sop", "-ttsh"]);
    expect(compact.c.slug[0]).toBe(1);
    expect(compact.c.slug[1]).toBe(1);
    expect(compact.c.slug[2]).toBe(2);
    expect(compact.c.slug[3]).toBe(2);
    expect(compact.c.slug[4]).toBe("unique-custom-slug");
    expect(decodeCompactSearchManifest(compact)).toEqual(entries);

    expect(() =>
      decodeCompactSearchManifest({
        ...compact,
        c: { ...compact.c, slug: [99, 1, 2, 2, "unique-custom-slug"] },
      }),
    ).toThrow("Invalid search manifest payload");
  });

  it("packs and decodes quick-manifest v2 tuples + string table and supports legacy objects", () => {
    const entries: ManifestEntry[] = [
      {
        url: "/power/dark/",
        title: "Dark",
        system: "Spheres of Power",
        type: "sphere",
        tags: "sphere",
        provenance: "pub:diamond-recreational-studios edition:polished",
        icon: "dark",
      },
      {
        url: "/power/dark-sop/",
        title: "Dark",
        system: "Spheres of Power",
        type: "sphere",
        tags: "sphere",
        provenance: "pub:drop-dead-studios edition:original",
        icon: "dark",
      },
      {
        url: "/power/classes/armorist/",
        title: "Armorist",
        system: "Spheres of Power",
        type: "class",
        subtitle: "Low Caster",
        tags: "class",
        provenance: "pub:drop-dead-studios",
      },
      {
        url: "/power/casting-traditions/drawbacks/wild-magic/",
        title: "Wild Magic",
        system: "Spheres of Power",
        type: "drawback",
        sphere: "Dark",
        subtitle: "Sphere Drawback",
        tags: "drawback",
      },
      {
        url: "/articles/no-trailing-slash",
        title: "Edge Link",
        system: "General",
        type: "article",
      },
    ];

    const packed = encodeQuickManifestEntries(entries);
    expect(packed.entries[0][1]).toBe(0);
    expect(packed.entries[1][1]).toBe("dark-sop");
    // Trailing -1 fields are omitted on entries without optional metadata.
    expect(packed.entries[4]).toHaveLength(5);

    const decoded = decodeQuickManifestEntries({
      v: 2,
      s: packed.s,
      entries: packed.entries,
    });
    expect(decoded).toEqual(entries);

    // Legacy v1 object entries still decode unchanged.
    expect(decodeQuickManifestEntries({ entries })).toEqual(entries);
  });

  it("chunk-decodes v2 compact manifests with yielding and supports AbortSignal", async () => {
    const entries: ManifestEntry[] = Array.from({ length: 10 }, (_, i) => ({
      url: `/power/dark/talent-${i}/`,
      title: `Talent ${i}`,
      system: "Spheres of Power",
      type: "talent",
      sphere: "Dark",
      tags: "talent, basic",
    }));
    const compact = encodeCompactSearchManifest(entries);
    let yields = 0;
    const decoded = await decodeCompactSearchManifestChunked(compact, {
      chunkSize: 3,
      yieldFn: async () => {
        yields += 1;
      },
    });
    expect(yields).toBe(3);
    expect(decoded).toEqual(decodeCompactSearchManifest(compact));

    const controller = new AbortController();
    controller.abort();
    await expect(
      decodeCompactSearchManifestChunked(compact, {
        chunkSize: 3,
        signal: controller.signal,
      }),
    ).rejects.toThrow("Manifest decode aborted");
  });
});
