/**
 * Shared cascade layer names matching `layers.css` and `Base.astro`'s inline
 * `@layer reset, tokens, base, prose, layout, components, utilities, overrides;`
 * declaration. Exported as plain constants (rather than `globalLayer()` in a
 * `.css.ts` module) so Vanilla Extract emits `@layer <name> { ... }` blocks
 * inside consumer stylesheets without emitting a standalone 36 B CSS request.
 */
export const tokensLayer = "tokens";
export const componentsLayer = "components";
/** @public */
export const utilitiesLayer = "utilities";
