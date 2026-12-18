import { themeSwatchHtml } from "@spheres-wiki/core/theme/themeSwatch";
import {
  CUSTOM_THEME_EVENT,
  isThemeChoice,
  readThemeState,
  requestThemeChange,
  systemThemeLabel,
  themeChoice,
  themeLabel,
} from "@spheres-wiki/core/theme/themeSwitch";
import {
  CONTENT_SCALE_STEPS,
  type ContentPreferences,
  DEFAULT_CONTENT_SCALE,
  DRS_PUBLISHER_SLUG,
  normalizeContentScale,
  normalizeSphereCardView,
  readPreferences,
  resetAllPreferences,
  type SphereCardView,
  savePreferences,
} from "@/spheres/lib/contentPreferences";
import {
  dispatchUnverifiedImportsChanged,
  syncUnverifiedImportsAttribute,
} from "@/spheres/lib/importQueueNavClient";
import type { PowerEdition } from "@/spheres/types";

interface PageContext {
  root: HTMLElement;
  signal: AbortSignal;
  prefs: ContentPreferences;
}

/** Each binder wires one control group and returns its re-render function. */
type Binder = (page: PageContext) => () => void;

function find<T extends Element>(
  page: PageContext,
  selector: string,
): T | null {
  return page.root.querySelector<T>(selector);
}

function findAll<T extends Element>(page: PageContext, selector: string): T[] {
  return Array.from(page.root.querySelectorAll<T>(selector));
}

function onEvent(
  page: PageContext,
  target: EventTarget | null,
  type: string,
  handler: (event: Event) => void,
  capture = false,
): void {
  target?.addEventListener(type, handler, { signal: page.signal, capture });
}

function syncCustomOption(page: PageContext): void {
  const option = find<HTMLElement>(page, "[data-pref-custom-theme]");
  if (!option) return;
  const record = readThemeState().customRecord;
  option.hidden = !record;
  if (!record) return;
  const name = option.querySelector("[data-pref-custom-name]");
  if (name) name.textContent = record.name;
  const swatch = option.querySelector("[data-pref-custom-swatch]");
  if (swatch) swatch.innerHTML = themeSwatchHtml(record.tokens);
}

const bindTheme: Binder = (page) => {
  const radios = findAll<HTMLInputElement>(page, 'input[name="pref-theme"]');
  const sync = () => {
    syncCustomOption(page);
    const label = find(page, "[data-pref-system-label]");
    if (label) label.textContent = systemThemeLabel();
    const state = readThemeState();
    const active = themeChoice(state.selection);
    const activePreset = find(page, "[data-pref-active-preset]");
    if (activePreset) {
      activePreset.textContent =
        state.selection.mode === "preset"
          ? `Active: ${themeLabel(state)}`
          : state.selection.mode === "custom"
            ? "Custom active"
            : "System active";
    }
    for (const radio of radios) radio.checked = radio.value === active;
  };

  for (const radio of radios) {
    onEvent(page, radio, "change", () => {
      if (radio.checked && isThemeChoice(radio.value)) {
        requestThemeChange(radio.value);
      }
    });
  }
  onEvent(page, document, CUSTOM_THEME_EVENT, sync);
  onEvent(
    page,
    window.matchMedia?.("(prefers-color-scheme: dark)") ?? null,
    "change",
    sync,
  );
  // The header modal changes the theme too; follow the document attribute.
  const observer = new MutationObserver(sync);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  onEvent(page, page.signal, "abort", () => observer.disconnect());
  return sync;
};

function applyContentScaleToDocument(scale: number): number {
  const normalized = normalizeContentScale(scale);
  if (normalized === DEFAULT_CONTENT_SCALE) {
    document.documentElement.style.removeProperty("--content-scale");
  } else {
    document.documentElement.style.setProperty(
      "--content-scale",
      String(normalized / 100),
    );
  }
  return normalized;
}

function nextScaleStep(current: number, delta: -1 | 1): number {
  const steps: readonly number[] = CONTENT_SCALE_STEPS;
  const idx = steps.indexOf(normalizeContentScale(current));
  const safeIdx = idx === -1 ? steps.indexOf(DEFAULT_CONTENT_SCALE) : idx;
  const targetIdx = Math.min(steps.length - 1, Math.max(0, safeIdx + delta));
  return steps[targetIdx];
}

const bindScale: Binder = (page) => {
  const down = find<HTMLButtonElement>(page, "#pref-scale-down");
  const up = find<HTMLButtonElement>(page, "#pref-scale-up");
  const reset = find<HTMLButtonElement>(page, "#pref-scale-reset");
  const value = find<HTMLElement>(page, "#pref-scale-value");
  const sync = () => {
    const scale = applyContentScaleToDocument(page.prefs.contentScale);
    page.prefs.contentScale = scale;
    if (value) value.textContent = `${scale}%`;
    down?.setAttribute(
      "aria-disabled",
      String(scale <= CONTENT_SCALE_STEPS[0]),
    );
    up?.setAttribute(
      "aria-disabled",
      String(scale >= CONTENT_SCALE_STEPS[CONTENT_SCALE_STEPS.length - 1]),
    );
    reset?.setAttribute(
      "aria-disabled",
      String(scale === DEFAULT_CONTENT_SCALE),
    );
  };
  const applyScale = (next: number) => {
    if (next === page.prefs.contentScale) return;
    page.prefs.contentScale = next;
    savePreferences(page.prefs);
    sync();
  };
  onEvent(page, down, "click", () =>
    applyScale(nextScaleStep(page.prefs.contentScale, -1)),
  );
  onEvent(page, up, "click", () =>
    applyScale(nextScaleStep(page.prefs.contentScale, 1)),
  );
  onEvent(page, reset, "click", () => applyScale(DEFAULT_CONTENT_SCALE));
  return sync;
};

function syncSphereCardViewAttribute(view: SphereCardView): void {
  const root = document.documentElement;
  if (view === "compact") {
    root.dataset.sphereCardView = "compact";
  } else {
    delete root.dataset.sphereCardView;
  }
}

const bindSphereCardView: Binder = (page) => {
  const radios = findAll<HTMLInputElement>(
    page,
    'input[name="pref-sphere-card-view"]',
  );
  const sync = () => {
    const view = normalizeSphereCardView(page.prefs.sphereCardView);
    page.prefs.sphereCardView = view;
    syncSphereCardViewAttribute(view);
    for (const radio of radios) {
      radio.checked = radio.value === view;
    }
  };
  for (const radio of radios) {
    onEvent(page, radio, "change", () => {
      if (!radio.checked) return;
      page.prefs.sphereCardView = normalizeSphereCardView(radio.value);
      savePreferences(page.prefs);
      sync();
    });
  }
  return sync;
};

/**
 * Mirror the edition and rework-publisher preferences onto the root element so
 * the head CSS in `Base.astro` filters provenance tokens without a reload.
 */
function syncEditionAttributes(prefs: ContentPreferences): void {
  const root = document.documentElement;
  root.dataset.powerEdition = prefs.powerEdition;
  if (prefs.hiddenPublishers.includes(DRS_PUBLISHER_SLUG)) {
    root.dataset.drsHidden = "true";
  } else {
    delete root.dataset.drsHidden;
  }
}

function publisherSlugOf(checkbox: HTMLInputElement): string {
  return checkbox.dataset.prefPublisher ?? checkbox.value;
}

const bindPublishers: Binder = (page) => {
  const checkboxes = findAll<HTMLInputElement>(
    page,
    'input[type="checkbox"][data-pref-publisher]',
  );
  const sync = () => {
    const hidden = new Set(page.prefs.hiddenPublishers);
    for (const cb of checkboxes) {
      cb.checked = !hidden.has(publisherSlugOf(cb));
    }
    syncEditionAttributes(page.prefs);
  };
  const setHidden = (hidden: HTMLInputElement[]) => {
    page.prefs.hiddenPublishers = hidden.map(publisherSlugOf).filter(Boolean);
    savePreferences(page.prefs);
    sync();
  };

  for (const cb of checkboxes) {
    onEvent(page, cb, "change", () =>
      setHidden(checkboxes.filter((box) => !box.checked)),
    );
  }
  onEvent(page, find(page, "#pref-publishers-show-all"), "click", () =>
    setHidden([]),
  );
  onEvent(page, find(page, "#pref-publishers-hide-all"), "click", () =>
    setHidden(checkboxes),
  );
  return sync;
};

function toPowerEdition(value: string): PowerEdition {
  if (value === "original" || value === "ultimate") return value;
  return "polished";
}

function isHovered(el: HTMLElement): boolean {
  try {
    return el.matches(":hover");
  } catch {
    return false;
  }
}

function closestSegOption(target: EventTarget | null): Element | null {
  return target instanceof Element
    ? target.closest(".sphere-seg-option")
    : null;
}

function bindEditionTooltips(
  page: PageContext,
  radios: readonly HTMLInputElement[],
): void {
  const segmented =
    radios[0]?.closest<HTMLElement>(".pref-segmented") ??
    find<HTMLElement>(
      page,
      '.pref-segmented[aria-label="Spheres of Power Edition"]',
    );
  if (!segmented) return;

  let hoveredOption: Element | null = null;
  let dismissedOption: Element | null = null;

  const clearDismissed = () => {
    delete segmented.dataset.tooltipDismissed;
    dismissedOption = null;
  };
  const clearIfUnfocused = () => {
    if (!segmented.contains(document.activeElement)) clearDismissed();
  };

  onEvent(page, document, "keydown", (event) => {
    if ((event as KeyboardEvent).key !== "Escape") return;
    const hasFocus = segmented.contains(document.activeElement);
    if (!hasFocus && !isHovered(segmented)) return;
    dismissedOption = hoveredOption ?? closestSegOption(document.activeElement);
    segmented.dataset.tooltipDismissed = "true";
  });

  onEvent(page, segmented, "focusin", clearDismissed);
  onEvent(page, segmented, "focusout", (event) => {
    const next = (event as FocusEvent).relatedTarget as Node | null;
    if (!segmented.contains(next)) clearDismissed();
  });
  onEvent(page, segmented, "change", clearDismissed);
  onEvent(
    page,
    segmented,
    "click",
    (event) => {
      if (
        event.target instanceof Element &&
        event.target.closest(".info-tooltip")
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true,
  );
  onEvent(page, segmented, "pointerleave", () => {
    hoveredOption = null;
    clearIfUnfocused();
  });
  onEvent(page, segmented, "pointerover", (event) => {
    const option = closestSegOption(event.target);
    hoveredOption = option;
    if (option && option !== dismissedOption) clearDismissed();
  });

  for (const option of segmented.querySelectorAll(".sphere-seg-option")) {
    onEvent(page, option, "pointerleave", () => {
      if (hoveredOption === option) hoveredOption = null;
      clearIfUnfocused();
    });
  }
}

const bindEdition: Binder = (page) => {
  const radios = findAll<HTMLInputElement>(
    page,
    'input[name="pref-power-edition"]',
  );
  const sync = () => {
    syncEditionAttributes(page.prefs);
    for (const radio of radios) {
      radio.checked = radio.value === page.prefs.powerEdition;
    }
  };
  for (const radio of radios) {
    onEvent(page, radio, "change", () => {
      if (!radio.checked) return;
      page.prefs.powerEdition = toPowerEdition(radio.value);
      savePreferences(page.prefs);
      sync();
    });
  }
  bindEditionTooltips(page, radios);
  return sync;
};

const bindAprilFools: Binder = (page) => {
  const checkbox = find<HTMLInputElement>(page, "#pref-show-april-fools");
  if (!checkbox) return () => {};
  onEvent(page, checkbox, "change", () => {
    page.prefs.showAprilFools = checkbox.checked;
    savePreferences(page.prefs);
  });
  return () => {
    checkbox.checked = page.prefs.showAprilFools;
  };
};

const bindUnverifiedImports: Binder = (page) => {
  const checkbox = find<HTMLInputElement>(
    page,
    "#pref-show-unverified-imports",
  );
  const sync = () => {
    if (checkbox) checkbox.checked = page.prefs.showUnverifiedImports;
    syncUnverifiedImportsAttribute(page.prefs.showUnverifiedImports);
  };
  if (checkbox) {
    onEvent(page, checkbox, "change", () => {
      page.prefs.showUnverifiedImports = checkbox.checked;
      savePreferences(page.prefs);
      syncUnverifiedImportsAttribute(page.prefs.showUnverifiedImports);
      dispatchUnverifiedImportsChanged(page.prefs.showUnverifiedImports);
    });
  }
  return sync;
};

const BINDERS: readonly Binder[] = [
  bindTheme,
  bindScale,
  bindSphereCardView,
  bindPublishers,
  bindEdition,
  bindAprilFools,
  bindUnverifiedImports,
];

let cleanupPreferencesPage = () => {};

/** Bind interactive controls on `/preferences/`. */
export function initPreferencesPage(): () => void {
  cleanupPreferencesPage();

  const root = document.querySelector<HTMLElement>("[data-preferences-page]");
  if (!root) {
    cleanupPreferencesPage = () => {};
    return cleanupPreferencesPage;
  }

  const controller = new AbortController();
  const page: PageContext = {
    root,
    signal: controller.signal,
    prefs: readPreferences(),
  };
  const syncers = BINDERS.map((bind) => bind(page));
  const renderAll = () => {
    for (const sync of syncers) sync();
  };

  onEvent(page, find(page, "#resetPrefsBtn"), "click", () => {
    page.prefs = resetAllPreferences();
    renderAll();
    dispatchUnverifiedImportsChanged(page.prefs.showUnverifiedImports);
  });
  renderAll();

  cleanupPreferencesPage = () => controller.abort();
  return cleanupPreferencesPage;
}

const runtimeKey = "__spheresWikiPreferencesPageRuntime";
const win = typeof window !== "undefined" ? (window as any) : null;
if (typeof document !== "undefined" && !win?.[runtimeKey]) {
  if (win) win[runtimeKey] = true;
  document.addEventListener("astro:before-swap", () => {
    cleanupPreferencesPage();
    cleanupPreferencesPage = () => {};
  });
  document.addEventListener("astro:page-load", () => {
    initPreferencesPage();
  });
}
