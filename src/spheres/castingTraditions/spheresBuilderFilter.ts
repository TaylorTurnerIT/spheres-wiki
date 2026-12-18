// Spheres Wiki preference-aware store filter for `traditionBuilderClient.ts`.
// Keeps `contentPreferences` and 3-edition `PowerEdition` filtering out of the
// ruleset-agnostic Tradition Builder client module.

import type { BuilderStore } from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import type { BuilderStoreFilter } from "@spheres-wiki/spheres/castingTraditions/traditionBuilderClient";
import { filterBuilderStoreForPreferences } from "@/spheres/castingTraditions/builderHelpers";
import {
  type ContentPreferences,
  readPreferences,
} from "@/spheres/lib/contentPreferences";

function prefsSignature(prefs: ContentPreferences): string {
  return JSON.stringify([
    prefs.powerEdition,
    prefs.showAprilFools,
    [...prefs.hiddenPublishers].sort(),
  ]);
}

export const spheresBuilderStoreFilter: BuilderStoreFilter = {
  getSignature() {
    return prefsSignature(readPreferences());
  },
  filterStore(rawStore: BuilderStore) {
    return filterBuilderStoreForPreferences(rawStore, readPreferences());
  },
  subscribe(onChange: () => void, signal: AbortSignal) {
    document.addEventListener("spheres:preferences-applied", onChange, {
      signal,
    });
    window.addEventListener(
      "storage",
      (event) => {
        if (!event.key || event.key.startsWith("pref:")) {
          onChange();
        }
      },
      { signal },
    );
    const editionObserver = new MutationObserver(onChange);
    editionObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-power-edition"],
    });
    signal.addEventListener("abort", () => editionObserver.disconnect(), {
      once: true,
    });
  },
};
