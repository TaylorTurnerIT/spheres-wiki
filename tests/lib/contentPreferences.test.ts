// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import path from "node:path";
import { buildPagefindFilters } from "@spheres-wiki/core/lib/pagefindMetadata";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parse as parseYaml } from "yaml";
import {
  buildDefaultPreferences,
  buildPagefindPreferenceFilters,
  classifyBookProvenance,
  classifyChildCardProvenance,
  classifyEntryProvenance,
  compactProvenance,
  DEFAULT_POWER_EDITION,
  DEFAULT_SPHERE_CARD_VIEW,
  DRS_PUBLISHER_SLUG,
  hasActivePreferenceExclusions,
  isEntryVisibleForPreferences,
  normalizeContentScale,
  normalizeSphereCardView,
  PREF_KEYS,
  readPreferences,
  resetAllPreferences,
  resolveEffectivePowerEdition,
  savePreferences,
} from "../../sites/spheres/src/spheres/lib/contentPreferences";
import { applyDomPreferenceFilters } from "../../sites/spheres/src/spheres/lib/preferencesDomClient";
import type { PowerEdition } from "../../sites/spheres/src/spheres/types";
import { readLayeredCss } from "./readLayeredCss";

function loadBook(slug: string) {
  const file = path.resolve(
    process.cwd(),
    "sites/spheres/src/content",
    slug,
    "_book.yaml",
  );
  const raw = parseYaml(readFileSync(file, "utf8")) as Record<string, string>;
  return {
    slug,
    publisher: raw.publisher,
    publishedDate: String(raw.publishedDate ?? ""),
    edition: raw.edition as PowerEdition | undefined,
  };
}

describe("content preferences publisher filtering & scale (#90, #109)", () => {
  afterEach(() => {
    localStorage.clear();
    document.body.innerHTML = "";
  });

  it("classifies the community wiki book as edition-neutral while respecting explicit per-entry editions", () => {
    const wiki = loadBook("spheres-of-power-wiki");
    expect(wiki.publisher).toBe("Spheres of Power Wiki (Community)");
    expect(wiki.edition).toBeUndefined();
    expect(classifyBookProvenance(wiki)).toBe(
      "pub:spheres-of-power-wiki-community",
    );

    const exampleBuildProv = classifyEntryProvenance(wiki, undefined, "power");
    expect(exampleBuildProv).toBe("pub:spheres-of-power-wiki-community");
    expect(classifyEntryProvenance(wiki, undefined, "might")).toBe(
      "pub:spheres-of-power-wiki-community",
    );
    expect(classifyEntryProvenance(wiki, undefined, "champions")).toBe(
      "pub:spheres-of-power-wiki-community",
    );

    // Edition-neutral wiki entries (such as example builds) stay visible across
    // Polished, Ultimate, and Original modes unless the publisher is hidden.
    for (const powerEdition of ["polished", "ultimate", "original"] as const) {
      expect(
        isEntryVisibleForPreferences("power", exampleBuildProv, {
          ...buildDefaultPreferences(),
          powerEdition,
        }),
      ).toBe(true);
    }
    expect(
      isEntryVisibleForPreferences("power", exampleBuildProv, {
        ...buildDefaultPreferences(),
        hiddenPublishers: ["spheres-of-power-wiki-community"],
      }),
    ).toBe(false);

    // Explicitly tagged Original entries (such as spell-engines) still carry
    // edition:original alongside the community publisher token.
    const originalWikiEntryProv = classifyEntryProvenance(
      wiki,
      "original",
      "power",
    );
    expect(originalWikiEntryProv).toBe(
      "pub:spheres-of-power-wiki-community edition:original",
    );
    expect(
      isEntryVisibleForPreferences(
        "power",
        originalWikiEntryProv,
        buildDefaultPreferences(),
      ),
    ).toBe(false);
    expect(
      isEntryVisibleForPreferences("power", originalWikiEntryProv, {
        ...buildDefaultPreferences(),
        powerEdition: "original",
      }),
    ).toBe(true);
    expect(
      isEntryVisibleForPreferences("power", originalWikiEntryProv, {
        ...buildDefaultPreferences(),
        powerEdition: "original",
        hiddenPublishers: ["spheres-of-power-wiki-community"],
      }),
    ).toBe(false);
  });

  it("classifies real books into neutral pub:<slug>, april-fools, edition:*, and core tokens", () => {
    const usop = loadBook("ultimate-spheres-of-power");
    expect(classifyBookProvenance(usop)).toBe(
      "pub:drop-dead-studios edition:ultimate",
    );
    expect(classifyEntryProvenance(usop, undefined, "power")).toBe(
      "pub:drop-dead-studios edition:ultimate",
    );
    expect(classifyEntryProvenance(usop, undefined, "champions")).toBe(
      "pub:drop-dead-studios",
    );
    expect(classifyEntryProvenance(usop, undefined, "pf1e")).toBe(
      "pub:drop-dead-studios",
    );
    expect(classifyEntryProvenance(usop, undefined, "might")).toBe(
      "pub:drop-dead-studios",
    );
    expect(classifyEntryProvenance(usop, undefined, "guile")).toBe(
      "pub:drop-dead-studios",
    );
    expect(classifyBookProvenance(loadBook("spheres-of-might"))).toBe(
      "pub:drop-dead-studios",
    );
    expect(
      classifyBookProvenance(
        loadBook("diamond-spheres-erudition-and-esoterica"),
      ),
    ).toBe("pub:diamond-recreational-studios");
    expect(classifyBookProvenance(loadBook("barons-imposing-mausoleum"))).toBe(
      "pub:studio-m",
    );
    expect(classifyBookProvenance(loadBook("mythic-spheres-3"))).toBe(
      "pub:studio-m",
    );
    expect(classifyBookProvenance(loadBook("spheres-of-akasha"))).toBe(
      "pub:lost-spheres-publishing",
    );
    expect(
      classifyBookProvenance(loadBook("arcforge-players-compendium")),
    ).toBe("pub:legendary-games");
    expect(classifyBookProvenance(loadBook("catgirl-handbook"))).toBe(
      "pub:drop-dead-studios april-fools",
    );
    expect(classifyBookProvenance(loadBook("jesters-handbook"))).toBe(
      "pub:drop-dead-studios april-fools",
    );
    expect(
      classifyBookProvenance(
        loadBook("diamond-spheres-tsar-day-1-dlc-and-a-gun"),
      ),
    ).toBe("pub:diamond-recreational-studios april-fools");
    const legacyBook = {
      slug: "legacy-book",
      publisher: "Drop Dead Studios",
      publishedDate: "2015-01-01",
      edition: "original" as const,
    };
    expect(classifyBookProvenance(legacyBook)).toBe(
      "pub:drop-dead-studios edition:original",
    );
    expect(classifyEntryProvenance(legacyBook, undefined, "power")).toBe(
      "pub:drop-dead-studios edition:original",
    );
    expect(classifyEntryProvenance(legacyBook, undefined, "champions")).toBe(
      "pub:drop-dead-studios",
    );
    // Per-entry edition overrides book default on Power entries only
    expect(
      classifyEntryProvenance(
        loadBook("spheres-of-might"),
        "original",
        "power",
      ),
    ).toBe("pub:drop-dead-studios edition:original");
    expect(
      classifyEntryProvenance(
        loadBook("spheres-of-might"),
        "original",
        "might",
      ),
    ).toBe("pub:drop-dead-studios");
    expect(classifyBookProvenance(loadBook("__built-in__"))).toBe("core");
    expect(classifyBookProvenance(loadBook("pathfinder-core-rulebook"))).toBe(
      "core",
    );
    expect(classifyBookProvenance(undefined)).toBe("core");
    expect(
      classifyBookProvenance({
        slug: "mystery-book",
        publisher: "",
        publishedDate: "2025-01-01",
      }),
    ).toBe("core");

    expect(compactProvenance("core")).toBeUndefined();
    expect(compactProvenance("")).toBeUndefined();
    expect(compactProvenance("pub:studio-m")).toBe("pub:studio-m");
    expect(compactProvenance("pub:drop-dead-studios april-fools")).toBe(
      "pub:drop-dead-studios april-fools",
    );
  });

  it("omits edition tokens on same-edition intrinsic child cards while keeping publisher filters and cross-edition filtering", () => {
    const usop = loadBook("ultimate-spheres-of-power");
    const origBook = {
      slug: "spheres-of-power",
      publisher: "Drop Dead Studios",
      publishedDate: "2014-09-01",
      edition: "original" as const,
    };
    const aprilUltBook = {
      slug: "usop-april-fools",
      publisher: "Drop Dead Studios",
      publishedDate: "2020-04-01",
      edition: "ultimate" as const,
    };

    // Effective Power edition resolves for Power and returns undefined for non-Power
    expect(resolveEffectivePowerEdition(usop, undefined, "power")).toBe(
      "ultimate",
    );
    expect(
      resolveEffectivePowerEdition(usop, undefined, "champions"),
    ).toBeUndefined();
    expect(
      resolveEffectivePowerEdition(usop, undefined, undefined),
    ).toBeUndefined();
    expect(
      resolveEffectivePowerEdition(usop, undefined, undefined, {
        allowSystemless: true,
      }),
    ).toBe("ultimate");

    // Same-edition intrinsic child omits edition:* but preserves pub:* (and april-fools)
    const ultOnUlt = classifyChildCardProvenance(
      usop,
      undefined,
      "power",
      "ultimate",
    );
    expect(ultOnUlt).toBe("pub:drop-dead-studios");
    expect(
      classifyChildCardProvenance(origBook, undefined, "power", "original"),
    ).toBe("pub:drop-dead-studios");
    expect(
      classifyChildCardProvenance(aprilUltBook, undefined, "power", "ultimate"),
    ).toBe("pub:drop-dead-studios april-fools");

    // Direct-linked Ultimate page stays visible in Original mode, yet publisher hide still works
    const originalMode = {
      ...buildDefaultPreferences(),
      powerEdition: "original" as const,
    };
    expect(isEntryVisibleForPreferences("power", ultOnUlt, originalMode)).toBe(
      true,
    );
    expect(
      isEntryVisibleForPreferences("power", ultOnUlt, {
        ...originalMode,
        hiddenPublishers: ["drop-dead-studios"],
      }),
    ).toBe(false);

    // Cross-edition child cards still emit edition:* tokens
    expect(
      classifyChildCardProvenance(origBook, undefined, "power", "ultimate"),
    ).toBe("pub:drop-dead-studios edition:original");
    expect(
      classifyChildCardProvenance(usop, undefined, "power", "original"),
    ).toBe("pub:drop-dead-studios edition:ultimate");
    expect(
      classifyChildCardProvenance(usop, undefined, "power", undefined),
    ).toBe("pub:drop-dead-studios edition:ultimate");
  });

  it("keeps same-edition class archetype options visible in the opposite edition while filtering cross-edition and editionless-owner options", () => {
    const usop = {
      slug: "ultimate-spheres-of-power",
      publisher: "Drop Dead Studios",
      publishedDate: "2019-12-12",
      edition: "ultimate" as const,
    };
    const origSop = {
      slug: "spheres-of-power",
      publisher: "Drop Dead Studios",
      publishedDate: "2014-09-01",
      edition: "original" as const,
    };
    const ultimateMode = buildDefaultPreferences();
    const originalMode = { ...ultimateMode, powerEdition: "original" as const };

    // Same-edition archetype/ACF on a direct-linked Original class stays visible in Ultimate mode
    const origOnOrig = classifyChildCardProvenance(
      origSop,
      undefined,
      "power",
      "original",
    );
    expect(origOnOrig).toBe("pub:drop-dead-studios");
    expect(
      isEntryVisibleForPreferences("power", origOnOrig, ultimateMode),
    ).toBe(true);

    // Cross-edition archetype on an Ultimate class keeps its edition token and filters out in Ultimate mode
    const origOnUlt = classifyChildCardProvenance(
      origSop,
      undefined,
      "power",
      "ultimate",
    );
    expect(origOnUlt).toBe("pub:drop-dead-studios edition:original");
    expect(isEntryVisibleForPreferences("power", origOnUlt, ultimateMode)).toBe(
      false,
    );
    expect(isEntryVisibleForPreferences("power", origOnUlt, originalMode)).toBe(
      true,
    );

    // Editionless owner (e.g. PF1e base class) keeps edition tokens on both Ultimate and Original options
    const ultOnNeutral = classifyChildCardProvenance(
      usop,
      undefined,
      "power",
      undefined,
    );
    const origOnNeutral = classifyChildCardProvenance(
      origSop,
      undefined,
      "power",
      undefined,
    );
    expect(
      isEntryVisibleForPreferences("power", ultOnNeutral, ultimateMode),
    ).toBe(true);
    expect(
      isEntryVisibleForPreferences("power", ultOnNeutral, originalMode),
    ).toBe(false);
    expect(
      isEntryVisibleForPreferences("power", origOnNeutral, ultimateMode),
    ).toBe(false);
    expect(
      isEntryVisibleForPreferences("power", origOnNeutral, originalMode),
    ).toBe(true);
  });

  it("enforces publisher, april-fools, and edition preferences while keeping core entries visible", () => {
    const defaults = buildDefaultPreferences();
    expect(hasActivePreferenceExclusions(defaults)).toBe(false);
    expect(
      isEntryVisibleForPreferences("power", "pub:studio-m", defaults),
    ).toBe(true);
    expect(
      isEntryVisibleForPreferences(
        "might",
        "pub:drop-dead-studios april-fools",
        defaults,
      ),
    ).toBe(true);
    expect(
      isEntryVisibleForPreferences(
        "power",
        "pub:drop-dead-studios edition:ultimate",
        defaults,
      ),
    ).toBe(true);
    expect(
      isEntryVisibleForPreferences(
        "power",
        "pub:drop-dead-studios edition:original",
        defaults,
      ),
    ).toBe(false);
    expect(
      isEntryVisibleForPreferences(
        "power",
        "pub:drop-dead-studios original",
        defaults,
      ),
    ).toBe(false);

    // Original-only mode (even with all publishers visible) marks exclusions active
    // and enforces mutual exclusion for Power while leaving non-Power systems untouched
    const originalOnly = {
      ...buildDefaultPreferences(),
      powerEdition: "original" as const,
    };
    expect(hasActivePreferenceExclusions(originalOnly)).toBe(true);
    expect(
      isEntryVisibleForPreferences(
        "power",
        "pub:drop-dead-studios edition:ultimate",
        originalOnly,
      ),
    ).toBe(false);
    expect(
      isEntryVisibleForPreferences(
        "Spheres of Power",
        "pub:drop-dead-studios edition:ultimate",
        originalOnly,
      ),
    ).toBe(false);
    expect(
      isEntryVisibleForPreferences(
        "power",
        "pub:drop-dead-studios edition:original",
        originalOnly,
      ),
    ).toBe(true);
    expect(
      isEntryVisibleForPreferences(
        "Spheres of Power",
        "pub:drop-dead-studios edition:original",
        originalOnly,
      ),
    ).toBe(true);
    // Defense-in-depth: non-Power systems ignore edition tokens in both modes
    for (const nonPowerSystem of [
      "champions",
      "Champions of the Spheres",
      "might",
      "Spheres of Might",
      "guile",
      "Spheres of Guile",
      "pf1e",
    ]) {
      expect(
        isEntryVisibleForPreferences(
          nonPowerSystem,
          "pub:drop-dead-studios edition:ultimate",
          originalOnly,
        ),
      ).toBe(true);
      expect(
        isEntryVisibleForPreferences(
          nonPowerSystem,
          "pub:drop-dead-studios edition:original",
          defaults,
        ),
      ).toBe(true);
    }

    savePreferences(
      {
        hiddenPublishers: ["studio-m", "diamond-recreational-studios"],
        showAprilFools: false,
        powerEdition: "original",
        contentScale: 115,
        sphereCardView: "full",
        showRecentHistory: true,
        showUnverifiedImports: false,
      },
      localStorage,
    );

    const prefs = readPreferences(localStorage);
    expect(prefs.contentScale).toBe(115);
    expect(hasActivePreferenceExclusions(prefs)).toBe(true);

    expect(isEntryVisibleForPreferences("power", "pub:studio-m", prefs)).toBe(
      false,
    );
    expect(
      isEntryVisibleForPreferences(
        "guile",
        "pub:diamond-recreational-studios",
        prefs,
      ),
    ).toBe(false);
    expect(
      isEntryVisibleForPreferences(
        "might",
        "pub:drop-dead-studios april-fools",
        prefs,
      ),
    ).toBe(false);
    expect(
      isEntryVisibleForPreferences("power", "pub:drop-dead-studios", prefs),
    ).toBe(true);
    expect(
      isEntryVisibleForPreferences(
        "power",
        "pub:drop-dead-studios original",
        prefs,
      ),
    ).toBe(true);
    expect(isEntryVisibleForPreferences("power", "core", prefs)).toBe(true);
    expect(isEntryVisibleForPreferences("power", undefined, prefs)).toBe(true);
  });

  it("validates contentScale and removes default keys on save/reset", () => {
    expect(normalizeContentScale("85")).toBe(85);
    expect(normalizeContentScale("125")).toBe(125);
    expect(normalizeContentScale("103")).toBe(100);
    expect(normalizeContentScale("200")).toBe(100);
    expect(normalizeContentScale("100px")).toBe(100);

    localStorage.setItem("pref:power-original", "true");
    localStorage.setItem("pref:power-ultimate", "false");
    localStorage.setItem("pref:power-third-party", "false");
    localStorage.setItem("pref:guile-polished", "false");
    localStorage.setItem(PREF_KEYS.hiddenPublishers, '["studio-m"]');
    localStorage.setItem(PREF_KEYS.showAprilFools, "false");
    localStorage.setItem(PREF_KEYS.powerEdition, "original");
    localStorage.setItem(PREF_KEYS.contentScale, "120");
    localStorage.setItem(PREF_KEYS.sphereCardView, "compact");
    localStorage.setItem(PREF_KEYS.showRecentHistory, "false");
    localStorage.setItem(PREF_KEYS.showUnverifiedImports, "true");

    const reset = resetAllPreferences(localStorage);
    expect(reset).toEqual(buildDefaultPreferences());
    expect(localStorage.length).toBe(0);
  });

  it("defaults showUnverifiedImports to false without exclusions and persists only when enabled", () => {
    expect(buildDefaultPreferences().showUnverifiedImports).toBe(false);
    expect(readPreferences(localStorage).showUnverifiedImports).toBe(false);

    const enabledPrefs = {
      ...buildDefaultPreferences(),
      showUnverifiedImports: true,
    };
    expect(hasActivePreferenceExclusions(enabledPrefs)).toBe(false);

    savePreferences(enabledPrefs, localStorage);
    expect(localStorage.getItem(PREF_KEYS.showUnverifiedImports)).toBe("true");
    expect(readPreferences(localStorage).showUnverifiedImports).toBe(true);

    savePreferences(buildDefaultPreferences(), localStorage);
    expect(localStorage.getItem(PREF_KEYS.showUnverifiedImports)).toBeNull();
    expect(readPreferences(localStorage).showUnverifiedImports).toBe(false);

    localStorage.setItem(PREF_KEYS.showUnverifiedImports, "false");
    expect(readPreferences(localStorage).showUnverifiedImports).toBe(false);
  });

  it("validates sphereCardView, defaults to full without exclusions, and removes default key on save", () => {
    expect(DEFAULT_SPHERE_CARD_VIEW).toBe("full");
    expect(buildDefaultPreferences().sphereCardView).toBe("full");
    expect(normalizeSphereCardView("compact")).toBe("compact");
    expect(normalizeSphereCardView(" compact ")).toBe("compact");
    expect(normalizeSphereCardView("full")).toBe("full");
    expect(normalizeSphereCardView("")).toBe("full");
    expect(normalizeSphereCardView(null)).toBe("full");
    expect(normalizeSphereCardView(undefined)).toBe("full");
    expect(normalizeSphereCardView("bogus")).toBe("full");

    const compactPrefs = {
      ...buildDefaultPreferences(),
      sphereCardView: "compact" as const,
    };
    expect(hasActivePreferenceExclusions(compactPrefs)).toBe(false);

    savePreferences(compactPrefs, localStorage);
    expect(localStorage.getItem(PREF_KEYS.sphereCardView)).toBe("compact");
    expect(readPreferences(localStorage).sphereCardView).toBe("compact");

    savePreferences(buildDefaultPreferences(), localStorage);
    expect(localStorage.getItem(PREF_KEYS.sphereCardView)).toBeNull();
    expect(readPreferences(localStorage).sphereCardView).toBe("full");
  });

  it("defaults showRecentHistory to true without exclusions and persists only when disabled", () => {
    expect(buildDefaultPreferences().showRecentHistory).toBe(true);
    expect(readPreferences(localStorage).showRecentHistory).toBe(true);

    const hiddenPrefs = {
      ...buildDefaultPreferences(),
      showRecentHistory: false,
    };
    expect(hasActivePreferenceExclusions(hiddenPrefs)).toBe(false);

    savePreferences(hiddenPrefs, localStorage);
    expect(localStorage.getItem(PREF_KEYS.showRecentHistory)).toBe("false");
    expect(readPreferences(localStorage).showRecentHistory).toBe(false);

    savePreferences(buildDefaultPreferences(), localStorage);
    expect(localStorage.getItem(PREF_KEYS.showRecentHistory)).toBeNull();
    expect(readPreferences(localStorage).showRecentHistory).toBe(true);
  });

  it("migrates legacy per-system and edition keys once and removes them from storage", () => {
    localStorage.setItem("pref:power-original", "true");
    localStorage.setItem("pref:power-ultimate", "false");
    localStorage.setItem("pref:power-polished", "false");
    localStorage.setItem("pref:might-third-party", "false");
    localStorage.setItem("pref:guile-april-fools", "false");

    const migrated = readPreferences(localStorage);
    expect(migrated.powerEdition).toBe("original");
    expect(migrated.showAprilFools).toBe(false);
    expect(migrated.hiddenPublishers).toEqual([
      "diamond-recreational-studios",
      "studio-m",
      "lost-spheres-publishing",
      "legendary-games",
    ]);

    expect(localStorage.getItem("pref:power-original")).toBeNull();
    expect(localStorage.getItem("pref:power-ultimate")).toBeNull();
    expect(localStorage.getItem("pref:power-polished")).toBeNull();
    expect(localStorage.getItem("pref:might-third-party")).toBeNull();
    expect(localStorage.getItem("pref:guile-april-fools")).toBeNull();
    expect(localStorage.getItem(PREF_KEYS.powerEdition)).toBe("original");
    expect(localStorage.getItem(PREF_KEYS.showAprilFools)).toBe("false");

    // Existing new keys take precedence over legacy values while still cleaning up old keys
    localStorage.setItem(PREF_KEYS.hiddenPublishers, '["studio-m"]');
    localStorage.setItem(PREF_KEYS.showAprilFools, "false");
    localStorage.setItem("pref:power-polished", "false");
    localStorage.setItem("pref:power-original", "false");

    const preserved = readPreferences(localStorage);
    expect(preserved.hiddenPublishers).toEqual(["studio-m"]);
    expect(preserved.showAprilFools).toBe(false);
    expect(localStorage.getItem("pref:power-polished")).toBeNull();
    expect(localStorage.getItem("pref:power-original")).toBeNull();
  });

  it("hides disabled cards, empty sections, and matching TOC links in DOM lists", () => {
    document.body.innerHTML = `
      <aside class="toc-sidebar">
        <ul>
          <li><a href="#dds-talent">DDS Talent</a></li>
          <li><a href="#studiom-talent">Studio M Talent</a></li>
        </ul>
      </aside>
      <div class="section-group" id="group-mixed">
        <div class="section-block" id="block-mixed">
          <div class="entry-card-block" id="dds-talent" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios"></div>
          <div class="entry-card-block" id="studiom-talent" data-pref-system="power" data-pref-provenance="pub:studio-m"></div>
        </div>
      </div>
      <div class="section-group" id="group-only-studiom">
        <div class="section-block" id="block-only-studiom">
          <div class="entry-card-block" id="only-studiom-talent" data-pref-system="power" data-pref-provenance="pub:studio-m"></div>
        </div>
      </div>
    `;
    localStorage.setItem(PREF_KEYS.hiddenPublishers, '["studio-m"]');
    const hidden = applyDomPreferenceFilters(readPreferences(localStorage));
    expect(hidden).toBe(2);
    expect(document.getElementById("dds-talent")?.hidden).toBe(false);
    expect(document.getElementById("studiom-talent")?.hidden).toBe(true);
    expect(document.getElementById("block-mixed")?.hidden).toBe(false);
    expect(document.getElementById("block-only-studiom")?.hidden).toBe(true);
    expect(document.getElementById("group-only-studiom")?.hidden).toBe(true);
    expect(
      document
        .querySelector('.toc-sidebar a[href="#studiom-talent"]')
        ?.closest("li")?.hidden,
    ).toBe(true);
  });

  it("hides disabled entries and empty categories inside TableOfContents .toc (#105)", () => {
    document.body.innerHTML = `
      <nav class="toc">
        <ul class="toc-list">
          <li class="toc-group" id="toc-mixed-group">
            <ul class="toc-group-categories">
              <li class="toc-category" id="toc-mixed-cat" data-toc-section="mixed">
                <a href="#mixed" class="toc-cat-link">Mixed</a>
                <div class="toc-sub-list"><div class="toc-sub-inner">
                  <a href="#dds-t" data-toc-item="dds-t">DDS</a>
                  <a href="#studiom-t" data-toc-item="studiom-t">Studio M</a>
                </div></div>
              </li>
            </ul>
          </li>
          <li class="toc-group" id="toc-studiom-group">
            <ul class="toc-group-categories">
              <li class="toc-category" id="toc-studiom-cat" data-toc-section="only-studiom">
                <a href="#only-studiom" class="toc-cat-link">Only Studio M</a>
                <div class="toc-sub-list"><div class="toc-sub-inner">
                  <a href="#only-studiom-t" data-toc-item="only-studiom-t">Only Studio M Talent</a>
                </div></div>
              </li>
            </ul>
          </li>
        </ul>
      </nav>
      <div class="entry-card-block" id="dds-t" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios"></div>
      <div class="entry-card-block" id="studiom-t" data-pref-system="power" data-pref-provenance="pub:studio-m"></div>
      <div class="entry-card-block" id="only-studiom-t" data-pref-system="power" data-pref-provenance="pub:studio-m"></div>
    `;
    localStorage.setItem(PREF_KEYS.hiddenPublishers, '["studio-m"]');
    applyDomPreferenceFilters(readPreferences(localStorage));

    expect(
      document.querySelector<HTMLElement>('[data-toc-item="dds-t"]')?.hidden,
    ).toBe(false);
    expect(
      document.querySelector<HTMLElement>('[data-toc-item="studiom-t"]')
        ?.hidden,
    ).toBe(true);
    expect(document.getElementById("toc-mixed-cat")?.hidden).toBe(false);
    expect(document.getElementById("toc-studiom-cat")?.hidden).toBe(true);
    expect(document.getElementById("toc-studiom-group")?.hidden).toBe(true);

    // Re-enabling publishers unhides previously hidden cards and TOC entries
    localStorage.removeItem(PREF_KEYS.hiddenPublishers);
    expect(applyDomPreferenceFilters(readPreferences(localStorage))).toBe(0);
    expect(document.getElementById("studiom-t")?.hidden).toBe(false);
    expect(document.getElementById("toc-studiom-cat")?.hidden).toBe(false);
    expect(document.getElementById("toc-studiom-group")?.hidden).toBe(false);

    // Subsequent default-preference passes short-circuit without dispatching
    let dispatched = 0;
    const onApplied = () => {
      dispatched += 1;
    };
    document.addEventListener("spheres:preferences-applied", onApplied);
    expect(applyDomPreferenceFilters(buildDefaultPreferences())).toBe(0);
    document.removeEventListener("spheres:preferences-applied", onApplied);
    expect(dispatched).toBe(0);
  });

  it("enforces mutually exclusive Power edition visibility in DOM card lists without hiding non-Power cards", () => {
    document.body.innerHTML = `
      <div class="section-block" id="block-editions">
        <div class="entry-card-block" id="ult-card" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:ultimate"></div>
        <div class="entry-card-block" id="orig-card" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:original"></div>
        <div class="entry-card-block" id="shared-card" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios"></div>
        <div class="entry-card-block" id="champ-card" data-pref-system="champions" data-pref-provenance="pub:drop-dead-studios"></div>
      </div>
    `;
    const hiddenMap = () => ({
      ult: document.getElementById("ult-card")?.hidden,
      orig: document.getElementById("orig-card")?.hidden,
      shared: document.getElementById("shared-card")?.hidden,
      champ: document.getElementById("champ-card")?.hidden,
    });

    // Default Ultimate mode hides edition:original and keeps edition:ultimate + shared + champions
    expect(applyDomPreferenceFilters(buildDefaultPreferences())).toBe(1);
    expect(hiddenMap()).toEqual({
      ult: false,
      orig: true,
      shared: false,
      champ: false,
    });

    // Switching to Original mode hides edition:ultimate and reveals edition:original
    const originalPrefs = {
      ...buildDefaultPreferences(),
      powerEdition: "original" as const,
    };
    expect(applyDomPreferenceFilters(originalPrefs)).toBe(1);
    expect(hiddenMap()).toEqual({
      ult: true,
      orig: false,
      shared: false,
      champ: false,
    });

    // Switching back to Ultimate reverses cleanly
    expect(applyDomPreferenceFilters(buildDefaultPreferences())).toBe(1);
    expect(hiddenMap()).toEqual({
      ult: false,
      orig: true,
      shared: false,
      champ: false,
    });
  });

  it("documents all active pref:* keys in privacy.md and removes retired keys", () => {
    const prefsPage = readFileSync(
      path.resolve(
        process.cwd(),
        "sites/spheres/src/pages/preferences/index.astro",
      ),
      "utf8",
    );
    const privacy = readFileSync(
      path.resolve(
        process.cwd(),
        "sites/spheres/src/content/__built-in__/articles/privacy.md",
      ),
      "utf8",
    );
    expect(prefsPage).not.toContain("wip-notice");
    expect(prefsPage).not.toContain("do not yet actively filter");
    expect(privacy).toContain("pref:hidden-publishers");
    expect(privacy).toContain("pref:show-april-fools");
    expect(privacy).toContain("pref:power-edition");
    expect(privacy).toContain("pref:content-scale");
    expect(privacy).toContain("sw_ui");
    expect(privacy).toContain("pref:sphere-card-view");
    expect(privacy).toContain("pref:show-recent-history");
    expect(privacy).toContain("pref:show-unverified-imports");
    expect(privacy).not.toContain("pref:*-third-party");
    expect(privacy).not.toContain("pref:*-polished");
    expect(privacy).not.toContain("pref:power-original");
  });
});

describe("Polished default Power edition", () => {
  afterEach(() => {
    localStorage.clear();
    document.body.innerHTML = "";
  });

  const prefs = (
    powerEdition: PowerEdition,
    hiddenPublishers: string[] = [],
  ) => ({ ...buildDefaultPreferences(), powerEdition, hiddenPublishers });

  const visible = (token: string, p: ReturnType<typeof prefs>) =>
    isEntryVisibleForPreferences("power", token, p);

  it("defaults to Polished without active exclusions", () => {
    expect(DEFAULT_POWER_EDITION).toBe("polished");
    expect(buildDefaultPreferences().powerEdition).toBe("polished");
    expect(hasActivePreferenceExclusions(buildDefaultPreferences())).toBe(
      false,
    );
    expect(hasActivePreferenceExclusions(prefs("ultimate"))).toBe(true);
    expect(hasActivePreferenceExclusions(prefs("original"))).toBe(true);
  });

  it.each([
    ["polished", "edition:polished", true],
    ["polished", "edition:ultimate", true],
    ["polished", "edition:original", false],
    ["polished", "original", false],
    ["ultimate", "edition:polished", false],
    ["ultimate", "edition:ultimate", true],
    ["ultimate", "edition:original", false],
    ["original", "edition:polished", false],
    ["original", "edition:ultimate", false],
    ["original", "edition:original", true],
    ["original", "original", true],
  ] as const)("%s mode: %s visible = %s", (mode, token, expected) => {
    expect(visible(`pub:drop-dead-studios ${token}`, prefs(mode))).toBe(
      expected,
    );
  });

  it("hides superseded Ultimate entries only in Polished mode", () => {
    const token = "pub:drop-dead-studios edition:ultimate superseded:polished";
    expect(visible(token, prefs("polished"))).toBe(false);
    expect(visible(token, prefs("ultimate"))).toBe(true);
    // Original mode hides the Ultimate edition token itself.
    expect(visible(token, prefs("original"))).toBe(false);
  });

  it("restores plain Ultimate entries when the Polished publisher is hidden", () => {
    const hidden = prefs("polished", [DRS_PUBLISHER_SLUG]);
    expect(
      visible(
        "pub:drop-dead-studios edition:ultimate superseded:polished",
        hidden,
      ),
    ).toBe(true);
    expect(visible(`pub:${DRS_PUBLISHER_SLUG} edition:polished`, hidden)).toBe(
      false,
    );
  });

  it("ignores edition tokens for non-Power systems", () => {
    for (const mode of ["polished", "ultimate", "original"] as const) {
      expect(
        isEntryVisibleForPreferences(
          "might",
          "pub:x edition:polished superseded:polished edition:original",
          prefs(mode),
        ),
      ).toBe(true);
    }
  });

  it("emits superseded:polished only when requested", () => {
    const book = {
      slug: "ultimate-spheres-of-power",
      publisher: "Drop Dead Studios",
      publishedDate: "2019-01-01",
      edition: "ultimate" as const,
    };
    expect(classifyEntryProvenance(book, undefined, "power")).toBe(
      "pub:drop-dead-studios edition:ultimate",
    );
    expect(
      classifyEntryProvenance(book, undefined, "power", {
        supersededByPolished: true,
      }),
    ).toBe("pub:drop-dead-studios edition:ultimate superseded:polished");
    expect(
      classifyChildCardProvenance(book, undefined, "power", "ultimate", true),
    ).toBe("pub:drop-dead-studios superseded:polished");
  });

  it("saves non-default editions, removes the key for Polished, and round-trips", () => {
    savePreferences(prefs("ultimate"), localStorage);
    expect(localStorage.getItem(PREF_KEYS.powerEdition)).toBe("ultimate");
    expect(readPreferences(localStorage).powerEdition).toBe("ultimate");

    savePreferences(prefs("original"), localStorage);
    expect(localStorage.getItem(PREF_KEYS.powerEdition)).toBe("original");
    expect(readPreferences(localStorage).powerEdition).toBe("original");

    savePreferences(prefs("polished"), localStorage);
    expect(localStorage.getItem(PREF_KEYS.powerEdition)).toBeNull();
    expect(readPreferences(localStorage).powerEdition).toBe("polished");
  });

  it("ignores an unknown stored edition and keeps the legacy Original migration", () => {
    localStorage.setItem(PREF_KEYS.powerEdition, "bogus");
    expect(readPreferences(localStorage).powerEdition).toBe("polished");
    localStorage.clear();
    localStorage.setItem("pref:power-original", "true");
    expect(readPreferences(localStorage).powerEdition).toBe("original");
  });

  it("hides cards by edition and superseded tokens in DOM lists across all three modes", () => {
    document.body.innerHTML = `
      <div class="section-block">
        <div class="entry-card-block" id="pol" data-pref-system="power" data-pref-provenance="pub:diamond-recreational-studios edition:polished"></div>
        <div class="entry-card-block" id="ult" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:ultimate"></div>
        <div class="entry-card-block" id="sup" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:ultimate superseded:polished"></div>
        <div class="entry-card-block" id="orig" data-pref-system="power" data-pref-provenance="pub:drop-dead-studios edition:original"></div>
      </div>
    `;
    const hidden = () =>
      ["pol", "ult", "sup", "orig"].filter(
        (id) => document.getElementById(id)?.hidden,
      );

    // Default Polished mode runs the pass because tokens are present.
    applyDomPreferenceFilters(buildDefaultPreferences());
    expect(hidden()).toEqual(["sup", "orig"]);

    applyDomPreferenceFilters(prefs("ultimate"));
    expect(hidden()).toEqual(["pol", "orig"]);

    applyDomPreferenceFilters(prefs("original"));
    expect(hidden()).toEqual(["pol", "ult", "sup"]);

    // Hiding the rework publisher in Polished mode restores the Ultimate entry.
    applyDomPreferenceFilters(prefs("polished", [DRS_PUBLISHER_SLUG]));
    expect(hidden()).toEqual(["pol", "orig"]);
  });

  it("documents the Polished default and removal of the key in privacy.md", () => {
    const privacy = readFileSync(
      path.resolve(
        process.cwd(),
        "sites/spheres/src/content/__built-in__/articles/privacy.md",
      ),
      "utf8",
    );
    expect(privacy).toMatch(/pref:power-edition[\s\S]*ultimate[\s\S]*original/);
    expect(privacy).toContain("default Polished mode");
  });

  it('ensures layered styles hide [data-pref-hidden="true"] and .sphere-badge[hidden] cards', () => {
    const globalCss = readLayeredCss();
    expect(globalCss).toMatch(
      /\[data-pref-hidden="true"\][^{]*\{\s*(?:\/\*[\s\S]*?\*\/\s*)?display:\s*none(?:\s*!important)?;/,
    );
    expect(globalCss).toMatch(
      /\.sphere-badge\[hidden\][^{]*\{\s*(?:\/\*[\s\S]*?\*\/\s*)?display:\s*none(?:\s*!important)?;/,
    );
  });

  it("matches isEntryVisibleForPreferences across all Pagefind native visibility filter combinations", () => {
    const samples: Array<{ system: string; provenance: string }> = [
      { system: "power", provenance: "core" },
      { system: "might", provenance: "pub:drop-dead-studios" },
      { system: "guile", provenance: "pub:studio-m april-fools" },
      {
        system: "power",
        provenance: "pub:diamond-recreational-studios edition:polished",
      },
      { system: "power", provenance: "pub:drop-dead-studios edition:ultimate" },
      {
        system: "power",
        provenance:
          "pub:drop-dead-studios edition:ultimate superseded:polished",
      },
      { system: "power", provenance: "pub:drop-dead-studios edition:original" },
      {
        system: "power",
        provenance: "pub:studio-m april-fools edition:ultimate",
      },
    ];

    const prefVariants = [
      buildDefaultPreferences(),
      { ...buildDefaultPreferences(), powerEdition: "ultimate" as const },
      { ...buildDefaultPreferences(), powerEdition: "original" as const },
      { ...buildDefaultPreferences(), hiddenPublishers: [DRS_PUBLISHER_SLUG] },
      {
        ...buildDefaultPreferences(),
        hiddenPublishers: ["studio-m"],
        showAprilFools: false,
      },
      {
        ...buildDefaultPreferences(),
        powerEdition: "original" as const,
        hiddenPublishers: ["drop-dead-studios"],
        showAprilFools: false,
      },
    ];

    const matchesNativeFilters = (
      pageFilters: string[],
      queryFilters: ReturnType<typeof buildPagefindPreferenceFilters>,
    ): boolean => {
      const byFacet = new Map<string, Set<string>>();
      for (const pair of pageFilters) {
        const idx = pair.indexOf(":");
        const facet = pair.slice(0, idx);
        const value = pair.slice(idx + 1);
        if (!byFacet.has(facet)) byFacet.set(facet, new Set());
        byFacet.get(facet)?.add(value);
      }
      for (const [facet, cond] of Object.entries(queryFilters)) {
        const values = byFacet.get(facet) ?? new Set<string>();
        if (typeof cond === "string") {
          if (!values.has(cond)) return false;
        } else if (!Array.isArray(cond) && cond.none) {
          if (cond.none.some((disallowed) => values.has(disallowed))) {
            return false;
          }
        }
      }
      return true;
    };

    for (const prefs of prefVariants) {
      const native = buildPagefindPreferenceFilters(prefs);
      for (const sample of samples) {
        const pageFilters = buildPagefindFilters({
          system: sample.system,
          provenance: sample.provenance,
        });
        expect(matchesNativeFilters(pageFilters, native)).toBe(
          isEntryVisibleForPreferences(sample.system, sample.provenance, prefs),
        );
      }
    }
  });

  it("memoizes repeated default readPreferences() calls within a filter pass and invalidates on savePreferences", () => {
    localStorage.clear();
    localStorage.setItem(PREF_KEYS.powerEdition, "ultimate");
    const getSpy = vi.spyOn(Storage.prototype, "getItem");

    try {
      for (let i = 0; i < 100; i++) {
        expect(
          readPreferences(undefined, { includeUiCookie: false }).powerEdition,
        ).toBe("ultimate");
      }
      const readsBeforeSave = getSpy.mock.calls.length;
      expect(readsBeforeSave).toBeLessThan(25);

      savePreferences({
        ...buildDefaultPreferences(),
        powerEdition: "original",
      });
      expect(
        readPreferences(undefined, { includeUiCookie: false }).powerEdition,
      ).toBe("original");
    } finally {
      getSpy.mockRestore();
      localStorage.clear();
    }
  });
});
