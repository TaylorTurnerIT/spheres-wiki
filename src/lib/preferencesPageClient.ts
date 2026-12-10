import { THEME_BY_ID } from "@/config/themes";
import {
  CONTENT_SCALE_STEPS,
  type ContentPreferences,
  DEFAULT_CONTENT_SCALE,
  normalizeContentScale,
  readPreferences,
  resetAllPreferences,
  savePreferences,
} from "@/lib/contentPreferences";
import {
  applyThemeToDocument,
  readSavedCustomTheme,
  readSavedThemePreference,
  resolveThemeMode,
  saveThemePreference,
} from "@/lib/themeRuntime";

function prefersDarkMode(): boolean {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

function isSelectableTheme(value: string): boolean {
  return (
    value === "system" ||
    value === "custom" ||
    Object.hasOwn(THEME_BY_ID, value)
  );
}

function getStoredTheme(): string {
  const stored = readSavedThemePreference();
  const customRecord = readSavedCustomTheme();
  if (stored && isSelectableTheme(stored)) {
    return resolveThemeMode(stored, prefersDarkMode(), customRecord).themeId;
  }
  const current = document.documentElement.dataset.theme;
  if (current && isSelectableTheme(current)) {
    return current;
  }
  return resolveThemeMode(null, prefersDarkMode(), customRecord).themeId;
}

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

let cleanupPreferencesPage = () => {};

/** Bind interactive controls on `/preferences/`. */
// fallow-ignore-next-line complexity
export function initPreferencesPage(): () => void {
  cleanupPreferencesPage();

  const root = document.querySelector<HTMLElement>("[data-preferences-page]");
  if (!root) {
    cleanupPreferencesPage = () => {};
    return cleanupPreferencesPage;
  }

  const controller = new AbortController();
  const { signal } = controller;

  let prefs: ContentPreferences = readPreferences();

  const themeRadios = Array.from(
    root.querySelectorAll<HTMLInputElement>('input[name="pref-theme"]'),
  );
  const scaleDownBtn =
    root.querySelector<HTMLButtonElement>("#pref-scale-down");
  const scaleUpBtn = root.querySelector<HTMLButtonElement>("#pref-scale-up");
  const scaleValueEl = root.querySelector<HTMLElement>("#pref-scale-value");
  const publisherCheckboxes = Array.from(
    root.querySelectorAll<HTMLInputElement>(
      'input[type="checkbox"][data-pref-publisher]',
    ),
  );
  const showAllBtn = root.querySelector<HTMLButtonElement>(
    "#pref-publishers-show-all",
  );
  const hideAllBtn = root.querySelector<HTMLButtonElement>(
    "#pref-publishers-hide-all",
  );
  const editionRadios = Array.from(
    root.querySelectorAll<HTMLInputElement>('input[name="pref-power-edition"]'),
  );
  const aprilFoolsCb = root.querySelector<HTMLInputElement>(
    "#pref-show-april-fools",
  );
  const resetBtn = root.querySelector<HTMLButtonElement>("#resetPrefsBtn");

  function syncThemeRadios(): void {
    const activeTheme = getStoredTheme();
    for (const radio of themeRadios) {
      radio.checked = radio.value === activeTheme;
    }
  }

  function syncScaleControls(): void {
    const scale = applyContentScaleToDocument(prefs.contentScale);
    prefs.contentScale = scale;
    if (scaleValueEl) {
      scaleValueEl.textContent = `${scale}%`;
    }
    scaleDownBtn?.setAttribute(
      "aria-disabled",
      String(scale <= CONTENT_SCALE_STEPS[0]),
    );
    scaleUpBtn?.setAttribute(
      "aria-disabled",
      String(scale >= CONTENT_SCALE_STEPS[CONTENT_SCALE_STEPS.length - 1]),
    );
  }

  function syncFilterControls(): void {
    const hiddenSet = new Set(prefs.hiddenPublishers);
    for (const cb of publisherCheckboxes) {
      const slug = cb.dataset.prefPublisher ?? cb.value;
      cb.checked = !hiddenSet.has(slug);
    }
    for (const radio of editionRadios) {
      radio.checked = radio.value === prefs.powerEdition;
    }
    if (aprilFoolsCb) {
      aprilFoolsCb.checked = prefs.showAprilFools;
    }
  }

  function renderAll(): void {
    syncThemeRadios();
    syncScaleControls();
    syncFilterControls();
  }

  function updateScale(delta: -1 | 1): void {
    const next = nextScaleStep(prefs.contentScale, delta);
    if (next === prefs.contentScale) return;
    prefs.contentScale = next;
    savePreferences(prefs);
    syncScaleControls();
  }

  for (const radio of themeRadios) {
    radio.addEventListener(
      "change",
      () => {
        if (!radio.checked || !isSelectableTheme(radio.value)) return;
        const theme = radio.value;
        const event = new CustomEvent("spheres:theme-change", {
          detail: { theme },
          cancelable: true,
        });
        document.dispatchEvent(event);
        if (!event.defaultPrevented) {
          saveThemePreference(theme);
          const customRecord = readSavedCustomTheme();
          const selection = resolveThemeMode(
            theme,
            prefersDarkMode(),
            customRecord,
          );
          applyThemeToDocument(
            document.documentElement,
            selection,
            customRecord,
          );
        }
      },
      { signal },
    );
  }

  const themeObserver = new MutationObserver(() => {
    syncThemeRadios();
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  scaleDownBtn?.addEventListener("click", () => updateScale(-1), { signal });
  scaleUpBtn?.addEventListener("click", () => updateScale(1), { signal });

  function syncHiddenPublishersFromDom(): void {
    prefs.hiddenPublishers = publisherCheckboxes
      .filter((cb) => !cb.checked)
      .map((cb) => cb.dataset.prefPublisher ?? cb.value)
      .filter(Boolean);
    savePreferences(prefs);
  }

  for (const cb of publisherCheckboxes) {
    cb.addEventListener("change", syncHiddenPublishersFromDom, { signal });
  }

  showAllBtn?.addEventListener(
    "click",
    () => {
      prefs.hiddenPublishers = [];
      savePreferences(prefs);
      syncFilterControls();
    },
    { signal },
  );

  hideAllBtn?.addEventListener(
    "click",
    () => {
      prefs.hiddenPublishers = publisherCheckboxes
        .map((cb) => cb.dataset.prefPublisher ?? cb.value)
        .filter(Boolean);
      savePreferences(prefs);
      syncFilterControls();
    },
    { signal },
  );

  for (const radio of editionRadios) {
    radio.addEventListener(
      "change",
      () => {
        if (!radio.checked) return;
        prefs.powerEdition =
          radio.value === "original" ? "original" : "ultimate";
        savePreferences(prefs);
      },
      { signal },
    );
  }

  aprilFoolsCb?.addEventListener(
    "change",
    () => {
      prefs.showAprilFools = aprilFoolsCb.checked;
      savePreferences(prefs);
    },
    { signal },
  );

  resetBtn?.addEventListener(
    "click",
    () => {
      prefs = resetAllPreferences();
      renderAll();
    },
    { signal },
  );

  renderAll();

  cleanupPreferencesPage = () => {
    controller.abort();
    themeObserver.disconnect();
  };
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
