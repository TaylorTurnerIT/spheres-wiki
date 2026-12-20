// Tiny client-safe constants shared by contentPreferences.ts so client bundles
// never pull site.ts, changelog.ts, or wiki.theme.config.ts onto every route.

export const SPHERES_SYSTEM_IDS = [
  "power",
  "might",
  "guile",
  "champions",
] as const;

export const SPHERES_SYSTEM_ALIASES: ReadonlyMap<string, string> = new Map([
  ["power", "power"],
  ["spheres of power", "power"],
  ["might", "might"],
  ["spheres of might", "might"],
  ["guile", "guile"],
  ["spheres of guile", "guile"],
  ["champions", "champions"],
  ["champions of the spheres", "champions"],
  ["champ", "champions"],
]);

export const SHARED_UI_COOKIE_DOMAIN = "spheres.wiki";
