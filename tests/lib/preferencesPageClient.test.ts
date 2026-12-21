// @vitest-environment happy-dom

import { initGlobalTooltipRuntime } from "@spheres-wiki/core/lib/globalTooltipClient";
import {
  clearCustomTheme,
  saveCustomTheme,
} from "@spheres-wiki/core/theme/themeRuntime";
import { CUSTOM_THEME_EVENT } from "@spheres-wiki/core/theme/themeSwitch";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { THEME_BY_ID, THEMES } from "../../sites/spheres/src/config/themes";
import { PREF_KEYS } from "../../sites/spheres/src/spheres/lib/contentPreferences";
import { initPreferencesPage } from "../../sites/spheres/src/spheres/lib/preferencesPageClient";

function q<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing test element: ${selector}`);
  return node;
}

function mountPreferencesDom(): void {
  document.body.innerHTML = `
    <div data-preferences-page>
      <div role="radiogroup" aria-label="Color Theme">
        <input type="radio" name="pref-theme" value="system" checked />
        <span data-pref-system-label>System</span>
        <label data-pref-custom-theme hidden>
          <input type="radio" name="pref-theme" value="custom" />
          <span data-pref-custom-swatch></span>
          <span data-pref-custom-name>Custom</span>
        </label>
        ${THEMES.map((theme) => `<input type="radio" name="pref-theme" value="${theme.id}" />`).join("")}
      </div>

      <div>
        <button type="button" id="pref-scale-down">-</button>
        <span id="pref-scale-value" aria-live="polite">100%</span>
        <button type="button" id="pref-scale-up">+</button>
        <button type="button" id="pref-scale-reset">Reset</button>
      </div>

      <div class="sphere-segmented pref-segmented" role="radiogroup" aria-label="Sphere Talent Cards">
        <label class="sphere-seg-option">
          <input type="radio" name="pref-sphere-card-view" value="full" checked />
          <span>Full text</span>
        </label>
        <label class="sphere-seg-option">
          <input type="radio" name="pref-sphere-card-view" value="compact" />
          <span>Summaries</span>
        </label>
      </div>

      <div class="sphere-segmented pref-segmented" role="radiogroup" aria-label="Recent History">
        <label class="sphere-seg-option">
          <input type="radio" name="pref-show-recent-history" value="on" checked />
          <span>On</span>
        </label>
        <label class="sphere-seg-option">
          <input type="radio" name="pref-show-recent-history" value="off" />
          <span>Off</span>
        </label>
      </div>

      <div>
        <button type="button" id="pref-publishers-show-all">Show all</button>
        <button type="button" id="pref-publishers-hide-all">Hide all</button>
        <label><input type="checkbox" data-pref-publisher="drop-dead-studios" value="drop-dead-studios" checked /></label>
        <label><input type="checkbox" data-pref-publisher="studio-m" value="studio-m" checked /></label>
        <label><input type="checkbox" data-pref-publisher="diamond-recreational-studios" value="diamond-recreational-studios" checked /></label>
      </div>

      <div class="sphere-segmented pref-segmented" role="radiogroup" aria-label="Spheres of Power Edition">
        <label class="sphere-seg-option">
          <input type="radio" name="pref-power-edition" value="polished" checked />
          <span>Polished</span>
        </label>
        <label class="sphere-seg-option">
          <input type="radio" name="pref-power-edition" value="ultimate" />
          <span>Ultimate</span>
        </label>
        <label class="sphere-seg-option">
          <input type="radio" name="pref-power-edition" value="original" />
          <span>Original</span>
        </label>
      </div>

      <label><input type="checkbox" id="pref-show-april-fools" checked /></label>
      <div class="pref-check-row pref-check-row--standalone">
        <input type="checkbox" id="pref-show-unverified-imports" />
        <div class="pref-check-content">
          <label for="pref-show-unverified-imports">Show unverified auto-imports</label>
        </div>
      </div>

      <button type="button" id="resetPrefsBtn">Restore Defaults</button>
    </div>
  `;
}

describe("preferencesPageClient (#90, #109)", () => {
  let cleanup = () => {};

  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.powerEdition;
    delete document.documentElement.dataset.drsHidden;
    delete document.documentElement.dataset.sphereCardView;
    delete document.documentElement.dataset.unverifiedImports;
    document.documentElement.style.removeProperty("--content-scale");
    mountPreferencesDom();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.powerEdition;
    delete document.documentElement.dataset.drsHidden;
    delete document.documentElement.dataset.sphereCardView;
    delete document.documentElement.dataset.unverifiedImports;
    document.documentElement.style.removeProperty("--content-scale");
    document.body.innerHTML = "";
  });

  it("updates publisher checkboxes and Show all / Hide all actions", () => {
    cleanup = initPreferencesPage();

    const studioM = q<HTMLInputElement>(
      'input[data-pref-publisher="studio-m"]',
    );
    studioM.checked = false;
    studioM.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(PREF_KEYS.hiddenPublishers)).toBe(
      '["studio-m"]',
    );

    q<HTMLButtonElement>("#pref-publishers-hide-all").click();
    expect(localStorage.getItem(PREF_KEYS.hiddenPublishers)).toBe(
      '["drop-dead-studios","studio-m","diamond-recreational-studios"]',
    );
    expect(studioM.checked).toBe(false);

    q<HTMLButtonElement>("#pref-publishers-show-all").click();
    expect(localStorage.getItem(PREF_KEYS.hiddenPublishers)).toBeNull();
    expect(studioM.checked).toBe(true);
  });

  it("toggles Spheres of Power edition and April Fools preference", () => {
    cleanup = initPreferencesPage();
    expect(document.documentElement.dataset.powerEdition).toBe("polished");

    const orig = q<HTMLInputElement>(
      'input[name="pref-power-edition"][value="original"]',
    );
    orig.checked = true;
    orig.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(PREF_KEYS.powerEdition)).toBe("original");
    expect(document.documentElement.dataset.powerEdition).toBe("original");

    const ult = q<HTMLInputElement>(
      'input[name="pref-power-edition"][value="ultimate"]',
    );
    ult.checked = true;
    ult.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(PREF_KEYS.powerEdition)).toBe("ultimate");
    expect(document.documentElement.dataset.powerEdition).toBe("ultimate");

    const polished = q<HTMLInputElement>(
      'input[name="pref-power-edition"][value="polished"]',
    );
    polished.checked = true;
    polished.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(PREF_KEYS.powerEdition)).toBeNull();
    expect(document.documentElement.dataset.powerEdition).toBe("polished");

    const april = q<HTMLInputElement>("#pref-show-april-fools");
    april.checked = false;
    april.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(PREF_KEYS.showAprilFools)).toBe("false");

    april.checked = true;
    april.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(PREF_KEYS.showAprilFools)).toBeNull();
  });

  it("toggles Sphere Talent Cards default view and mirrors data-sphere-card-view", () => {
    cleanup = initPreferencesPage();
    const full = q<HTMLInputElement>(
      'input[name="pref-sphere-card-view"][value="full"]',
    );
    const compact = q<HTMLInputElement>(
      'input[name="pref-sphere-card-view"][value="compact"]',
    );

    expect(full.checked).toBe(true);
    expect(document.documentElement.dataset.sphereCardView).toBeUndefined();

    compact.checked = true;
    compact.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(PREF_KEYS.sphereCardView)).toBe("compact");
    expect(document.documentElement.dataset.sphereCardView).toBe("compact");

    full.checked = true;
    full.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(PREF_KEYS.sphereCardView)).toBeNull();
    expect(document.documentElement.dataset.sphereCardView).toBeUndefined();

    cleanup();
    localStorage.setItem(PREF_KEYS.sphereCardView, "compact");
    cleanup = initPreferencesPage();
    expect(compact.checked).toBe(true);
    expect(document.documentElement.dataset.sphereCardView).toBe("compact");
  });

  it("toggles Recent History on and off and removes the default key", () => {
    let recentEvents = 0;
    const onRecentChanged = () => {
      recentEvents += 1;
    };
    document.addEventListener("spheres:recent-pages-changed", onRecentChanged);

    cleanup = initPreferencesPage();
    const onRadio = q<HTMLInputElement>(
      'input[name="pref-show-recent-history"][value="on"]',
    );
    const offRadio = q<HTMLInputElement>(
      'input[name="pref-show-recent-history"][value="off"]',
    );
    expect(onRadio.checked).toBe(true);
    expect(offRadio.checked).toBe(false);
    expect(localStorage.getItem(PREF_KEYS.showRecentHistory)).toBeNull();

    offRadio.checked = true;
    offRadio.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(PREF_KEYS.showRecentHistory)).toBe("false");
    expect(recentEvents).toBe(1);

    onRadio.checked = true;
    onRadio.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(PREF_KEYS.showRecentHistory)).toBeNull();
    expect(recentEvents).toBe(2);

    cleanup();
    localStorage.setItem(PREF_KEYS.showRecentHistory, "false");
    cleanup = initPreferencesPage();
    expect(offRadio.checked).toBe(true);
    expect(onRadio.checked).toBe(false);

    document.removeEventListener(
      "spheres:recent-pages-changed",
      onRecentChanged,
    );
  });

  it("steps reading scale within 85..125 bounds, updates --content-scale, and resets to 100%", () => {
    cleanup = initPreferencesPage();

    const down = q<HTMLButtonElement>("#pref-scale-down");
    const up = q<HTMLButtonElement>("#pref-scale-up");
    const resetScale = q<HTMLButtonElement>("#pref-scale-reset");
    const val = q<HTMLElement>("#pref-scale-value");

    expect(val.textContent).toBe("100%");
    expect(down.getAttribute("aria-disabled")).toBe("false");
    expect(up.getAttribute("aria-disabled")).toBe("false");
    expect(resetScale.getAttribute("aria-disabled")).toBe("true");

    // Clicking reset at 100% is a no-op
    resetScale.click();
    expect(val.textContent).toBe("100%");
    expect(localStorage.getItem(PREF_KEYS.contentScale)).toBeNull();

    // Step up to 125%
    for (let i = 0; i < 6; i++) up.click();
    expect(val.textContent).toBe("125%");
    expect(up.getAttribute("aria-disabled")).toBe("true");
    expect(down.getAttribute("aria-disabled")).toBe("false");
    expect(resetScale.getAttribute("aria-disabled")).toBe("false");
    expect(localStorage.getItem(PREF_KEYS.contentScale)).toBe("125");
    expect(
      document.documentElement.style.getPropertyValue("--content-scale"),
    ).toBe("1.25");

    // Reset button restores 100%
    resetScale.click();
    expect(val.textContent).toBe("100%");
    expect(resetScale.getAttribute("aria-disabled")).toBe("true");
    expect(localStorage.getItem(PREF_KEYS.contentScale)).toBeNull();
    expect(
      document.documentElement.style.getPropertyValue("--content-scale"),
    ).toBe("");

    // Step down to 85%
    for (let i = 0; i < 10; i++) down.click();
    expect(val.textContent).toBe("85%");
    expect(down.getAttribute("aria-disabled")).toBe("true");
    expect(up.getAttribute("aria-disabled")).toBe("false");
    expect(resetScale.getAttribute("aria-disabled")).toBe("false");
    expect(localStorage.getItem(PREF_KEYS.contentScale)).toBe("85");
    expect(
      document.documentElement.style.getPropertyValue("--content-scale"),
    ).toBe("0.85");

    // Step back up to 100% -> removes storage key and inline property
    for (let i = 0; i < 3; i++) up.click();
    expect(val.textContent).toBe("100%");
    expect(resetScale.getAttribute("aria-disabled")).toBe("true");
    expect(localStorage.getItem(PREF_KEYS.contentScale)).toBeNull();
    expect(
      document.documentElement.style.getPropertyValue("--content-scale"),
    ).toBe("");
  });

  it("syncs theme radios bidirectionally with document data-theme and localStorage", async () => {
    cleanup = initPreferencesPage();

    const events: string[] = [];
    const onTheme = (e: Event) => {
      events.push((e as CustomEvent<{ theme: string }>).detail.theme);
    };
    document.addEventListener("spheres:theme-change", onTheme);

    const nightRadio = q<HTMLInputElement>(
      'input[name="pref-theme"][value="dark-night"]',
    );
    nightRadio.checked = true;
    nightRadio.dispatchEvent(new Event("change"));
    expect(document.documentElement.dataset.theme).toBe("dark-night");
    expect(localStorage.getItem("spheres-wiki-theme")).toBe("dark-night");
    expect(events).toEqual(["dark-night"]);

    // When ThemeSwitcher handles spheres:theme-change (calls preventDefault),
    // preferencesPageClient defers DOM mutation so the View Transition can cross-fade.
    const onThemeHandled = (e: Event) => {
      e.preventDefault();
    };
    document.addEventListener("spheres:theme-change", onThemeHandled);
    const lightRadio = q<HTMLInputElement>(
      'input[name="pref-theme"][value="light"]',
    );
    lightRadio.checked = true;
    lightRadio.dispatchEvent(new Event("change"));
    expect(document.documentElement.dataset.theme).toBe("dark-night");
    expect(events).toEqual(["dark-night", "light"]);
    document.removeEventListener("spheres:theme-change", onThemeHandled);

    // Simulate header ThemeSwitcher changing data-theme
    localStorage.setItem("spheres-wiki-theme", "dark-parchment");
    document.documentElement.dataset.theme = "dark-parchment";
    await Promise.resolve();
    const parchmentRadio = q<HTMLInputElement>(
      'input[name="pref-theme"][value="dark-parchment"]',
    );
    expect(parchmentRadio.checked).toBe(true);
    document.removeEventListener("spheres:theme-change", onTheme);
  });

  it("checks Match System when no theme is stored and clears the key when chosen", () => {
    cleanup = initPreferencesPage();
    const system = q<HTMLInputElement>('input[value="system"]');
    expect(system.checked).toBe(true);
    expect(q("[data-pref-system-label]").textContent).toBe("System (Light)");

    const orc = q<HTMLInputElement>('input[value="dark-orc"]');
    orc.checked = true;
    orc.dispatchEvent(new Event("change"));
    expect(localStorage.getItem("spheres-wiki-theme")).toBe("dark-orc");
    expect(document.documentElement.dataset.polarity).toBe("dark");

    system.checked = true;
    system.dispatchEvent(new Event("change"));
    expect(localStorage.getItem("spheres-wiki-theme")).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("shows the custom option only while a custom theme is saved", () => {
    cleanup = initPreferencesPage();
    const option = q<HTMLElement>("[data-pref-custom-theme]");
    expect(option.hidden).toBe(true);

    saveCustomTheme({
      version: 1,
      name: "Ember",
      polarity: "dark",
      tokens: { ...THEME_BY_ID["dark-aon"].tokens },
    });
    document.dispatchEvent(new CustomEvent(CUSTOM_THEME_EVENT));
    expect(option.hidden).toBe(false);
    expect(q("[data-pref-custom-name]").textContent).toBe("Ember");
    expect(option.querySelector(".theme-swatch")).not.toBeNull();

    clearCustomTheme();
    document.dispatchEvent(new CustomEvent(CUSTOM_THEME_EVENT));
    expect(option.hidden).toBe(true);
  });

  it("removes its listeners on cleanup", () => {
    cleanup = initPreferencesPage();
    cleanup();
    const orc = q<HTMLInputElement>('input[value="dark-orc"]');
    orc.checked = true;
    orc.dispatchEvent(new Event("change"));
    q<HTMLButtonElement>("#pref-scale-up").click();
    expect(localStorage.getItem("spheres-wiki-theme")).toBeNull();
    expect(localStorage.getItem(PREF_KEYS.contentScale)).toBeNull();
  });

  it("resets content preferences and reading scale on Restore Defaults while preserving theme", () => {
    localStorage.setItem("spheres-wiki-theme", "dark-parchment");
    document.documentElement.dataset.theme = "dark-parchment";
    localStorage.setItem(PREF_KEYS.hiddenPublishers, '["studio-m"]');
    localStorage.setItem(PREF_KEYS.showAprilFools, "false");
    localStorage.setItem(PREF_KEYS.powerEdition, "original");
    localStorage.setItem(PREF_KEYS.contentScale, "120");
    localStorage.setItem(PREF_KEYS.sphereCardView, "compact");
    localStorage.setItem(PREF_KEYS.showRecentHistory, "false");
    localStorage.setItem(PREF_KEYS.showUnverifiedImports, "true");
    localStorage.setItem("pref:power-third-party", "false");

    const queueEvents: boolean[] = [];
    const onQueueChange = (e: Event) => {
      queueEvents.push((e as CustomEvent<{ enabled: boolean }>).detail.enabled);
    };
    document.addEventListener(
      "spheres:unverified-imports-changed",
      onQueueChange,
    );

    cleanup = initPreferencesPage();
    expect(q<HTMLElement>("#pref-scale-value").textContent).toBe("120%");
    expect(document.documentElement.dataset.powerEdition).toBe("original");
    expect(document.documentElement.dataset.sphereCardView).toBe("compact");
    expect(document.documentElement.dataset.unverifiedImports).toBe("on");
    expect(q<HTMLInputElement>("#pref-show-unverified-imports").checked).toBe(
      true,
    );

    q<HTMLButtonElement>("#resetPrefsBtn").click();
    document.removeEventListener(
      "spheres:unverified-imports-changed",
      onQueueChange,
    );

    expect(localStorage.getItem(PREF_KEYS.hiddenPublishers)).toBeNull();
    expect(localStorage.getItem(PREF_KEYS.showAprilFools)).toBeNull();
    expect(localStorage.getItem(PREF_KEYS.powerEdition)).toBeNull();
    expect(document.documentElement.dataset.powerEdition).toBe("polished");
    expect(document.documentElement.dataset.drsHidden).toBeUndefined();
    expect(document.documentElement.dataset.sphereCardView).toBeUndefined();
    expect(document.documentElement.dataset.unverifiedImports).toBeUndefined();
    expect(localStorage.getItem(PREF_KEYS.contentScale)).toBeNull();
    expect(localStorage.getItem(PREF_KEYS.sphereCardView)).toBeNull();
    expect(localStorage.getItem(PREF_KEYS.showRecentHistory)).toBeNull();
    expect(localStorage.getItem(PREF_KEYS.showUnverifiedImports)).toBeNull();
    expect(queueEvents).toEqual([false]);
    expect(localStorage.getItem("pref:power-third-party")).toBeNull();
    expect(localStorage.getItem("spheres-wiki-theme")).toBe("dark-parchment");
    expect(q<HTMLElement>("#pref-scale-value").textContent).toBe("100%");
    expect(
      document.documentElement.style.getPropertyValue("--content-scale"),
    ).toBe("");
    expect(
      q<HTMLInputElement>('input[data-pref-publisher="studio-m"]').checked,
    ).toBe(true);
    expect(q<HTMLInputElement>("#pref-show-april-fools").checked).toBe(true);
    expect(
      q<HTMLInputElement>('input[name="pref-power-edition"][value="polished"]')
        .checked,
    ).toBe(true);
    expect(
      q<HTMLInputElement>('input[name="pref-sphere-card-view"][value="full"]')
        .checked,
    ).toBe(true);
    expect(
      q<HTMLInputElement>('input[name="pref-show-recent-history"][value="on"]')
        .checked,
    ).toBe(true);
    expect(q<HTMLInputElement>("#pref-show-unverified-imports").checked).toBe(
      false,
    );
  });

  it("toggles Unverified Imports, syncs data-unverified-imports, and dispatches change event", () => {
    const events: boolean[] = [];
    const onChanged = (e: Event) => {
      events.push((e as CustomEvent<{ enabled: boolean }>).detail.enabled);
    };
    document.addEventListener("spheres:unverified-imports-changed", onChanged);

    cleanup = initPreferencesPage();
    const toggle = q<HTMLInputElement>("#pref-show-unverified-imports");
    expect(toggle.checked).toBe(false);
    expect(document.documentElement.dataset.unverifiedImports).toBeUndefined();

    toggle.checked = true;
    toggle.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(PREF_KEYS.showUnverifiedImports)).toBe("true");
    expect(document.documentElement.dataset.unverifiedImports).toBe("on");
    expect(events).toEqual([true]);

    toggle.checked = false;
    toggle.dispatchEvent(new Event("change"));
    expect(localStorage.getItem(PREF_KEYS.showUnverifiedImports)).toBeNull();
    expect(document.documentElement.dataset.unverifiedImports).toBeUndefined();
    expect(events).toEqual([true, false]);

    document.removeEventListener(
      "spheres:unverified-imports-changed",
      onChanged,
    );
  });

  it("mirrors the Diamond Recreational Studios toggle onto data-drs-hidden", () => {
    cleanup = initPreferencesPage();
    expect(document.documentElement.dataset.drsHidden).toBeUndefined();

    const drs = q<HTMLInputElement>(
      'input[data-pref-publisher="diamond-recreational-studios"]',
    );
    drs.checked = false;
    drs.dispatchEvent(new Event("change"));
    expect(document.documentElement.dataset.drsHidden).toBe("true");

    q<HTMLButtonElement>("#pref-publishers-show-all").click();
    expect(document.documentElement.dataset.drsHidden).toBeUndefined();

    q<HTMLButtonElement>("#pref-publishers-hide-all").click();
    expect(document.documentElement.dataset.drsHidden).toBe("true");
    q<HTMLButtonElement>("#resetPrefsBtn").click();
    expect(document.documentElement.dataset.drsHidden).toBeUndefined();
  });

  it("dismisses edition tooltips on Escape when focused and clears on focusin, change, or pointerleave", () => {
    const tooltipRuntime = initGlobalTooltipRuntime();
    cleanup = () => {
      tooltipRuntime.cleanup();
      initPrefsCleanup();
    };
    const initPrefsCleanup = initPreferencesPage();
    const cardViewSegmented = q<HTMLElement>(
      '.pref-segmented[aria-label="Sphere Talent Cards"]',
    );
    const segmented = q<HTMLElement>(
      '.pref-segmented[aria-label="Spheres of Power Edition"]',
    );
    const polished = q<HTMLInputElement>(
      'input[name="pref-power-edition"][value="polished"]',
    );
    const ultimate = q<HTMLInputElement>(
      'input[name="pref-power-edition"][value="ultimate"]',
    );
    const resetBtn = q<HTMLButtonElement>("#resetPrefsBtn");

    // Pressing Escape when focus is outside .pref-segmented does nothing.
    resetBtn.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(segmented.dataset.tooltipDismissed).toBeUndefined();
    expect(cardViewSegmented.dataset.tooltipDismissed).toBeUndefined();

    // Pressing Escape while an edition radio is focused dismisses the edition tooltip only.
    polished.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(segmented.dataset.tooltipDismissed).toBe("true");
    expect(cardViewSegmented.dataset.tooltipDismissed).toBeUndefined();

    // Moving focus clears the dismissed state.
    ultimate.focus();
    ultimate.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(segmented.dataset.tooltipDismissed).toBeUndefined();

    // Dismiss again, then verify changing the selected edition clears it.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(segmented.dataset.tooltipDismissed).toBe("true");
    ultimate.checked = true;
    ultimate.dispatchEvent(new Event("change", { bubbles: true }));
    expect(segmented.dataset.tooltipDismissed).toBeUndefined();

    // Dismiss again, then verify pointerout keeps dismissal while radio stays focused.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(segmented.dataset.tooltipDismissed).toBe("true");
    ultimate.closest(".sphere-seg-option")?.dispatchEvent(
      new MouseEvent("pointerout", {
        bubbles: true,
        relatedTarget: resetBtn,
      }),
    );
    expect(segmented.dataset.tooltipDismissed).toBe("true");
    segmented.dispatchEvent(
      new MouseEvent("pointerout", { bubbles: true, relatedTarget: resetBtn }),
    );
    expect(segmented.dataset.tooltipDismissed).toBe("true");

    // Moving focus out of .pref-segmented clears dismissal via focusout.
    ultimate.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, relatedTarget: resetBtn }),
    );
    expect(segmented.dataset.tooltipDismissed).toBeUndefined();

    // When focus is outside .pref-segmented, pointerout clears dismissal.
    resetBtn.focus();
    segmented.dataset.tooltipDismissed = "true";
    segmented.dispatchEvent(
      new MouseEvent("pointerout", { bubbles: true, relatedTarget: resetBtn }),
    );
    expect(segmented.dataset.tooltipDismissed).toBeUndefined();

    // Cleanup detaches the global Escape listener.
    tooltipRuntime.cleanup();
    polished.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(segmented.dataset.tooltipDismissed).toBeUndefined();
  });

  it("blocks .info-tooltip clicks inside edition labels from toggling the enclosing radio", () => {
    const tooltipRuntime = initGlobalTooltipRuntime();
    const initPrefsCleanup = initPreferencesPage();
    cleanup = () => {
      tooltipRuntime.cleanup();
      initPrefsCleanup();
    };
    const polished = q<HTMLInputElement>(
      'input[name="pref-power-edition"][value="polished"]',
    );
    const ultimate = q<HTMLInputElement>(
      'input[name="pref-power-edition"][value="ultimate"]',
    );
    const ultimateLabel = ultimate.closest(".sphere-seg-option");
    if (!ultimateLabel) throw new Error("Missing .sphere-seg-option label");
    const tip = document.createElement("span");
    tip.className = "info-tooltip";
    tip.textContent = "i";
    ultimateLabel.appendChild(tip);

    expect(polished.checked).toBe(true);
    expect(ultimate.checked).toBe(false);

    const clickEvent = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
    });
    tip.dispatchEvent(clickEvent);
    expect(clickEvent.defaultPrevented).toBe(true);
    expect(polished.checked).toBe(true);
    expect(ultimate.checked).toBe(false);
  });
});
