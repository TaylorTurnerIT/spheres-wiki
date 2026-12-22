import { inferEntryFromPath } from "@spheres-wiki/core/content/pluginRegistry";
import { lookupExternalWikiLink } from "@spheres-wiki/core/contracts/entryPlugin";
import { auditThemePalette } from "@spheres-wiki/core/theme/themeSynth";
import { describe, expect, it } from "vitest";
import {
  AKASHIC_KNOWN_SYSTEMS,
  AKASHIC_PLUGIN_REGISTRY,
} from "../../sites/akashic/src/akashic/wikiPlugins";
import {
  CHAKRA_SLOTS,
  HOME_PILLARS,
  SPHERES_CROSSOVERS,
  SYSTEMS,
} from "../../sites/akashic/src/config/site";
import { wikiSiteConfig } from "../../sites/akashic/src/config/wiki.site.config";
import { wikiThemeConfig } from "../../sites/akashic/src/config/wiki.theme.config";
import { SPHERES_EXTERNAL_MANIFEST } from "../../sites/akashic/src/data/spheres-link-manifest";

describe("Akashic Mysteries partner site configuration", () => {
  it("audits every built-in Light and Dark theme at WCAG AA/AAA", () => {
    const accentConfig = {
      systemAccents: wikiThemeConfig.systemAccents,
      ctaToken: wikiThemeConfig.ctaToken,
    };

    for (const theme of wikiThemeConfig.themes) {
      const minContrast = theme.contrast === "aaa" ? 7.0 : 4.5;
      const report = auditThemePalette(
        { ...theme.tokens },
        theme.polarity === "dark",
        undefined,
        minContrast,
        accentConfig,
      );
      expect(
        report.wcagSummary.failing,
        `theme "${theme.id}" failed contrast checks`,
      ).toEqual([]);
      expect(report.wcagSummary.allPass).toBe(true);
    }
  });

  it("registers all 16 chakra slots and 4 semantic navigation pillars", () => {
    expect(CHAKRA_SLOTS).toHaveLength(16);
    expect(new Set(CHAKRA_SLOTS.map((s) => s.id)).size).toBe(16);
    expect(Object.keys(SYSTEMS)).toEqual([
      "veils",
      "classes",
      "astral",
      "essence",
    ]);
    expect(HOME_PILLARS.map((p) => p.systemId)).toEqual([
      "veils",
      "classes",
      "astral",
      "essence",
    ]);
    expect(wikiThemeConfig.sharedCookieDomain).toBe("spheres.wiki");
    expect(wikiSiteConfig.origin).toBe("https://akashic.spheres.wiki");
    expect(wikiSiteConfig.networkSites?.length).toBeGreaterThanOrEqual(2);
  });

  it("resolves canonical @spheres: crossover links without local duplication", () => {
    expect(SPHERES_CROSSOVERS).toHaveLength(2);
    const manifests = { spheres: SPHERES_EXTERNAL_MANIFEST };
    const veilweaving = lookupExternalWikiLink(manifests, "spheres", {
      type: "sphere",
      id: "veilweaving",
      system: "power",
    });
    expect(veilweaving).toBe("https://spheres.wiki/power/veilweaving/");

    const raveler = lookupExternalWikiLink(manifests, "spheres", {
      type: "class",
      id: "raveler",
      system: "champions",
    });
    expect(raveler).toBe("https://spheres.wiki/champions/classes/raveler/");
  });

  it("infers Akashic-native entry paths in the composed plugin registry", () => {
    expect(
      inferEntryFromPath(
        AKASHIC_PLUGIN_REGISTRY,
        "veils/veils/trinity/angelic-wings.md",
        AKASHIC_KNOWN_SYSTEMS,
      ),
    ).toMatchObject({
      system: "veils",
      type: "veil",
      veilKind: "trinity",
      id: "angelic-wings",
    });

    expect(
      inferEntryFromPath(
        AKASHIC_PLUGIN_REGISTRY,
        "astral/constellations/zodiac/the-ram.md",
        AKASHIC_KNOWN_SYSTEMS,
      ),
    ).toMatchObject({
      system: "astral",
      type: "constellation",
      cosmology: "zodiac",
      id: "the-ram",
    });

    expect(
      inferEntryFromPath(
        AKASHIC_PLUGIN_REGISTRY,
        "essence/maneuvers/radiant-dawn/bank-of-the-sun.md",
        AKASHIC_KNOWN_SYSTEMS,
      ),
    ).toMatchObject({
      system: "essence",
      type: "maneuver",
      discipline: "radiant-dawn",
      id: "bank-of-the-sun",
    });
  });
});
