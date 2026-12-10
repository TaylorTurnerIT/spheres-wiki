// Mini palette preview shared by the header theme modal (client-rendered) and
// the /preferences/ picker (server-rendered). Colors come only from theme
// tokens, passed to global.css through --sw-* custom properties.

import type { ThemeTokenKey, ThemeTokenRecord } from "@/config/themes";
import { sanitizeHex } from "@/lib/themeRuntime";

const SWATCH_VARS: readonly (readonly [string, ThemeTokenKey])[] = [
  ["--sw-bg", "--clr-bg"],
  ["--sw-surface", "--clr-surface"],
  ["--sw-border", "--clr-border"],
  ["--sw-brand", "--clr-brand"],
  ["--sw-power", "--clr-power"],
  ["--sw-might", "--clr-might"],
  ["--sw-guile", "--clr-guile"],
  ["--sw-champ", "--clr-champ"],
];

const SWATCH_BODY =
  '<span class="theme-swatch-panel"><span class="theme-swatch-brand"></span>' +
  '<span class="theme-swatch-dots"><i class="sw-power"></i><i class="sw-might"></i>' +
  '<i class="sw-guile"></i><i class="sw-champ"></i></span></span>';

/** Safe HTML for one swatch: every interpolated value is a validated hex. */
export function themeSwatchHtml(tokens: Readonly<ThemeTokenRecord>): string {
  const style = SWATCH_VARS.map(
    ([name, key]) => `${name}:${sanitizeHex(tokens[key]) ?? "transparent"}`,
  ).join(";");
  return `<span class="theme-swatch" aria-hidden="true" style="${style}">${SWATCH_BODY}</span>`;
}
