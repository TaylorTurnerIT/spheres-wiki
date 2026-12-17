import { style } from "@vanilla-extract/css";
import { componentsLayer } from "@/core/styles/layers.css";

/**
 * Typed Vanilla Extract styles for `TagBadge.astro`.
 *
 * Moving `.talent-tag-system` out of `TagBadge.astro`'s `<style>` eliminates
 * `data-astro-cid-*` attribute overhead across thousands of repeated tag badges
 * while keeping the semantic tag wrapper + `data-tag` hooks intact.
 */
export const tagSystemClass = style({
  "@layer": {
    [componentsLayer]: {
      fontWeight: 400,
      fontStyle: "italic",
      opacity: 0.75,
    },
  },
});
