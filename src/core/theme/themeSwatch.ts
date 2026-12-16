// Mini palette preview shared by the header theme modal (client-rendered) and
// the /preferences/ picker (server-rendered). Colors come only from theme
// tokens, passed to global.css through --sw-* custom properties.

import { wikiThemeConfig } from "virtual:wiki-config/theme";
import { sanitizeHex, type ThemeTokenRecord } from "@/core/theme/themeRuntime";

const SWATCH_VARS: readonly (readonly [string, string])[] = [
  ["--sw-bg", "--clr-bg"],
  ["--sw-surface", "--clr-surface"],
  ["--sw-border", "--clr-border"],
  ["--sw-brand", "--clr-brand"],
  ...wikiThemeConfig.systemAccents.map(
    (accent) => [`--sw-${accent.cssKey}`, accent.cssVar] as const,
  ),
];

const SWATCH_DOTS = wikiThemeConfig.systemAccents
  .map((accent) => `<i class="sw-${accent.cssKey}"></i>`)
  .join("");

const SWATCH_BODY =
  '<span class="theme-swatch-panel"><span class="theme-swatch-brand"></span>' +
  `<span class="theme-swatch-dots">${SWATCH_DOTS}</span></span>`;

/** Safe HTML for one swatch: every interpolated value is a validated hex. */
export function themeSwatchHtml(tokens: Readonly<ThemeTokenRecord>): string {
  const style = SWATCH_VARS.map(
    ([name, key]) => `${name}:${sanitizeHex(tokens[key]) ?? "transparent"}`,
  ).join(";");
  return `<span class="theme-swatch" aria-hidden="true" style="${style}">${SWATCH_BODY}</span>`;
}
