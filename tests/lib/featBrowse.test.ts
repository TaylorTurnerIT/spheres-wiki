import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SYSTEMS } from "../../sites/spheres/src/config/site";
import { GET } from "../../sites/spheres/src/pages/feats/data.json";
import * as entryStore from "../../sites/spheres/src/spheres/entryStore";
import { contentEntryKey } from "../../sites/spheres/src/spheres/lib/entryIdentity";
import {
  BROWSE_SSR_CAP,
  bodyToSearchText,
  buildFeatBrowseRows,
  extractPrerequisites,
  featCategoryOptions,
  featSystemOptions,
  featTagOptions,
  stripMarkdownInline,
} from "../../sites/spheres/src/spheres/lib/featBrowse";
import type {
  BookMeta,
  FeatEntry,
  SphereEntry,
  TagEntry,
} from "../../sites/spheres/src/spheres/types";

function feat(
  partial: Partial<FeatEntry> & Pick<FeatEntry, "id" | "name" | "system">,
): FeatEntry {
  return {
    type: "feat",
    sourceBook: "spheres-of-power-core",
    tags: [],
    ...partial,
  } as FeatEntry;
}

const tagMap = new Map<string, TagEntry>([
  [
    "counterspell",
    {
      type: "tag",
      id: "counterspell",
      label: "Counterspell",
      priority: 10,
      description: "",
      featCategory: true,
      system: "power",
      sourceBook: "__built-in__",
    },
  ],
  [
    "feat",
    {
      type: "tag",
      id: "feat",
      label: "Feat",
      priority: 1,
      description: "",
      sourceBook: "__built-in__",
    },
  ],
]);

const bookMetaMap = new Map<string, BookMeta>([
  [
    "spheres-of-power-core",
    {
      slug: "spheres-of-power-core",
      title: "Ultimate Spheres of Power",
      publisher: "DDS",
      publishedDate: "2017-01-01",
    },
  ],
]);

const sphereMap = new Map<string, SphereEntry>();

describe("stripMarkdownInline", () => {
  it("removes links, emphasis, and collapses whitespace", () => {
    expect(stripMarkdownInline("[Foo](/x)  and *bar* `baz`")).toBe(
      "Foo and bar baz",
    );
  });

  it("handles markdown links with parentheses in URLs", () => {
    expect(stripMarkdownInline("[Foo](/x_(test)) and bar")).toBe("Foo and bar");
  });
});

describe("extractPrerequisites", () => {
  it("pulls the plain-text prerequisites line", () => {
    expect(
      extractPrerequisites(
        "**Prerequisites:** Counterspell, BAB +6\n\nBenefit…",
      ),
    ).toBe("Counterspell, BAB +6");
  });
  it("pulls a multi-line prerequisites paragraph", () => {
    expect(
      extractPrerequisites(
        "**Prerequisites:** Counterspell,\nBAB +6,\n[Spellcraft](/skills/spellcraft/)\n**Benefit:** Do the thing.",
      ),
    ).toBe("Counterspell, BAB +6, Spellcraft");
  });
  it("returns empty string when absent", () => {
    expect(extractPrerequisites("Just a benefit line.")).toBe("");
    expect(extractPrerequisites(undefined)).toBe("");
  });
});

describe("bodyToSearchText", () => {
  it("flattens to lowercase plain text", () => {
    expect(bodyToSearchText("# Heading\n\nSome **Bold** Text")).toContain(
      "some bold text",
    );
    expect(bodyToSearchText(undefined)).toBe("");
  });
});

describe("buildFeatBrowseRows", () => {
  const featMap = new Map<string, FeatEntry>([
    [
      "power:zeta",
      feat({
        id: "zeta",
        name: "Zeta Feat",
        system: "power",
        tags: ["counterspell"],
      }),
    ],
    [
      "power:alpha",
      feat({
        id: "alpha",
        name: "Alpha Feat",
        system: "power",
        category: "counterspell",
      }),
    ],
    ["pf1e:ghost", feat({ id: "ghost", name: "Ghost", system: "pf1e" })],
  ]);
  const collEntriesMap = new Map<string, { body?: string }>([
    [
      contentEntryKey("feat", "power", "zeta"),
      { body: "**Prerequisites:** Counterspell\n\nBenefit." },
    ],
  ]);
  const maps = { featMap, tagMap, bookMetaMap, sphereMap };

  it("excludes feats whose system is not a player-facing Spheres system", () => {
    const rows = buildFeatBrowseRows(maps, collEntriesMap);
    expect(rows.map((r) => r.id)).toEqual(["alpha", "zeta"]);
  });

  it("orders rows deterministically by name then id", () => {
    const rows = buildFeatBrowseRows(maps, collEntriesMap);
    expect(rows[0].name).toBe("Alpha Feat");
    expect(rows[1].name).toBe("Zeta Feat");
  });

  it("emits a canonical href via getFeatUrl for every row", () => {
    const rows = buildFeatBrowseRows(maps, collEntriesMap);
    for (const row of rows) {
      expect(row.href).toMatch(/\/power\/feats\/counterspell\//);
      expect(row.href).not.toMatch(/\.html/);
      expect(row.key).toBe(row.href);
    }
  });

  it("extracts prerequisites from the body and leaves blanks empty", () => {
    const rows = buildFeatBrowseRows(maps, collEntriesMap);
    const zeta = rows.find((r) => r.id === "zeta");
    const alpha = rows.find((r) => r.id === "alpha");
    if (!zeta || !alpha) throw new Error("Expected zeta and alpha rows");
    expect(zeta.prerequisites).toBe("Counterspell");
    expect(alpha.prerequisites).toBe("");
    expect(alpha.summary).toBe("");
  });

  it("resolves source book title and css key", () => {
    const rows = buildFeatBrowseRows(maps, collEntriesMap);
    expect(rows[0].sourceBookTitle).toBe("Ultimate Spheres of Power");
    expect(rows[0].cssKey).toBe("power");
  });
});

describe("option builders", () => {
  it("V89 keeps tail-only facets while the page caps only rendered rows", () => {
    const entries = Array.from({ length: BROWSE_SSR_CAP }, (_, i) =>
      feat({
        id: `head-${i}`,
        name: `A ${i}`,
        system: "power",
        category: "counterspell",
      }),
    );
    entries.push(
      feat({
        id: "tail",
        name: "Z tail",
        system: "guile",
        category: "ritual",
        tags: ["monster"],
      }),
    );
    const allRows = buildFeatBrowseRows(
      {
        featMap: new Map(entries.map((entry) => [entry.id, entry])),
        tagMap,
        bookMetaMap,
        sphereMap,
      },
      new Map(),
    );
    const head = allRows.slice(0, BROWSE_SSR_CAP);
    expect(head).toHaveLength(300);
    expect(featCategoryOptions(head, tagMap).map((o) => o.value)).not.toContain(
      "ritual",
    );
    expect(featCategoryOptions(allRows, tagMap).map((o) => o.value)).toContain(
      "ritual",
    );
    expect(featTagOptions(allRows, tagMap).map((o) => o.value)).toContain(
      "monster",
    );
    expect(featSystemOptions(allRows).map((o) => o.value)).toContain("guile");
    const page = readFileSync(
      new URL(
        "../../sites/spheres/src/pages/feats/index.astro",
        import.meta.url,
      ),
      "utf8",
    );
    const shell = readFileSync(
      new URL(
        "../../packages/core/src/components/BrowseCatalogShell.astro",
        import.meta.url,
      ),
      "utf8",
    );
    expect(page).toContain("<BrowseCatalogShell");
    expect(page).toContain("ssrCap={BROWSE_SSR_CAP}");
    expect(shell).toContain("rows.slice(0, ssrCap)");
    for (const helper of [
      "featSystemOptions",
      "featCategoryOptions",
      "featTagOptions",
    ]) {
      expect(page).toContain(`${helper}(allRows`);
    }
  });

  const rows = buildFeatBrowseRows(
    {
      featMap: new Map([
        [
          "power:a",
          feat({ id: "a", name: "A", system: "power", tags: ["counterspell"] }),
        ],
      ]),
      tagMap,
      bookMetaMap,
      sphereMap,
    },
    new Map(),
  );

  it("builds system options in registry order", () => {
    expect(featSystemOptions(rows)).toEqual([
      { value: "power", text: "Spheres of Power" },
    ]);
  });

  it("builds category options with labels", () => {
    expect(featCategoryOptions(rows, tagMap)).toEqual([
      { value: "counterspell", text: "Counterspell" },
    ]);
  });

  it("builds tag options from carried tags", () => {
    const opts = featTagOptions(rows, tagMap);
    expect(opts.map((o) => o.value)).toContain("counterspell");
    expect(opts.map((o) => o.value)).toContain("feat");
  });
});

describe("feats/data.json GET endpoint", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emits short system labels and a compact tag label map for tail rows", async () => {
    const headFeats = Array.from({ length: BROWSE_SSR_CAP }, (_, i) =>
      feat({
        id: `head-${i}`,
        name: `A ${String(i).padStart(3, "0")}`,
        system: "power",
        category: "counterspell",
      }),
    );
    const tailFeats = [
      feat({
        id: "z-power",
        name: "Z Power Feat",
        system: "power",
        tags: ["has-prerequisites", "counterspell", "raw-tag"],
      }),
      feat({
        id: "z-might",
        name: "Z Might Feat",
        system: "might",
        tags: ["has-prerequisites"],
      }),
      feat({
        id: "z-guile",
        name: "Z Guile Feat",
        system: "guile",
        tags: ["has-prerequisites"],
      }),
      feat({
        id: "z-champions",
        name: "Z Champions Feat",
        system: "champions",
        tags: ["has-prerequisites"],
      }),
    ];

    const endpointTags: TagEntry[] = [
      ...tagMap.values(),
      {
        type: "tag",
        id: "has-prerequisites",
        label: "Has Prerequisites",
        priority: 5,
        description: "",
        sourceBook: "__built-in__",
      },
      {
        type: "tag",
        id: "raw-tag",
        label: "raw-tag",
        priority: 20,
        description: "",
        sourceBook: "__built-in__",
      },
    ];

    const coreBook = bookMetaMap.get("spheres-of-power-core");
    const store = entryStore.buildSpheresEntryStore(
      [
        {
          slug: "spheres-of-power-core",
          publishedDate: "2017-01-01",
          sourceBookTitle: "Ultimate Spheres of Power",
          entries: [...headFeats, ...tailFeats],
        },
      ],
      {
        tagMap: new Map(endpointTags.map((tag) => [tag.id, tag])),
        bookMetaMap: coreBook
          ? new Map([["spheres-of-power-core", coreBook]])
          : new Map(),
      },
    );

    vi.spyOn(entryStore, "resolveEntryStore").mockResolvedValue(store);

    const res = await GET();
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      v: number;
      cap: number;
      total: number;
      labels: Record<string, string>;
      tags?: string[];
      books?: string[];
      provs?: string[];
      tail: Array<Record<string, unknown>>;
    };

    expect(data.v).toBe(2);
    expect(data.cap).toBe(BROWSE_SSR_CAP);
    expect(data.total).toBe(BROWSE_SSR_CAP + tailFeats.length);
    expect(data.tail).toHaveLength(tailFeats.length);

    for (const row of data.tail) {
      expect(typeof row.sys).toBe("string");
      expect(SYSTEMS[row.sys as string]).toBeDefined();
      expect(row).not.toHaveProperty("sl");
      expect(row).not.toHaveProperty("k");
      expect(row).not.toHaveProperty("cl");
      expect(row).not.toHaveProperty("q");
      if (row.t !== undefined) {
        expect(Array.isArray(row.t)).toBe(true);
        for (const idx of row.t as number[]) {
          expect(typeof idx).toBe("number");
          expect(data.tags?.[idx]).toBeTruthy();
        }
      }
    }

    expect(data.books).toContain("Ultimate Spheres of Power");
    expect(data.labels["has-prerequisites"]).toBe("Has Prerequisites");
    expect(data.labels.counterspell).toBe("Counterspell");
    expect(data.labels.feat).toBe("Feat");
    expect("raw-tag" in data.labels).toBe(false);
  });
});
