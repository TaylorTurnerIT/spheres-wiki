import { coverImages } from "virtual:wiki-config/covers";
import { wikiSiteConfig } from "virtual:wiki-config/site";
import { wikiThemeConfig } from "virtual:wiki-config/theme";
import {
  composeEntrySchema,
  createCoreBaseFields,
  type ExternalWikiManifest,
  lookupExternalWikiLink,
  mergeNormalizedEntry,
  runPathInference,
} from "@spheres-wiki/core/contracts/entryPlugin";
import { DEFAULT_ENTRY_POLICY } from "@spheres-wiki/core/contracts/entryPolicy";
import {
  buildSearchClientConfig,
  resolveSystemGroupLabel,
} from "@spheres-wiki/core/contracts/searchRegistry";
import {
  type ClassProgressionProvider,
  DEFAULT_PF1E_PROGRESSION_PROVIDER,
  mergeRegistryItems,
} from "@spheres-wiki/pf1e/contracts/classProgression";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  SPHERES_BONUS_TALENTS_TOOLTIP_ID,
  SPHERES_CAM_TOOLTIP_ID,
  spheresClassProgressionProvider,
} from "@/spheres/classProgressionProvider";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import { SPHERES_SEARCH_CLIENT_CONFIG } from "@/spheres/searchConfig";

describe("virtual:wiki-config/* contracts", () => {
  it("resolves site and theme virtual modules cleanly with separated payloads", () => {
    expect(wikiSiteConfig.title).toBe("Spheres Wiki");
    expect(wikiSiteConfig.origin).toBe("https://spheres.wiki");
    expect(Object.keys(wikiSiteConfig.systems)).toEqual([
      "power",
      "might",
      "guile",
      "champions",
    ]);

    expect(wikiThemeConfig.defaultLightTheme).toBe("light");
    expect(wikiThemeConfig.defaultDarkTheme).toBe("dark-night");
    expect(wikiThemeConfig.builderHref).toBe("/preferences/#theme-builder");
    expect(wikiThemeConfig.systemAccents.map((a) => a.id)).toEqual([
      "power",
      "might",
      "guile",
      "champions",
    ]);
    // Theme config stays client-safe without full site navigation or descriptions.
    expect("headerNav" in wikiThemeConfig).toBe(false);
    expect("systems" in wikiThemeConfig).toBe(false);

    expect(typeof coverImages["spheres-of-power.webp"]).toBe("function");
  });
});

describe("entryPlugin core contracts", () => {
  it("composes layered core + custom subsystem Zod schemas without Spheres coupling", () => {
    const base = createCoreBaseFields();
    const articleSchema = z.object({ ...base, type: z.literal("article") });
    const wildTalentSchema = z.object({
      ...base,
      type: z.literal("wild-talent"),
      element: z.string(),
      burn: z.number().int().min(0),
    });

    const schema = composeEntrySchema([articleSchema, wildTalentSchema]);
    const parsed = schema.parse({
      id: "kinetic-blade",
      name: "Kinetic Blade",
      type: "wild-talent",
      element: "fire",
      burn: 1,
    });
    expect(parsed.type).toBe("wild-talent");
    expect(parsed.tags).toEqual([]);
  });

  it("runs ordered path-inference rules and merges normalized fields", () => {
    const inferred = runPathInference(
      ["kineticist", "elements", "fire", "talents", "fan-of-flames"],
      { knownSystems: new Set(["kineticist"]) },
      [
        (parts, ctx) =>
          ctx.knownSystems.has(parts[0]) && parts[1] === "elements"
            ? {
                system: parts[0],
                type: "wild-talent",
                element: parts[2],
                id: parts[4],
              }
            : null,
      ],
    );
    expect(
      mergeNormalizedEntry({ name: "Fan of Flames" }, inferred, "fallback"),
    ).toEqual({
      name: "Fan of Flames",
      system: "kineticist",
      type: "wild-talent",
      element: "fire",
      id: "fan-of-flames",
    });
  });

  it("resolves cross-wiki links from external link-index.json manifests", () => {
    const manifests: Record<string, ExternalWikiManifest> = {
      spheres: {
        slug: "spheres",
        origin: "https://spheres.wiki/",
        entries: [
          {
            type: "sphere",
            system: "power",
            id: "destruction",
            name: "Destruction",
            href: "/power/destruction/",
          },
        ],
      },
    };
    expect(
      lookupExternalWikiLink(manifests, "spheres", {
        type: "sphere",
        system: "power",
        id: "destruction",
      }),
    ).toBe("https://spheres.wiki/power/destruction/");
    expect(
      lookupExternalWikiLink(manifests, "spheres", {
        type: "sphere",
        id: "missing",
      }),
    ).toBeNull();
  });
});

describe("EntryPolicy contract", () => {
  it("defaults to a no-op policy for single-edition wikis and supports Spheres provenance", () => {
    expect(
      DEFAULT_ENTRY_POLICY.classifyProvenance({ system: "kineticist" }),
    ).toBe("");

    const provenance = spheresEntryPolicy.classifyProvenance({
      sourceBook: {
        slug: "ultimate-spheres-of-power",
        publisher: "Drop Dead Studios",
        publishedDate: "2020-01-01",
      },
      entryEdition: "ultimate",
      system: "power",
      superseded: true,
    });
    expect(provenance).toContain("pub:drop-dead-studios");
    expect(provenance).toContain("edition:ultimate");
    expect(provenance).toContain("superseded:polished");
  });
});

describe("ClassProgressionProvider & PF1e registry contracts", () => {
  it("supports no-op PF1e defaults, Spheres casting columns, and custom subsystem providers", () => {
    const defaultProg = DEFAULT_PF1E_PROGRESSION_PROVIDER.getProgression({
      id: "fighter",
      system: "pf1e",
    });
    expect(defaultProg.headers).toEqual([]);
    expect(defaultProg.cellsAtLevel(1)).toEqual([]);

    const nonCaster = spheresClassProgressionProvider.getProgression({
      id: "striker",
      system: "might",
      casterTier: "none",
    });
    expect(nonCaster.headers).toEqual([]);

    const highCaster = spheresClassProgressionProvider.getProgression({
      id: "incanter",
      system: "power",
      casterTier: "high",
    });
    expect(highCaster.headers).toEqual([
      "Caster Level",
      "Magic Talents",
      "Spell Pool",
    ]);
    expect(highCaster.tooltips.map((t) => t.id)).toEqual([
      SPHERES_BONUS_TALENTS_TOOLTIP_ID,
      SPHERES_CAM_TOOLTIP_ID,
    ]);
    expect(highCaster.cellsAtLevel(1)[0]).toBe("1");
    expect(highCaster.cellsAtLevel(1)[1]).toContain(
      `aria-describedby="${SPHERES_BONUS_TALENTS_TOOLTIP_ID}"`,
    );
    expect(highCaster.cellsAtLevel(1)[2]).toContain(
      `aria-describedby="${SPHERES_CAM_TOOLTIP_ID}"`,
    );

    const kineticistProvider: ClassProgressionProvider = {
      getProgression: () => ({
        headers: ["Burn", "Elemental Overflow"],
        cellsAtLevel: (lvl) => [
          `${Math.min(7, 3 + Math.floor(lvl / 3))}`,
          lvl >= 3 ? `+${Math.floor(lvl / 3)}` : "—",
        ],
        tooltips: [],
      }),
    };
    expect(
      kineticistProvider.getProgression({ id: "kineticist" }).cellsAtLevel(6),
    ).toEqual(["5", "+2"]);
  });

  it("merges base PF1e and site-extension registries while rejecting duplicate IDs", () => {
    const merged = mergeRegistryItems(
      [{ id: "weapon", label: "Weapons" }],
      [{ id: "implement", label: "Implements" }],
    );
    expect(merged.map((m) => m.id)).toEqual(["weapon", "implement"]);
    expect(() =>
      mergeRegistryItems([{ id: "weapon" }], [{ id: "weapon" }]),
    ).toThrow(/Duplicate PF1e registry item id "weapon"/);
  });
});

describe("SearchClientConfig contract", () => {
  it("builds ordered search config and resolves system group labels", () => {
    expect(SPHERES_SEARCH_CLIENT_CONFIG.kindOrder[0]).toBe("sphere");
    expect(SPHERES_SEARCH_CLIENT_CONFIG.manifestOnlyTypes).toEqual([
      "drawback",
      "boon",
      "tradition",
    ]);
    expect(resolveSystemGroupLabel(SPHERES_SEARCH_CLIENT_CONFIG, "might")).toBe(
      "Combat sphere",
    );
    expect(
      resolveSystemGroupLabel(SPHERES_SEARCH_CLIENT_CONFIG, "unknown", "Group"),
    ).toBe("Group");

    const custom = buildSearchClientConfig({}, [
      { id: "wild-talent", label: "Wild Talent", order: 2, indexMode: "page" },
      { id: "element", label: "Element", order: 1, indexMode: "page" },
    ]);
    expect(custom.kindOrder).toEqual(["element", "wild-talent"]);
  });
});
