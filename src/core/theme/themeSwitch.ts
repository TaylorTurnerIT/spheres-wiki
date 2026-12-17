// Page-level theme switching shared by the header modal, /preferences/, and the
// Theme Builder. Keep this free of the color-math modules: it ships on every page.

import { wikiThemeConfig } from "virtual:wiki-config/theme";
import { syncSharedUiCookie } from "@/core/lib/preferencesUi";
import {
  applyThemeToDocument,
  type CustomThemeRecord,
  type ResolvedThemeSelection,
  readSavedCustomTheme,
  readSavedThemePreference,
  resolveThemeMode,
  saveThemePreference,
} from "@/core/theme/themeRuntime";

export const THEME_CHANGE_EVENT = "spheres:theme-change";
export const CUSTOM_THEME_EVENT = "spheres:custom-theme-change";

interface ThemeState {
  selection: ResolvedThemeSelection;
  customRecord: CustomThemeRecord | null;
}

type ViewTransitionLike = {
  finished?: Promise<unknown>;
  skipTransition?: () => void;
};

let activeThemeTransition: ViewTransitionLike | null = null;

function matches(query: string): boolean {
  return window.matchMedia?.(query).matches ?? false;
}

function prefersDarkMode(): boolean {
  return matches("(prefers-color-scheme: dark)");
}

export function readThemeState(): ThemeState {
  const customRecord = readSavedCustomTheme();
  const selection = resolveThemeMode(
    readSavedThemePreference(),
    prefersDarkMode(),
    customRecord,
  );
  return { selection, customRecord };
}

/** The picker value that represents the active selection. */
export function themeChoice(selection: ResolvedThemeSelection): string {
  return selection.mode === "system" ? "system" : selection.themeId;
}

export function isThemeChoice(value: string): boolean {
  return (
    value === "system" ||
    value === "custom" ||
    Object.hasOwn(wikiThemeConfig.themeById, value)
  );
}

/** Label for the "Match System" control, such as "System (Dark Night)". */
export function systemThemeLabel(): string {
  const id = prefersDarkMode()
    ? wikiThemeConfig.defaultDarkTheme
    : wikiThemeConfig.defaultLightTheme;
  return `System (${wikiThemeConfig.themeById[id].label})`;
}

export function themeLabel({ selection, customRecord }: ThemeState): string {
  if (selection.themeId === "custom") return customRecord?.name ?? "Custom";
  return (
    wikiThemeConfig.themeById[selection.themeId]?.label ?? selection.themeId
  );
}

function headerIconClass({ selection }: ThemeState): string {
  if (selection.polarity === "light") return "theme-icon-light";
  const variant = wikiThemeConfig.themeById[selection.themeId]?.heroVariant;
  return variant === "parchment" ? "theme-icon-parchment" : "theme-icon-night";
}

function syncHeaderButton(state: ThemeState): void {
  const button = document.getElementById("theme-cycle-btn");
  if (!button) return;
  button.setAttribute(
    "aria-label",
    `Color theme: ${themeLabel(state)}. Open theme picker.`,
  );
  const iconClass = headerIconClass(state);
  for (const icon of button.querySelectorAll<SVGElement>(".theme-icon")) {
    icon.toggleAttribute("data-hidden", !icon.classList.contains(iconClass));
  }
}

function applyState(state: ThemeState): void {
  applyThemeToDocument(
    document.documentElement,
    state.selection,
    state.customRecord,
  );
  syncHeaderButton(state);
}

/** Re-apply the saved preference to the document and header button. */
export function syncCurrentTheme(): void {
  applyState(readThemeState());
}

function commitThemeChoice(value: string): void {
  saveThemePreference(value);
  syncSharedUiCookie({ theme: value }, wikiThemeConfig.sharedCookieDomain);
  const customRecord = readSavedCustomTheme();
  applyState({
    selection: resolveThemeMode(value, prefersDarkMode(), customRecord),
    customRecord,
  });
}

function commitWithoutTransition(value: string): void {
  const root = document.documentElement;
  root.classList.add("theme-switching");
  commitThemeChoice(value);
  requestAnimationFrame(() => {
    root.classList.remove("theme-switching");
  });
}

/** Switch themes with one page-wide cross-fade (#56). */
export function switchThemeCoordinated(value: string): void {
  const root = document.documentElement;
  activeThemeTransition?.skipTransition?.();
  activeThemeTransition = null;

  const start = (
    document as Document & {
      startViewTransition?: (update: () => void) => ViewTransitionLike;
    }
  ).startViewTransition;
  if (
    typeof start !== "function" ||
    matches("(prefers-reduced-motion: reduce)")
  ) {
    commitWithoutTransition(value);
    return;
  }

  const transition = start.call(document, () => {
    root.classList.add("theme-switching");
    commitThemeChoice(value);
  });
  activeThemeTransition = transition;
  transition.finished?.finally(() => {
    if (activeThemeTransition === transition) activeThemeTransition = null;
    root.classList.remove("theme-switching");
  });
}

/**
 * Ask the header runtime to switch themes. The change applies directly when no
 * runtime is listening.
 */
export function requestThemeChange(value: string): void {
  const event = new CustomEvent(THEME_CHANGE_EVENT, {
    detail: { theme: value },
    cancelable: true,
  });
  document.dispatchEvent(event);
  if (!event.defaultPrevented) commitThemeChoice(value);
}
