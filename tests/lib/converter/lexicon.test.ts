import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  extractDtrpgIds,
  loadBookLexicon,
  normalizeBookTitle,
  resolveBookFromSource,
} from "../../../scripts/converter/core/lexicon.mjs";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");

describe("converter/core/lexicon — indices", () => {
  it("loads _book.yaml metadata and DTRPG indices without hardcoding", () => {
    const lexicon = loadBookLexicon(CONTENT_DIR);
    expect(lexicon.bookMeta.size).toBeGreaterThanOrEqual(150);
    expect(lexicon.dtrpgIdToBook.size).toBeGreaterThanOrEqual(140);
    expect(lexicon.dtrpgIdToBook.get("300249")).toBe(
      "ultimate-spheres-of-power",
    );
    expect(lexicon.dtrpgIdToBook.get("223758")).toBe("spheres-of-might");
    expect(lexicon.dtrpgIdToBook.get("431419")).toBe("spheres-of-guile");
    expect(lexicon.dtrpgIdToBook.get("227710")).toBe(
      "champions-of-the-spheres",
    );
    expect(lexicon.bookMeta.get("ultimate-spheres-of-power")).toMatchObject({
      slug: "ultimate-spheres-of-power",
      title: "Ultimate Spheres of Power",
      publisher: "Drop Dead Studios",
      edition: "ultimate",
    });
  });

  it("normalizes book titles and extracts DTRPG product IDs", () => {
    const lexicon = loadBookLexicon(CONTENT_DIR);
    expect(normalizeBookTitle("The Abjurer’s Handbook")).toBe(
      "abjurers handbook",
    );
    expect(normalizeBookTitle("Diamond Spheres: Erudition & Esoterica")).toBe(
      "diamond spheres erudition and esoterica",
    );
    expect(
      lexicon.titleToBook.get(normalizeBookTitle("The Abjurer's Handbook")),
    ).toBe("abjurers-handbook");
    expect(
      extractDtrpgIds(
        "https://www.drivethrurpg.com/en/product/497811/x and https://www.drivethrurpg.com/product/129448/y",
      ),
    ).toEqual(["497811", "129448"]);
  });
});

describe("converter/core/lexicon — aliases & quarantine", () => {
  it("resolves every required short-key citation alias", () => {
    const lexicon = loadBookLexicon(CONTENT_DIR);
    const cases: Array<[string, string]> = [
      ["USoP", "ultimate-spheres-of-power"],
      ["SoP", "spheres-of-power"],
      ["SoM", "spheres-of-might"],
      ["SoG", "spheres-of-guile"],
      ["CotS", "champions-of-the-spheres"],
      ["BaP", "blood-and-portents"],
      ["DbH", "diabolists-handbook"],
      ["CrimDan", "crimson-dancers-handbook"],
      ["BTH", "beast-tamers-handbook"],
      ["Abj. HB", "abjurers-handbook"],
      ["Fey HB", "fey-binders-handbook"],
      ["High. HB", "highlanders-handbook"],
      ["Conq. HB", "conquerors-handbook"],
      ["Youxia HB", "youxia-handbook"],
      ["Alienist HB", "alienists-handbook"],
      ["Gravecaller's HB", "gravecallers-handbook"],
      ["Jester's HB", "jesters-handbook"],
      ["Archmagi's HB", "archmagis-handbook"],
      ["Cata. HB", "cataclysm-handbook"],
      ["EO3", "expanded-options-3"],
      ["S&P", "champions-of-the-spheres-study-and-practice"],
      ["LG", "arcforge-players-compendium"],
      ["ACS:SLB", "arcforge-campaign-setting-spheres-left-behind"],
    ];

    for (const [key, expectedSlug] of cases) {
      const res = resolveBookFromSource({ lexicon, bracketKeys: [key] });
      expect(res.slug, `alias ${key}`).toBe(expectedSlug);
      expect(res.matchedBy).toBe("short-key");
    }
    expect(
      resolveBookFromSource({
        lexicon,
        bracketKeys: ["Core"],
        defaultBook: "spheres-of-might",
      }).slug,
    ).toBe("spheres-of-might");
  });

  it("delegates Apoc/DRS/SM—/SA:*/3PP to sourceLine and quarantines unresolved sources", () => {
    const lexicon = loadBookLexicon(CONTENT_DIR);
    expect(
      resolveBookFromSource({
        lexicon,
        bracketKeys: ["Apoc"],
        sourceLine: "^^**Source:** Spheres Apocrypha: Dark Talents^^",
      }),
    ).toEqual({
      slug: "spheres-apocrypha-dark-talents",
      edition: "original",
      matchedBy: "source-line",
    });

    expect(
      resolveBookFromSource({
        lexicon,
        bracketKeys: ["3PP"],
        sourceLine:
          "^^**Source:** [https://www.drivethrurpg.com/en/product/480696/x Diamond Spheres: Thaumic Potential]^^",
      }).slug,
    ).toBe("diamond-spheres-thaumic-potential");

    const missing = resolveBookFromSource({
      lexicon,
      bracketKeys: ["Apoc"],
      sourceLine: "",
      defaultBook: "ultimate-spheres-of-power",
    });
    expect(missing.slug).toBeNull();
    expect(missing.matchedBy).toBe("quarantine");

    const unknown = resolveBookFromSource({
      lexicon,
      bracketKeys: ["SA:Nonexistent"],
      sourceLine: "^^**Source:** Totally Fake Book Title^^",
    });
    expect(unknown.slug).toBeNull();
    expect(unknown.matchedBy).toBe("quarantine");
  });
});
