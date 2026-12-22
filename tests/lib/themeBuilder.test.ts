// @vitest-environment happy-dom

import { readFileSync } from "node:fs";
import { dispatchTabActivated } from "@spheres-wiki/core/lib/pageLifecycle";
import { initThemeBuilder } from "@spheres-wiki/core/theme/themeBuilderClient";
import * as themeBuilderModel from "@spheres-wiki/core/theme/themeBuilderModel";
import {
  auditDraft,
  CANVAS_DEPTH,
  draftCss,
  draftFromPreset,
  draftFromRecord,
  draftToRecord,
  EDITABLE_TOKENS,
  flipDraftPolarity,
  harmonizeDraft,
  scoreRows,
  setDraftToken,
  synthesizeDraft,
  themeSlug,
} from "@spheres-wiki/core/theme/themeBuilderModel";
import {
  parseCustomTheme,
  readSavedCustomTheme,
  saveCustomTheme,
} from "@spheres-wiki/core/theme/themeRuntime";
import { CUSTOM_THEME_EVENT } from "@spheres-wiki/core/theme/themeSwitch";
import { MAX_THEME_IMPORT_BYTES } from "@spheres-wiki/core/theme/themeTokens";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  THEME_BY_ID,
  THEME_TOKEN_KEYS,
  THEMES,
} from "../../sites/spheres/src/config/themes";

const NEUTRALS = [
  "--clr-bg",
  "--clr-surface",
  "--clr-border",
  "--clr-text",
  "--clr-muted",
] as const;

describe("theme builder model", () => {
  it.each(THEMES.map((theme) => theme.id))(
    "clones the %s preset into a saveable draft",
    (id) => {
      const draft = draftFromPreset(id);
      expect(draft.tokens).toEqual(THEME_BY_ID[id].tokens);
      expect(draft.spec.polarity).toBe(THEME_BY_ID[id].polarity);
      const depth = CANVAS_DEPTH[draft.spec.polarity];
      expect(draft.spec.bgLightness).toBeGreaterThanOrEqual(depth.min);
      expect(draft.spec.bgLightness).toBeLessThanOrEqual(depth.max);
      expect(parseCustomTheme(draftToRecord(draft))).not.toBeNull();
    },
  );

  it("edits one color, links active and CTA, and rejects non-hex input", () => {
    const draft = draftFromPreset("light");
    const brand = setDraftToken(draft, "--clr-brand", "#123ABC");
    expect(brand?.tokens["--clr-brand"]).toBe("#123abc");
    expect(brand?.tokens["--clr-active"]).toBe("#123abc");
    const champ = setDraftToken(draft, "--clr-champ", "#005500");
    expect(champ?.tokens["--clr-cta"]).toBe("#005500");
    expect(setDraftToken(draft, "--clr-bg", "red")).toBeNull();
    expect(setDraftToken(draft, "--clr-bg", "#fff")).toBeNull();
    expect(draft.tokens).toEqual(THEME_BY_ID.light.tokens);
  });

  it("covers every token except the two linked ones", () => {
    expect(EDITABLE_TOKENS.map((t) => t.key).sort()).toEqual(
      THEME_TOKEN_KEYS.filter(
        (key) => key !== "--clr-active" && key !== "--clr-cta",
      ).sort(),
    );
  });

  it("synthesizes a palette that passes its own scorecard", () => {
    const draft = synthesizeDraft(draftFromPreset("dark-forest"));
    const rows = scoreRows(auditDraft(draft));
    expect(rows.map((row) => row.id)).toEqual([
      "wcag",
      "ratio",
      "apca",
      "pair",
      "cvd",
      "spread",
    ]);
    expect(rows[0]).toMatchObject({ value: "8/8", tone: "pass" });
    expect(rows[1].value).toMatch(/:1 · AAA?$/);
  });

  it("shows the measured value and threshold of the check that misses", () => {
    // Default Light body text sits just under the APCA Lc 85 threshold.
    const rows = scoreRows(auditDraft(draftFromPreset("light")));
    expect(rows[0]).toMatchObject({
      value: "7/8 · text APCA 84.5 < 85",
      tone: "warn",
    });
  });

  it("reports the WCAG floor when body text misses it", () => {
    const base = draftFromPreset("light");
    const faint = setDraftToken(base, "--clr-text", "#555555") ?? base;
    const report = auditDraft(faint);
    const ratio = report.neutrals.textMinWcag;
    expect(ratio).toBeLessThan(10);
    expect(scoreRows(report)[0].value).toBe(
      `7/8 · text ${ratio.toFixed(2)} < 10`,
    );
  });

  it.each([
    { contrast: 4.5, floor: "5.0" },
    { contrast: 7, floor: "7.0" },
  ])(
    "holds muted text to $floor at a $contrast contrast target",
    ({ contrast, floor }) => {
      const base = draftFromPreset("light");
      const faint = setDraftToken(base, "--clr-muted", "#b0a8a0") ?? base;
      const report = auditDraft({
        ...faint,
        spec: { ...faint.spec, minContrast: contrast },
      });
      expect(scoreRows(report)[0].value).toContain(
        `muted ${report.neutrals.mutedMinWcag.toFixed(2)} < ${floor}`,
      );
    },
  );

  it("lists every failing accent against the contrast target", () => {
    const base = draftFromPreset("dark-night");
    const dim = setDraftToken(base, "--clr-power", "#3a4a6e") ?? base;
    const report = auditDraft(dim);
    const power = report.accents.find((accent) => accent.name === "power");
    expect(report.wcagSummary.failing).toEqual(["power"]);
    expect(scoreRows(report)[0].value).toBe(
      `7/8 · power ${power?.minWcag.toFixed(2)} < 4.5`,
    );
  });

  it("warns when the minimum ratio misses the contrast target", () => {
    const base = draftFromPreset("light");
    const faint = setDraftToken(base, "--clr-muted", "#b0a8a0");
    expect(faint).not.toBeNull();
    const rows = scoreRows(auditDraft(faint ?? base));
    expect(rows[0].tone).toBe("warn");
    expect(rows[1].tone).toBe("warn");
    expect(rows[1].value).toContain("below AA 4.5 target");
  });

  it("re-harmonizes accents without touching hand-tuned neutrals", () => {
    const base = draftFromPreset("dark-night");
    const tuned = setDraftToken(base, "--clr-bg", "#101624") ?? base;
    const result = harmonizeDraft({
      ...tuned,
      spec: { ...tuned.spec, brandHue: 80 },
    });
    for (const key of NEUTRALS) {
      expect(result.tokens[key]).toBe(tuned.tokens[key]);
    }
    expect(result.tokens["--clr-brand"]).not.toBe(tuned.tokens["--clr-brand"]);
    expect(result.tokens["--clr-active"]).toBe(result.tokens["--clr-brand"]);
    expect(result.tokens["--clr-cta"]).toBe(result.tokens["--clr-champ"]);
  });

  it("builds a fresh palette when the polarity flips", () => {
    const light = flipDraftPolarity(draftFromPreset("dark-night"), "light");
    expect(light.spec.polarity).toBe("light");
    expect(light.spec.bgLightness).toBe(CANVAS_DEPTH.light.initial);
    expect(light.tokens["--clr-bg"]).not.toBe(
      THEME_BY_ID["dark-night"].tokens["--clr-bg"],
    );
  });

  it("round-trips a record and emits CSS under a slug id", () => {
    const draft = { ...draftFromPreset("dark-aon"), name: "  Ember & Ash!  " };
    const record = parseCustomTheme(draftToRecord(draft));
    expect(record?.name).toBe("Ember & Ash!");
    if (!record) return;
    expect(draftFromRecord(record).tokens).toEqual(draft.tokens);
    const css = draftCss(draft);
    expect(css).toContain(':root[data-theme="ember-ash"]');
    expect(css).toContain("color-scheme: dark;");
    expect(themeSlug("???")).toBe("custom-theme");
    expect(draftToRecord({ ...draft, name: "  " }).name).toBe(
      "My Custom Theme",
    );
  });
});

function q<T extends Element = HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing test element: ${selector}`);
  return node;
}

const SLIDERS = ["surfaceHue", "surfaceChroma", "bgLightness", "brandHue"];
const SCORES = ["wcag", "ratio", "apca", "pair", "cvd", "spread"];
const ACTIONS = [
  "synthesize",
  "harmonize",
  "apply",
  "copy",
  "export",
  "import",
  "delete",
];

function mountBuilderDom(): void {
  document.body.innerHTML = `
    <section data-theme-builder>
      <select data-tb-preset>
        <option value="">Choose</option>
        ${THEMES.map((t) => `<option value="${t.id}">${t.label}</option>`).join("")}
      </select>
      <input type="text" data-tb-name />
      <input type="radio" name="tb-polarity" value="light" />
      <input type="radio" name="tb-polarity" value="dark" />
      <input type="radio" name="tb-contrast" value="4.5" />
      <input type="radio" name="tb-contrast" value="7" />
      ${SLIDERS.map((key) => `<input type="range" min="0" max="360" step="0.001" data-tb-slider="${key}" /><output data-tb-readout="${key}"></output>`).join("")}
      ${EDITABLE_TOKENS.map(({ key }) => `<input type="color" data-tb-color="${key}" /><input type="text" data-tb-hex="${key}" />`).join("")}
      <div class="theme-preview" data-tb-preview></div>
      <dl>${SCORES.map((id) => `<dd data-tb-score="${id}"></dd>`).join("")}</dl>
      ${ACTIONS.map((id) => `<button type="button" data-tb-action="${id}">${id}</button>`).join("")}
      <input type="file" data-tb-import />
      <p data-tb-status></p>
    </section>
  `;
}

const action = (id: string) => q<HTMLButtonElement>(`[data-tb-action="${id}"]`);
const hex = (key: string) => q<HTMLInputElement>(`[data-tb-hex="${key}"]`);
const preview = () => q<HTMLElement>("[data-tb-preview]");
const status = () => q("[data-tb-status]").textContent ?? "";

function type(input: HTMLInputElement, value: string, event = "input"): void {
  input.value = value;
  input.dispatchEvent(new Event(event, { bubbles: true }));
}

async function importText(text: string): Promise<void> {
  const input = q<HTMLInputElement>("[data-tb-import]");
  Object.defineProperty(input, "files", {
    configurable: true,
    value: [{ text: async () => text }],
  });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("theme builder page client", () => {
  let cleanup = () => {};

  beforeEach(() => {
    localStorage.clear();
    mountBuilderDom();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-polarity");
    document.documentElement.removeAttribute("style");
    document.body.innerHTML = "";
  });

  it("starts from the active theme and fills the preview and scorecard", () => {
    localStorage.setItem("spheres-wiki-theme", "dark-orc");
    cleanup = initThemeBuilder();
    expect(q<HTMLSelectElement>("[data-tb-preset]").value).toBe("dark-orc");
    expect(q<HTMLInputElement>("[data-tb-name]").value).toBe("My Custom Theme");
    expect(preview().dataset.polarity).toBe("dark");
    expect(preview().style.getPropertyValue("--clr-bg")).toBe(
      THEME_BY_ID["dark-orc"].tokens["--clr-bg"],
    );
    expect(q('[data-tb-score="wcag"]').textContent).toMatch(
      /^\d\/8( · [a-z-]+( APCA)? [\d.]+ < [\d.]+)*$/,
    );
    expect(action("delete").disabled).toBe(true);
  });

  it("previews color edits without mutating the page", () => {
    cleanup = initThemeBuilder();
    type(hex("--clr-brand"), "#123456");
    expect(preview().style.getPropertyValue("--clr-brand")).toBe("#123456");
    expect(preview().style.getPropertyValue("--clr-active")).toBe("#123456");
    expect(q<HTMLInputElement>('[data-tb-color="--clr-brand"]').value).toBe(
      "#123456",
    );
    expect(document.documentElement.getAttribute("style")).toBeNull();
    expect(localStorage.length).toBe(0);

    type(hex("--clr-brand"), "#12");
    expect(hex("--clr-brand").getAttribute("aria-invalid")).toBe("true");
    hex("--clr-brand").dispatchEvent(new Event("change", { bubbles: true }));
    expect(hex("--clr-brand").value).toBe("#123456");
    expect(hex("--clr-brand").hasAttribute("aria-invalid")).toBe(false);
  });

  it("loads a preset, keeps the typed name, and updates slider readouts", () => {
    cleanup = initThemeBuilder();
    type(q<HTMLInputElement>("[data-tb-name]"), "Ember");
    const select = q<HTMLSelectElement>("[data-tb-preset]");
    select.value = "dark-plum";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(preview().style.getPropertyValue("--clr-bg")).toBe(
      THEME_BY_ID["dark-plum"].tokens["--clr-bg"],
    );
    expect(q<HTMLInputElement>("[data-tb-name]").value).toBe("Ember");
    expect(q('[data-tb-readout="surfaceHue"]').textContent).toBe("292°");

    type(q<HTMLInputElement>('[data-tb-slider="brandHue"]'), "40");
    expect(q('[data-tb-readout="brandHue"]').textContent).toBe("40°");
  });

  it("synthesizes, re-harmonizes, and flips polarity", () => {
    cleanup = initThemeBuilder();
    action("synthesize").click();
    expect(status()).toContain("Synthesized");
    const canvas = preview().style.getPropertyValue("--clr-bg");

    action("harmonize").click();
    expect(preview().style.getPropertyValue("--clr-bg")).toBe(canvas);
    expect(status()).toContain("Re-harmonized");

    const dark = q<HTMLInputElement>('input[name="tb-polarity"][value="dark"]');
    dark.checked = true;
    dark.dispatchEvent(new Event("change", { bubbles: true }));
    expect(preview().dataset.polarity).toBe("dark");
    expect(q<HTMLInputElement>('[data-tb-slider="bgLightness"]').max).toBe(
      String(CANVAS_DEPTH.dark.max),
    );
  });

  it("reports unsolvable surfaces instead of throwing", () => {
    cleanup = initThemeBuilder();
    type(hex("--clr-bg"), "#777777");
    type(hex("--clr-surface"), "#808080");
    action("harmonize").click();
    expect(status()).toContain("No accent colors meet");
  });

  it("applies, persists, reloads, and deletes the custom theme", () => {
    cleanup = initThemeBuilder();
    const announced = vi.fn();
    document.addEventListener(CUSTOM_THEME_EVENT, announced);
    type(q<HTMLInputElement>("[data-tb-name]"), "Ember");
    type(hex("--clr-brand"), "#7a1020");
    action("apply").click();

    expect(readSavedCustomTheme()?.name).toBe("Ember");
    expect(localStorage.getItem("spheres-wiki-theme")).toBe("custom");
    expect(document.documentElement.dataset.theme).toBe("custom");
    expect(document.documentElement.style.getPropertyValue("--clr-brand")).toBe(
      "#7a1020",
    );
    expect(action("delete").disabled).toBe(false);

    // A later visit starts from the saved record.
    mountBuilderDom();
    cleanup = initThemeBuilder();
    expect(q<HTMLInputElement>("[data-tb-name]").value).toBe("Ember");
    expect(hex("--clr-brand").value).toBe("#7a1020");

    action("delete").click();
    expect(readSavedCustomTheme()).toBeNull();
    expect(localStorage.getItem("spheres-wiki-theme")).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.style.getPropertyValue("--clr-brand")).toBe(
      "",
    );
    expect(announced).toHaveBeenCalledTimes(2);
    document.removeEventListener(CUSTOM_THEME_EVENT, announced);
  });

  it("keeps the active preset when deleting an inactive custom theme", () => {
    saveCustomTheme(draftToRecord(draftFromPreset("dark-aon")));
    localStorage.setItem("spheres-wiki-theme", "dark-orc");
    cleanup = initThemeBuilder();
    action("delete").click();
    expect(localStorage.getItem("spheres-wiki-theme")).toBe("dark-orc");
  });

  it("copies theme CSS and reports a blocked clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    cleanup = initThemeBuilder();
    action("copy").click();
    await vi.waitFor(() => expect(status()).toContain("CSS copied"));
    expect(writeText.mock.calls[0][0]).toContain(
      ':root[data-theme="my-custom-theme"]',
    );

    writeText.mockRejectedValueOnce(new Error("denied"));
    action("copy").click();
    await vi.waitFor(() => expect(status()).toContain("Copy failed"));
  });

  it("exports sanitized JSON as a named download", () => {
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:theme");
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    cleanup = initThemeBuilder();
    action("export").click();
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(status()).toBe("Exported my-custom-theme.json.");
  });

  it("imports a valid theme and rejects an injected one", async () => {
    cleanup = initThemeBuilder();
    const record = draftToRecord({
      ...draftFromPreset("dark-mahogany"),
      name: "Imported",
    });
    await importText(JSON.stringify(record));
    expect(q<HTMLInputElement>("[data-tb-name]").value).toBe("Imported");
    expect(preview().style.getPropertyValue("--clr-bg")).toBe(
      THEME_BY_ID["dark-mahogany"].tokens["--clr-bg"],
    );
    expect(readSavedCustomTheme()).toBeNull();

    await importText(
      JSON.stringify({
        ...record,
        tokens: { ...record.tokens, "--clr-bg": "red; } body {" },
      }),
    );
    expect(status()).toContain("Import failed");
    expect(q<HTMLInputElement>("[data-tb-name]").value).toBe("Imported");
  });

  it("removes its listeners on cleanup", () => {
    cleanup = initThemeBuilder();
    cleanup();
    action("apply").click();
    expect(readSavedCustomTheme()).toBeNull();
  });

  it("debounces slider synthesis and updates preview, colors, and scorecard", () => {
    vi.useFakeTimers();
    cleanup = initThemeBuilder();
    const synthSpy = vi.spyOn(themeBuilderModel, "synthesizeDraft");
    const initialBrand = preview().style.getPropertyValue("--clr-brand");
    const initialWcag = q('[data-tb-score="wcag"]').textContent;
    const brandSlider = q<HTMLInputElement>('[data-tb-slider="brandHue"]');
    const depthSlider = q<HTMLInputElement>('[data-tb-slider="bgLightness"]');

    type(brandSlider, "30");
    type(brandSlider, "60");
    type(brandSlider, "120");
    type(depthSlider, "0.87");

    expect(q('[data-tb-readout="brandHue"]').textContent).toBe("120°");
    expect(q('[data-tb-readout="bgLightness"]').textContent).toBe("0.870");
    expect(synthSpy).not.toHaveBeenCalled();
    expect(preview().style.getPropertyValue("--clr-brand")).toBe(initialBrand);

    vi.advanceTimersByTime(119);
    expect(synthSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(synthSpy).toHaveBeenCalledTimes(1);
    const updatedBrand = preview().style.getPropertyValue("--clr-brand");
    expect(updatedBrand).not.toBe(initialBrand);
    expect(hex("--clr-brand").value).toBe(updatedBrand);
    expect(q<HTMLInputElement>('[data-tb-color="--clr-brand"]').value).toBe(
      updatedBrand,
    );
    expect(q('[data-tb-score="wcag"]').textContent).not.toBe(initialWcag);
    expect(document.documentElement.getAttribute("style")).toBeNull();
  });

  it("clears resolved warn status on live slider synthesis and warns on solver failure", () => {
    vi.useFakeTimers();
    cleanup = initThemeBuilder();
    type(hex("--clr-bg"), "#777777");
    type(hex("--clr-surface"), "#808080");
    action("harmonize").click();
    expect(q("[data-tb-status]").dataset.tone).toBe("warn");

    type(q<HTMLInputElement>('[data-tb-slider="brandHue"]'), "180");
    vi.advanceTimersByTime(120);
    expect(status()).toBe("");
    expect(q("[data-tb-status]").dataset.tone).toBeUndefined();

    const synthSpy = vi
      .spyOn(themeBuilderModel, "synthesizeDraft")
      .mockImplementationOnce(() => {
        throw new Error("unsolvable");
      });
    type(q<HTMLInputElement>('[data-tb-slider="brandHue"]'), "210");
    vi.advanceTimersByTime(120);
    expect(synthSpy).toHaveBeenCalledTimes(1);
    expect(status()).toContain("No accent colors meet");
    expect(q("[data-tb-status]").dataset.tone).toBe("warn");
    expect(q('[data-tb-readout="brandHue"]').textContent).toBe("210°");
  });

  it("flushes pending slider synthesis immediately on change", () => {
    vi.useFakeTimers();
    cleanup = initThemeBuilder();
    const synthSpy = vi.spyOn(themeBuilderModel, "synthesizeDraft");
    const slider = q<HTMLInputElement>('[data-tb-slider="brandHue"]');
    const initialBrand = preview().style.getPropertyValue("--clr-brand");

    type(slider, "200");
    expect(synthSpy).not.toHaveBeenCalled();

    slider.dispatchEvent(new Event("change", { bubbles: true }));
    expect(synthSpy).toHaveBeenCalledTimes(1);
    expect(preview().style.getPropertyValue("--clr-brand")).not.toBe(
      initialBrand,
    );

    vi.advanceTimersByTime(200);
    expect(synthSpy).toHaveBeenCalledTimes(1);
  });

  it("flushes pending slider synthesis before applying", () => {
    vi.useFakeTimers();
    cleanup = initThemeBuilder();
    const synthSpy = vi.spyOn(themeBuilderModel, "synthesizeDraft");
    const initialBrand = preview().style.getPropertyValue("--clr-brand");

    type(q<HTMLInputElement>('[data-tb-slider="brandHue"]'), "140");
    expect(synthSpy).not.toHaveBeenCalled();

    action("apply").click();
    expect(synthSpy).toHaveBeenCalledTimes(1);
    const saved = readSavedCustomTheme();
    expect(saved?.spec?.brandHue).toBe(140);
    expect(saved?.tokens["--clr-brand"]).toBe(
      preview().style.getPropertyValue("--clr-brand"),
    );
    expect(saved?.tokens["--clr-brand"]).not.toBe(initialBrand);

    vi.advanceTimersByTime(200);
    expect(synthSpy).toHaveBeenCalledTimes(1);
  });

  it("updates accents and scorecard when switching tb-contrast, and warns with updated scorecard if unsolvable", () => {
    cleanup = initThemeBuilder();
    const initialBrand = preview().style.getPropertyValue("--clr-brand");
    const aaa = q<HTMLInputElement>('input[name="tb-contrast"][value="7"]');
    aaa.checked = true;
    aaa.dispatchEvent(new Event("change", { bubbles: true }));

    expect(status()).toContain("AAA 7.0:1");
    expect(preview().style.getPropertyValue("--clr-brand")).not.toBe(
      initialBrand,
    );
    expect(q('[data-tb-score="ratio"]').textContent).toContain("AAA");

    type(hex("--clr-bg"), "#777777");
    type(hex("--clr-surface"), "#808080");
    const aa = q<HTMLInputElement>('input[name="tb-contrast"][value="4.5"]');
    aa.checked = true;
    aa.dispatchEvent(new Event("change", { bubbles: true }));
    expect(status()).toContain("No accent colors meet");
    expect(q('[data-tb-score="ratio"]').textContent).toContain(
      "below AA 4.5 target",
    );

    aaa.checked = true;
    aaa.dispatchEvent(new Event("change", { bubbles: true }));
    expect(status()).toContain("No accent colors meet");
    expect(q('[data-tb-score="ratio"]').textContent).toContain(
      "below AAA 7.0 target",
    );
  });

  it("updates preview immediately on color input while debouncing scorecard and flushing on change", () => {
    vi.useFakeTimers();
    cleanup = initThemeBuilder();
    const auditSpy = vi.spyOn(themeBuilderModel, "auditDraft");
    auditSpy.mockClear();

    const picker = q<HTMLInputElement>('[data-tb-color="--clr-brand"]');
    type(picker, "#112233");
    type(picker, "#223344");
    type(picker, "#334455");

    expect(preview().style.getPropertyValue("--clr-brand")).toBe("#334455");
    expect(hex("--clr-brand").value).toBe("#334455");
    expect(auditSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(120);
    expect(auditSpy).toHaveBeenCalledTimes(1);

    type(picker, "#445566");
    expect(preview().style.getPropertyValue("--clr-brand")).toBe("#445566");
    expect(auditSpy).toHaveBeenCalledTimes(1);

    picker.dispatchEvent(new Event("change", { bubbles: true }));
    expect(auditSpy).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(200);
    expect(auditSpy).toHaveBeenCalledTimes(2);
  });

  it("cancels pending debounce timers on astro:before-swap", () => {
    vi.useFakeTimers();
    cleanup = initThemeBuilder();
    const synthSpy = vi.spyOn(themeBuilderModel, "synthesizeDraft");
    const auditSpy = vi.spyOn(themeBuilderModel, "auditDraft");
    auditSpy.mockClear();

    type(q<HTMLInputElement>('[data-tb-slider="brandHue"]'), "95");
    document.dispatchEvent(new Event("astro:before-swap"));
    vi.advanceTimersByTime(500);
    expect(synthSpy).not.toHaveBeenCalled();

    cleanup = initThemeBuilder();
    auditSpy.mockClear();
    type(q<HTMLInputElement>('[data-tb-color="--clr-brand"]'), "#123456");
    document.dispatchEvent(new Event("astro:before-swap"));
    vi.advanceTimersByTime(500);
    expect(auditSpy).not.toHaveBeenCalled();
  });

  it("matches the data hooks rendered by ThemeBuilder.astro", () => {
    const component = readFileSync(
      "packages/core/src/components/ThemeBuilder.astro",
      "utf8",
    );
    for (const hook of [
      "data-theme-builder",
      "data-tb-preset",
      "data-tb-name",
      "data-tb-slider",
      "data-tb-readout",
      "data-tb-color",
      "data-tb-hex",
      "data-tb-preview",
      "data-tb-score",
      "data-tb-import",
      "data-tb-status",
      'name: "tb-polarity"',
      'name: "tb-contrast"',
    ]) {
      expect(component).toContain(hook);
    }
    for (const id of ACTIONS) {
      expect(component).toContain(`data-tb-action="${id}"`);
    }
    for (const key of [...SLIDERS, ...SCORES]) {
      expect(component).toContain(`"${key}"`);
    }
  });

  it("rejects oversized import files before reading file contents", async () => {
    cleanup = initThemeBuilder();
    const input = q<HTMLInputElement>("[data-tb-import]");
    const readText = vi.fn(async () => "{}");
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [{ size: MAX_THEME_IMPORT_BYTES + 1, text: readText }],
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(readText).not.toHaveBeenCalled();
    expect(status()).toContain("Import failed.");
    expect(status()).toContain("KB");
  });

  it("reuses the cached audit from synthesizeDraft without re-running auditDraft", () => {
    cleanup = initThemeBuilder();
    const auditSpy = vi.spyOn(themeBuilderModel, "auditDraft");
    auditSpy.mockClear();

    action("synthesize").click();
    expect(auditSpy).not.toHaveBeenCalled();
    expect(q('[data-tb-score="wcag"]').textContent).toMatch(/^\d+\/\d+/);
  });

  it("defers Theme Builder initialization until its hidden tab panel activates", () => {
    const panel = document.createElement("div");
    panel.dataset.tabPanel = "theme-builder";
    panel.hidden = true;
    const root = q<HTMLElement>("[data-theme-builder]");
    panel.append(root);
    document.body.append(panel);

    const auditSpy = vi.spyOn(themeBuilderModel, "auditDraft");
    auditSpy.mockClear();

    document.dispatchEvent(new Event("astro:page-load"));
    expect(auditSpy).not.toHaveBeenCalled();

    panel.hidden = false;
    dispatchTabActivated({
      containerId: "pref-tabs",
      slug: "theme-builder",
      panel,
      hydrated: true,
    });
    expect(auditSpy).toHaveBeenCalledTimes(1);

    // Subsequent activations do not double-mount
    dispatchTabActivated({
      containerId: "pref-tabs",
      slug: "theme-builder",
      panel,
      hydrated: true,
    });
    expect(auditSpy).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event("astro:before-swap"));
  });
});
