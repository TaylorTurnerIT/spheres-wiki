import { recipe } from "@vanilla-extract/recipes";
import { componentsLayer } from "./cascadeLayers.css";
import { themeVars } from "./themeContract.css";

/**
 * SSR-only Vanilla Extract recipe for `EntryCard.astro`.
 *
 * Enforced SSR-only by `scripts/lib/layer-boundaries.mjs` (`client-no-ve-recipes`)
 * so `@vanilla-extract/recipes` never enters client JS bundles.
 */
export const entryCardRecipe = recipe({
  base: {
    "@layer": {
      [componentsLayer]: {
        position: "relative",
        borderRadius: themeVars.radius.default,
      },
    },
  },
  variants: {
    collapsible: {
      false: {},
      true: {},
    },
  },
  defaultVariants: {
    collapsible: false,
  },
});
