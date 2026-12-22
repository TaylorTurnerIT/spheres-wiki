import { readFileSync } from "node:fs";
import { buildPagefindFilters } from "@spheres-wiki/core/lib/pagefindMetadata";
import { describe, expect, it } from "vitest";

describe("native Pagefind facets V90", () => {
  it("indexes the exact metadata values, each tag, and explicit visibility facets", () => {
    expect(
      buildPagefindFilters(
        {
          title: "Example",
          system: "Spheres of Guile",
          type: "talent",
          sphere: "Spellhacking",
          tags: "utility, magic, utility",
        },
        ["type:talent"],
      ),
    ).toEqual([
      "type:talent",
      "system:Spheres of Guile",
      "sphere:Spellhacking",
      "tags:utility",
      "tags:magic",
      "publisher:core",
      "aprilFools:false",
      "edition:shared",
      "superseded:none",
    ]);
  });

  it("emits publisher, aprilFools, edition, and superseded facets from provenance", () => {
    expect(
      buildPagefindFilters({
        title: "Dark Sphere",
        system: "Spheres of Power",
        type: "sphere",
        provenance:
          "pub:drop-dead-studios april-fools edition:ultimate superseded:polished",
      }),
    ).toEqual([
      "system:Spheres of Power",
      "type:sphere",
      "publisher:drop-dead-studios",
      "aprilFools:true",
      "edition:ultimate",
      "superseded:polished",
    ]);
  });

  it("uses the shared emitter on every existing Pagefind metadata owner", () => {
    for (const path of [
      "packages/core/src/components/EntryDetailPage.astro",
      "packages/core/src/components/PageHeading.astro",
      "packages/core/src/layouts/ArticlePage.astro",
    ]) {
      const source = readFileSync(
        new URL(`../../${path}`, import.meta.url),
        "utf8",
      );
      expect(source).toContain("<PagefindMetadata");
      expect(source).not.toContain("data-pagefind-meta=");
    }
  });
});
