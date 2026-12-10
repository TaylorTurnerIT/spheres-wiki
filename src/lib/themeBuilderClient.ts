// Theme Builder DOM binding for /preferences/. All state lives in a draft; the
// page theme changes only on Apply.

import type { ThemeTokenKey } from "@/config/themes";
import {
  auditDraft,
  type BuilderDraft,
  CANVAS_DEPTH,
  draftCss,
  draftFromPreset,
  draftFromRecord,
  draftToRecord,
  flipDraftPolarity,
  harmonizeDraft,
  type SliderKey,
  scoreRows,
  setDraftToken,
  synthesizeDraft,
  themeSlug,
} from "@/lib/themeBuilderModel";
import {
  clearCustomTheme,
  parseCustomTheme,
  readSavedCustomTheme,
  readSavedThemePreference,
  saveCustomTheme,
} from "@/lib/themeRuntime";
import {
  CUSTOM_THEME_EVENT,
  readThemeState,
  requestThemeChange,
} from "@/lib/themeSwitch";
import type { ThemePolarity } from "@/lib/themeSynth";

interface Builder {
  root: HTMLElement;
  draft: BuilderDraft;
  signal: AbortSignal;
}

const SLIDER_FORMAT: Record<SliderKey, (value: number) => string> = {
  surfaceHue: (value) => `${Math.round(value)}°`,
  surfaceChroma: (value) => value.toFixed(3),
  bgLightness: (value) => value.toFixed(3),
  brandHue: (value) => `${Math.round(value)}°`,
};

function find<T extends Element>(builder: Builder, selector: string): T | null {
  return builder.root.querySelector<T>(selector);
}

function findAll<T extends Element>(builder: Builder, selector: string): T[] {
  return Array.from(builder.root.querySelectorAll<T>(selector));
}

function setStatus(
  builder: Builder,
  message: string,
  tone: "info" | "warn" = "info",
): void {
  const status = find<HTMLElement>(builder, "[data-tb-status]");
  if (!status) return;
  status.textContent = message;
  status.dataset.tone = tone;
}

function renderReadout(builder: Builder, key: SliderKey): void {
  const readout = find(builder, `[data-tb-readout="${key}"]`);
  if (readout) {
    readout.textContent = SLIDER_FORMAT[key](builder.draft.spec[key]);
  }
}

function renderSliders(builder: Builder): void {
  const depth = CANVAS_DEPTH[builder.draft.spec.polarity];
  for (const slider of findAll<HTMLInputElement>(builder, "[data-tb-slider]")) {
    const key = slider.dataset.tbSlider as SliderKey;
    if (key === "bgLightness") {
      slider.min = String(depth.min);
      slider.max = String(depth.max);
    }
    slider.value = String(builder.draft.spec[key]);
    renderReadout(builder, key);
  }
}

function checkRadio(builder: Builder, name: string, value: string): void {
  for (const radio of findAll<HTMLInputElement>(
    builder,
    `input[name="${name}"]`,
  )) {
    radio.checked = radio.value === value;
  }
}

function renderControls(builder: Builder): void {
  const name = find<HTMLInputElement>(builder, "[data-tb-name]");
  if (name) name.value = builder.draft.name;
  checkRadio(builder, "tb-polarity", builder.draft.spec.polarity);
  checkRadio(
    builder,
    "tb-contrast",
    builder.draft.spec.minContrast >= 7 ? "7" : "4.5",
  );
  renderSliders(builder);
}

/** Refresh the color inputs, leaving the one being typed in untouched. */
function renderColorFields(builder: Builder, source?: Element): void {
  for (const input of findAll<HTMLInputElement>(
    builder,
    "[data-tb-color], [data-tb-hex]",
  )) {
    if (input === source) continue;
    const key = (input.dataset.tbColor ?? input.dataset.tbHex) as ThemeTokenKey;
    input.value = builder.draft.tokens[key];
    input.removeAttribute("aria-invalid");
  }
}

function renderPreview(builder: Builder): void {
  const preview = find<HTMLElement>(builder, "[data-tb-preview]");
  if (!preview) return;
  const { spec, tokens } = builder.draft;
  preview.dataset.polarity = spec.polarity;
  preview.style.colorScheme = spec.polarity;
  for (const [key, value] of Object.entries(tokens)) {
    preview.style.setProperty(key, value);
  }
}

function renderScorecard(builder: Builder): void {
  for (const row of scoreRows(auditDraft(builder.draft))) {
    const cell = find<HTMLElement>(builder, `[data-tb-score="${row.id}"]`);
    if (!cell) continue;
    cell.textContent = row.value;
    cell.dataset.tone = row.tone;
  }
}

function renderPalette(builder: Builder, source?: Element): void {
  renderColorFields(builder, source);
  renderPreview(builder);
  renderScorecard(builder);
}

function renderSavedState(builder: Builder): void {
  const remove = find<HTMLButtonElement>(builder, '[data-tb-action="delete"]');
  if (remove) remove.disabled = !readSavedCustomTheme();
}

function loadDraft(builder: Builder, draft: BuilderDraft): void {
  builder.draft = draft;
  renderControls(builder);
  renderPalette(builder);
}

function runSolver(
  builder: Builder,
  solve: () => BuilderDraft,
  success: string,
): void {
  try {
    loadDraft(builder, solve());
    setStatus(builder, success);
  } catch {
    renderControls(builder);
    setStatus(
      builder,
      "No accent colors meet the contrast target on these surfaces. Change the surfaces or select AA.",
      "warn",
    );
  }
}

function announceSavedChange(builder: Builder): void {
  document.dispatchEvent(new CustomEvent(CUSTOM_THEME_EVENT));
  renderSavedState(builder);
}

function applyDraft(builder: Builder): void {
  const record = draftToRecord(builder.draft);
  if (!saveCustomTheme(record)) {
    setStatus(
      builder,
      "Save failed. Your browser blocked local storage.",
      "warn",
    );
    return;
  }
  requestThemeChange("custom");
  announceSavedChange(builder);
  setStatus(builder, `Saved and applied “${record.name}”.`);
}

function deleteSaved(builder: Builder): void {
  const wasActive = readSavedThemePreference() === "custom";
  clearCustomTheme();
  if (wasActive) requestThemeChange("system");
  announceSavedChange(builder);
  setStatus(builder, "Deleted the saved custom theme.");
}

async function copyCss(builder: Builder): Promise<void> {
  try {
    await navigator.clipboard.writeText(draftCss(builder.draft));
    setStatus(builder, "CSS copied to the clipboard.");
  } catch {
    setStatus(
      builder,
      "Copy failed. Your browser blocked clipboard access.",
      "warn",
    );
  }
}

function exportJson(builder: Builder): void {
  const record = parseCustomTheme(draftToRecord(builder.draft));
  if (!record) return;
  const href = URL.createObjectURL(
    new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = href;
  link.download = `${themeSlug(record.name)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 0);
  setStatus(builder, `Exported ${link.download}.`);
}

async function importJson(
  builder: Builder,
  input: HTMLInputElement,
): Promise<void> {
  const file = input.files?.[0];
  if (!file) return;
  const record = parseCustomTheme(await file.text());
  input.value = "";
  if (builder.signal.aborted) return;
  if (!record) {
    setStatus(
      builder,
      "Import failed. The file is not a valid theme export.",
      "warn",
    );
    return;
  }
  loadDraft(builder, draftFromRecord(record));
  setStatus(builder, `Imported “${record.name}”. Select Apply to use it.`);
}

const ACTIONS: Record<string, (builder: Builder) => void> = {
  synthesize: (builder) =>
    runSolver(
      builder,
      () => synthesizeDraft(builder.draft),
      "Synthesized a new palette.",
    ),
  harmonize: (builder) =>
    runSolver(
      builder,
      () => harmonizeDraft(builder.draft),
      "Re-harmonized the accents against your surfaces.",
    ),
  apply: applyDraft,
  delete: deleteSaved,
  copy: (builder) => void copyCss(builder),
  export: exportJson,
  import: (builder) =>
    find<HTMLInputElement>(builder, "[data-tb-import]")?.click(),
};

function editColor(builder: Builder, input: HTMLInputElement): void {
  const key = (input.dataset.tbColor ?? input.dataset.tbHex) as ThemeTokenKey;
  const next = setDraftToken(builder.draft, key, input.value);
  if (!next) {
    input.setAttribute("aria-invalid", "true");
    return;
  }
  input.removeAttribute("aria-invalid");
  builder.draft = next;
  renderPalette(builder, input);
}

function editSlider(builder: Builder, input: HTMLInputElement): void {
  const key = input.dataset.tbSlider as SliderKey;
  builder.draft.spec = { ...builder.draft.spec, [key]: Number(input.value) };
  renderReadout(builder, key);
}

function handleInput(builder: Builder, input: HTMLInputElement): void {
  if (input.matches("[data-tb-color], [data-tb-hex]")) {
    editColor(builder, input);
  } else if (input.matches("[data-tb-slider]")) {
    editSlider(builder, input);
  } else if (input.matches("[data-tb-name]")) {
    builder.draft.name = input.value;
  }
}

const CHANGE_HANDLERS: readonly [
  string,
  (builder: Builder, input: HTMLInputElement) => void,
][] = [
  [
    "[data-tb-preset]",
    (builder, input) => {
      if (!input.value) return;
      loadDraft(builder, draftFromPreset(input.value, builder.draft.name));
      setStatus(builder, "Loaded the preset into the builder.");
    },
  ],
  [
    'input[name="tb-polarity"]',
    (builder, input) =>
      runSolver(
        builder,
        () => flipDraftPolarity(builder.draft, input.value as ThemePolarity),
        `Synthesized a ${input.value} palette.`,
      ),
  ],
  [
    'input[name="tb-contrast"]',
    (builder, input) => {
      builder.draft.spec = {
        ...builder.draft.spec,
        minContrast: Number(input.value),
      };
      renderScorecard(builder);
    },
  ],
  // Restore the last valid value when a hex field is left incomplete.
  ["[data-tb-hex]", (builder) => renderColorFields(builder)],
  ["[data-tb-import]", (builder, input) => void importJson(builder, input)],
];

function bindEvents(builder: Builder): void {
  const { root, signal } = builder;
  root.addEventListener(
    "click",
    (event) => {
      const button = (event.target as Element).closest<HTMLElement>(
        "[data-tb-action]",
      );
      ACTIONS[button?.dataset.tbAction ?? ""]?.(builder);
    },
    { signal },
  );
  root.addEventListener(
    "input",
    (event) => handleInput(builder, event.target as HTMLInputElement),
    { signal },
  );
  root.addEventListener(
    "change",
    (event) => {
      const input = event.target as HTMLInputElement;
      const match = CHANGE_HANDLERS.find(([selector]) =>
        input.matches(selector),
      );
      match?.[1](builder, input);
    },
    { signal },
  );
}

let cleanupThemeBuilder = () => {};

/** Bind the Theme Builder, starting from the saved custom or active theme. */
export function initThemeBuilder(): () => void {
  cleanupThemeBuilder();
  const root = document.querySelector<HTMLElement>("[data-theme-builder]");
  if (!root) {
    cleanupThemeBuilder = () => {};
    return cleanupThemeBuilder;
  }

  const controller = new AbortController();
  const saved = readSavedCustomTheme();
  const activeId = readThemeState().selection.themeId;
  const builder: Builder = {
    root,
    draft: saved ? draftFromRecord(saved) : draftFromPreset(activeId),
    signal: controller.signal,
  };
  const preset = find<HTMLSelectElement>(builder, "[data-tb-preset]");
  if (preset) preset.value = saved ? "" : activeId;

  bindEvents(builder);
  loadDraft(builder, builder.draft);
  renderSavedState(builder);

  cleanupThemeBuilder = () => controller.abort();
  return cleanupThemeBuilder;
}

const runtimeKey = "__spheresWikiThemeBuilderRuntime";
const win = typeof window !== "undefined" ? (window as any) : null;
if (typeof document !== "undefined" && !win?.[runtimeKey]) {
  if (win) win[runtimeKey] = true;
  document.addEventListener("astro:before-swap", () => {
    cleanupThemeBuilder();
    cleanupThemeBuilder = () => {};
  });
  document.addEventListener("astro:page-load", () => {
    initThemeBuilder();
  });
}
