// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import {
  buildDefaultPreferences,
  classifyBookProvenance,
  compactProvenance,
  hasActivePreferenceExclusions,
  isEntryVisibleForPreferences,
  readPreferences,
} from "../../src/lib/contentPreferences";
import { applyDomPreferenceFilters } from "../../src/lib/preferencesDomClient";

function loadBook(slug: string) {
  const file = path.resolve(process.cwd(), "src/content", slug, "_book.yaml");
  const raw = parseYaml(readFileSync(file, "utf8")) as Record<string, string>;
  return {
    slug,
    publisher: raw.publisher,
    publishedDate: String(raw.publishedDate ?? ""),
  };
}

describe("content preferences provenance & filtering (#46)", () => {
  afterEach(() => {
    localStorage.clear();
    document.body.innerHTML = "";
  });

  it("classifies real Official, Polished, Third-Party, April Fools, and Core/Unknown books", () => {
    expect(classifyBookProvenance(loadBook("ultimate-spheres-of-power"))).toBe(
      "official",
    );
    expect(classifyBookProvenance(loadBook("spheres-of-might"))).toBe(
      "official",
    );
    expect(
      classifyBookProvenance(
        loadBook("diamond-spheres-erudition-and-esoterica"),
      ),
    ).toBe("polished");
    expect(
      classifyBookProvenance(loadBook("diamond-spheres-thaumic-potential")),
    ).toBe("polished");
    expect(classifyBookProvenance(loadBook("barons-imposing-mausoleum"))).toBe(
      "third-party",
    );
    expect(classifyBookProvenance(loadBook("spheres-of-akasha"))).toBe(
      "third-party",
    );
    expect(
      classifyBookProvenance(loadBook("arcforge-players-compendium")),
    ).toBe("third-party");
    expect(classifyBookProvenance(loadBook("catgirl-handbook"))).toBe(
      "april-fools",
    );
    expect(classifyBookProvenance(loadBook("jesters-handbook"))).toBe(
      "april-fools",
    );
    expect(classifyBookProvenance(loadBook("__built-in__"))).toBe("core");
    expect(classifyBookProvenance(undefined)).toBe("core");
    expect(
      classifyBookProvenance({
        slug: "mystery-book",
        publisher: "",
        publishedDate: "2025-01-01",
      }),
    ).toBe("core");
    expect(compactProvenance("official")).toBeUndefined();
    expect(compactProvenance("core")).toBeUndefined();
    expect(compactProvenance("third-party")).toBe("third-party");
  });

  it("enforces per-system preferences while keeping defaults and unknown entries visible", () => {
    const defaults = buildDefaultPreferences();
    expect(hasActivePreferenceExclusions(defaults)).toBe(false);
    expect(isEntryVisibleForPreferences("power", "third-party", defaults)).toBe(
      true,
    );
    expect(isEntryVisibleForPreferences("guile", "polished", defaults)).toBe(
      true,
    );
    expect(isEntryVisibleForPreferences("might", "april-fools", defaults)).toBe(
      true,
    );

    localStorage.setItem("pref:power-third-party", "false");
    localStorage.setItem("pref:guile-polished", "false");
    localStorage.setItem("pref:might-april-fools", "false");
    const prefs = readPreferences(localStorage);
    expect(hasActivePreferenceExclusions(prefs)).toBe(true);

    expect(
      isEntryVisibleForPreferences("Spheres of Power", "third-party", prefs),
    ).toBe(false);
    expect(
      isEntryVisibleForPreferences("Spheres of Might", "third-party", prefs),
    ).toBe(true);
    expect(isEntryVisibleForPreferences("guile", "polished", prefs)).toBe(
      false,
    );
    expect(isEntryVisibleForPreferences("might", "polished", prefs)).toBe(true);
    expect(isEntryVisibleForPreferences("might", "april-fools", prefs)).toBe(
      false,
    );
    expect(isEntryVisibleForPreferences("power", "april-fools", prefs)).toBe(
      true,
    );
    expect(isEntryVisibleForPreferences("power", "core", prefs)).toBe(true);
    expect(isEntryVisibleForPreferences("power", undefined, prefs)).toBe(true);
  });

  it("hides disabled cards, empty sections, and matching TOC links in DOM lists", () => {
    document.body.innerHTML = `
      <aside class="toc-sidebar">
        <ul>
          <li><a href="#official-talent">Official Talent</a></li>
          <li><a href="#third-party-talent">3PP Talent</a></li>
        </ul>
      </aside>
      <div class="section-group" id="group-mixed">
        <div class="section-block" id="block-mixed">
          <div class="entry-card-block" id="official-talent"></div>
          <div class="entry-card-block" id="third-party-talent" data-pref-system="power" data-pref-provenance="third-party"></div>
        </div>
      </div>
      <div class="section-group" id="group-only-3pp">
        <div class="section-block" id="block-only-3pp">
          <div class="entry-card-block" id="only-3pp-talent" data-pref-system="power" data-pref-provenance="third-party"></div>
        </div>
      </div>
    `;
    localStorage.setItem("pref:power-third-party", "false");
    const hidden = applyDomPreferenceFilters(readPreferences(localStorage));
    expect(hidden).toBe(2);
    expect(document.getElementById("official-talent")?.hidden).toBe(false);
    expect(document.getElementById("third-party-talent")?.hidden).toBe(true);
    expect(document.getElementById("block-mixed")?.hidden).toBe(false);
    expect(document.getElementById("block-only-3pp")?.hidden).toBe(true);
    expect(document.getElementById("group-only-3pp")?.hidden).toBe(true);
    expect(
      document
        .querySelector('.toc-sidebar a[href="#third-party-talent"]')
        ?.closest("li")?.hidden,
    ).toBe(true);
  });

  it("removes the Preferences WIP notice and documents all pref:* keys in privacy.md", () => {
    const prefsPage = readFileSync(
      path.resolve(process.cwd(), "src/pages/preferences/index.astro"),
      "utf8",
    );
    const privacy = readFileSync(
      path.resolve(
        process.cwd(),
        "src/content/__built-in__/articles/privacy.md",
      ),
      "utf8",
    );
    expect(prefsPage).not.toContain("wip-notice");
    expect(prefsPage).not.toContain("do not yet actively filter");
    expect(privacy).toContain("pref:*-third-party");
    expect(privacy).toContain("pref:*-april-fools");
  });
});
