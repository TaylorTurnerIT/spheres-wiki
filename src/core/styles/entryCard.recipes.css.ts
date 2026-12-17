import { recipe } from "@vanilla-extract/recipes";
import { componentsLayer } from "@/core/styles/layers.css";
import { themeVars } from "@/core/styles/themeContract.css";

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
