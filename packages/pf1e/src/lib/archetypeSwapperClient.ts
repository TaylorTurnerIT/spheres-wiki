import { getClientEntryPolicy } from "@spheres-wiki/core/contracts/entryPolicy";
import { TOC_REFRESH_EVENT } from "@spheres-wiki/core/lib/tocEngine";
import { createTomSelect } from "@spheres-wiki/core/lib/tomSelectInit";
import {
  describeConflict,
  findArchetypeConflict,
  isArchetypeCompatible,
} from "./archetypeSwap";
import {
  applyArchetypeSwap,
  type RenderedSwapFeature,
  snapshotClassPage,
} from "./archetypeSwapDom";
import { CLASS_FEATURES_RESET_EVENT } from "./classPageClient";

interface SnapshotArchetypeOption {
  value: string;
  text: string;
  name: string;
  desc: string;
  prefSystem?: string;
  prefProvenance?: string;
  order: number;
  optionEl: HTMLOptionElement;
}

export interface MountArchetypeSwapperOptions {
  focus?: boolean;
  open?: boolean;
}

const featuresCache = new Map<string, Promise<RenderedSwapFeature[]>>();
let activeTomSelect: any = null;
let cleanupActive: () => void = () => {};

function snapshotSelectOptions(
  selectEl: HTMLSelectElement,
): SnapshotArchetypeOption[] {
  return Array.from(selectEl.options).map((opt, idx) => ({
    value: opt.value,
    text: opt.textContent ?? opt.dataset.name ?? opt.value,
    name: opt.dataset.name ?? opt.textContent ?? opt.value,
    desc: opt.dataset.desc ?? "",
    prefSystem: opt.dataset.optPrefSystem,
    prefProvenance: opt.dataset.optPrefProvenance,
    order: idx + 1,
    optionEl: opt,
  }));
}

function readSelectedValues(ts: any): string[] {
  const raw = ts?.getValue?.();
  if (Array.isArray(raw)) return raw.filter(Boolean);
  return raw ? [String(raw)] : [];
}

function syncArchetypeUrlParam(values: string[]): void {
  const urlParams = new URLSearchParams(window.location.search);
  if (values.length > 0) {
    urlParams.set("archetypes", values.join(","));
  } else {
    urlParams.delete("archetypes");
  }
  const query = urlParams.toString();
  const newUrl =
    window.location.pathname +
    (query ? `?${query}` : "") +
    window.location.hash;
  window.history.replaceState(window.history.state, "", newUrl);
}

function applyOptionVisibilityToTomSelect(
  ts: any,
  allOptions: SnapshotArchetypeOption[],
): {
  optionsChanged: boolean;
  selectionChanged: boolean;
  keptSelected: string[];
} {
  const policy = getClientEntryPolicy();
  const visibleIds = new Set(
    allOptions
      .filter((opt) =>
        policy.isEntryVisible(opt.prefSystem, opt.prefProvenance),
      )
      .map((opt) => opt.value),
  );
  const currentSelected = readSelectedValues(ts);
  const keptSelected = currentSelected.filter((id) => visibleIds.has(id));
  const selectionChanged = keptSelected.length !== currentSelected.length;
  let optionsChanged = false;

  for (const opt of allOptions) {
    const present = Object.hasOwn(ts.options, opt.value);
    if (visibleIds.has(opt.value)) {
      if (!present) {
        ts.addOption({
          value: opt.value,
          text: opt.text,
          name: opt.name,
          desc: opt.desc,
          $order: opt.order,
          $option: opt.optionEl,
        });
        optionsChanged = true;
      }
    } else if (present) {
      opt.optionEl.selected = false;
      ts.removeOption(opt.value, true);
      optionsChanged = true;
    }
  }

  if (optionsChanged) {
    ts.refreshOptions(false);
  }

  return { optionsChanged, selectionChanged, keptSelected };
}

function readTemplateFeature(t: HTMLTemplateElement): RenderedSwapFeature {
  const body = t.content.querySelector(".archetype-feature-rendered-content");
  const nonExclusiveTargets = t.dataset.nonExclusiveTargets
    ? (JSON.parse(t.dataset.nonExclusiveTargets) as string[])
    : [];
  const compatibleWith = t.dataset.compatibleWith
    ? (JSON.parse(t.dataset.compatibleWith) as string[])
    : [];
  return {
    featureId: t.dataset.featureId ?? "",
    name: t.dataset.name ?? "",
    ...(t.dataset.href ? { href: t.dataset.href } : {}),
    archetypeId: t.dataset.archetypeId ?? "",
    level: JSON.parse(t.dataset.level ?? "1"),
    replaces: JSON.parse(t.dataset.replaces ?? "[]"),
    alters: JSON.parse(t.dataset.alters ?? "[]"),
    mutuallyExclusive: JSON.parse(t.dataset.mutuallyExclusive ?? "true"),
    ...(nonExclusiveTargets.length > 0 ? { nonExclusiveTargets } : {}),
    ...(compatibleWith.length > 0 ? { compatibleWith } : {}),
    classOverrides: JSON.parse(t.dataset.classOverrides ?? "{}"),
    html: body?.innerHTML ?? "",
  };
}

function showWarning(
  banner: HTMLElement | null,
  message: string,
  label = "Archetype conflict",
): void {
  if (!banner) return;
  banner.hidden = !message;
  banner.innerHTML = "";
  if (!message) return;
  const strong = document.createElement("strong");
  strong.className = "warning-label";
  strong.textContent = label;
  const text = document.createElement("span");
  text.className = "warning-text";
  text.textContent = message;
  banner.append(strong, text);
}

export function fetchArchetypeSwapFeatures(
  src: string,
): Promise<RenderedSwapFeature[]> {
  const cached = featuresCache.get(src);
  if (cached) return cached;
  const request = fetch(src)
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(
          `Archetype features request failed: ${response.status}`,
        );
      }
      const data: unknown = await response.json();
      if (!Array.isArray(data)) {
        throw new Error("Invalid archetype features payload");
      }
      return data as RenderedSwapFeature[];
    })
    .catch((error) => {
      featuresCache.delete(src);
      throw error;
    });
  featuresCache.set(src, request);
  return request;
}

function resolveInlineTemplates(): RenderedSwapFeature[] {
  return Array.from(
    document.querySelectorAll<HTMLTemplateElement>(
      ".archetype-feature-template",
    ),
    readTemplateFeature,
  );
}

function createSwapper(optionName: (id: string) => string) {
  const banner = document.querySelector<HTMLElement>(
    ".archetype-warning-banner",
  );
  let features: RenderedSwapFeature[] = resolveInlineTemplates();
  const baseNames = new Map(
    Array.from(
      document.querySelectorAll<HTMLElement>(".class-feature"),
      (card) => [card.id, card.dataset.name ?? card.id],
    ),
  );
  const restore = snapshotClassPage(document);

  function setFeatures(next: RenderedSwapFeature[]): void {
    features = next;
  }

  function show(selectedIds: string[]): void {
    restore();
    // The restore created new trait catalog elements; they need listeners.
    document.dispatchEvent(new CustomEvent(CLASS_FEATURES_RESET_EVENT));
    const active = features.filter((f) => selectedIds.includes(f.archetypeId));
    const conflict = findArchetypeConflict(active, baseNames);
    showWarning(
      banner,
      conflict
        ? describeConflict(
            conflict,
            optionName,
            (id) => baseNames.get(id) ?? id,
          )
        : "",
    );
    if (!conflict && active.length > 0) {
      applyArchetypeSwap(document, active, optionName);
    }
  }

  function update(selectedIds: string[]): void {
    show(selectedIds);
    // The outlines have new entries and targets; the scroll-spy rebinds.
    document.dispatchEvent(new CustomEvent(TOC_REFRESH_EVENT));
  }

  return {
    getFeatures: () => features,
    setFeatures,
    baseNames,
    banner,
    update,
  };
}

function hydrateArchetypesFromUrl(
  ts: any,
  optionNameById: Map<string, string>,
  onApply: (ids: string[]) => void,
): void {
  const urlParams = new URLSearchParams(window.location.search);
  if (!urlParams.has("archetypes")) return;
  const rawIds = (urlParams.get("archetypes") ?? "").split(",").filter(Boolean);
  const requestedIds = Array.from(new Set(rawIds));
  const activeIds = requestedIds.filter((id) => Object.hasOwn(ts.options, id));
  if (activeIds.length > 0) {
    ts.setValue(activeIds, true);
    if (activeIds.length !== rawIds.length) syncArchetypeUrlParam(activeIds);
    onApply(activeIds);
  } else {
    syncArchetypeUrlParam([]);
  }
  const hiddenByPrefs = requestedIds
    .filter((id) => !activeIds.includes(id) && optionNameById.has(id))
    .map((id) => optionNameById.get(id) ?? id);
  if (hiddenByPrefs.length === 0) return;
  const banner = document.querySelector<HTMLElement>(
    ".archetype-warning-banner",
  );
  if (banner?.hidden) {
    showWarning(
      banner,
      `Hidden by active content preferences: ${hiddenByPrefs.join(", ")}.`,
      "Archetype hidden",
    );
  }
}

function updateOptionDisabled(
  ts: any,
  optValue: string,
  opt: any,
  disabled: boolean,
): void {
  if (opt.disabled === disabled) return;
  opt.disabled = disabled;
  if (opt.$div && !ts.dropdown_content?.contains(opt.$div)) {
    opt.$div.remove();
    delete opt.$div;
  }
  const wasActive = ts.activeOption?.dataset?.value === optValue;
  ts.updateOption(optValue, opt);
  if (disabled && wasActive) {
    const nextSelectable = ts.selectable?.()?.[0];
    if (nextSelectable) {
      ts.setActiveOption(nextSelectable);
    } else {
      ts.clearActiveOption();
    }
  }
}

export function cleanupArchetypeSwapper(): void {
  cleanupActive();
  cleanupActive = () => {};
}

export async function mountArchetypeSwapper(
  selectEl: HTMLSelectElement,
  mountOpts: MountArchetypeSwapperOptions = {},
): Promise<void> {
  if (activeTomSelect && activeTomSelect.input === selectEl) {
    if (mountOpts.focus) activeTomSelect.focus();
    if (mountOpts.open) activeTomSelect.open();
    return;
  }

  cleanupArchetypeSwapper();
  const controller = new AbortController();
  const { signal } = controller;
  cleanupActive = () => {
    controller.abort();
    if (activeTomSelect) {
      activeTomSelect.destroy();
      activeTomSelect = null;
    }
  };

  const group = selectEl.closest<HTMLElement>(".archetypes-selector-group");
  const featuresSrc = group?.dataset.archetypeFeaturesSrc;
  const allOptions = snapshotSelectOptions(selectEl);
  const optionNameById = new Map(
    allOptions.map((opt) => [opt.value, opt.name]),
  );
  const swapper = createSwapper((id) => optionNameById.get(id) ?? id);

  let featuresReady = !featuresSrc;
  let pendingSelectedIds: string[] | null = null;

  const syncOptionCompatibility = (currentSelected: string[]): void => {
    if (!activeTomSelect || !featuresReady) return;
    const features = swapper.getFeatures();
    Object.keys(activeTomSelect.options).forEach((optValue) => {
      const isSelected = currentSelected.includes(optValue);
      const opt = activeTomSelect.options[optValue];
      if (!isSelected) {
        const comp = isArchetypeCompatible(
          optValue,
          currentSelected,
          features,
          swapper.baseNames,
        );
        updateOptionDisabled(activeTomSelect, optValue, opt, !comp);
      } else if (opt.disabled) {
        updateOptionDisabled(activeTomSelect, optValue, opt, false);
      }
    });
  };

  const applySelection = (selectedIds: string[]): void => {
    if (!featuresReady) {
      pendingSelectedIds = selectedIds;
      return;
    }
    swapper.update(selectedIds);
    syncOptionCompatibility(selectedIds);
  };

  const syncVisibleOptions = (): void => {
    if (!activeTomSelect || signal.aborted) return;
    const { optionsChanged, selectionChanged, keptSelected } =
      applyOptionVisibilityToTomSelect(activeTomSelect, allOptions);
    if (selectionChanged) {
      syncArchetypeUrlParam(keptSelected);
      applySelection(keptSelected);
    } else if (optionsChanged && keptSelected.length > 0) {
      syncOptionCompatibility(keptSelected);
    }
  };

  document.getElementById("archetype-select-placeholder")?.remove();
  selectEl.classList.remove("ts-hidden-select");
  activeTomSelect = createTomSelect(selectEl, {
    placeholder: "Select Archetypes...",
    plugins: ["remove_button"],
    closeAfterSelect: true,
    maxOptions: null,
    render: {
      option: (data: any, escapeText: any) =>
        `<div class="ts-custom-option"><span class="title">${escapeText(data.text)}</span><div class="description">${escapeText(data.desc || "")}</div></div>`,
    },
    onChange: (values: string[]) => {
      if (signal.aborted) return;
      const currentSelected = values || [];
      syncArchetypeUrlParam(currentSelected);
      applySelection(currentSelected);
    },
  });

  syncVisibleOptions();

  const unsubscribePrefs = getClientEntryPolicy().onPreferencesApplied(() => {
    syncVisibleOptions();
  });
  signal.addEventListener("abort", unsubscribePrefs, { once: true });

  const featuresPromise = featuresSrc
    ? fetchArchetypeSwapFeatures(featuresSrc)
    : null;

  hydrateArchetypesFromUrl(activeTomSelect, optionNameById, (activeIds) => {
    applySelection(activeIds);
  });

  if (mountOpts.focus) activeTomSelect.focus();
  if (mountOpts.open) activeTomSelect.open();

  if (featuresPromise) {
    try {
      const loaded = await featuresPromise;
      if (signal.aborted) return;
      swapper.setFeatures(loaded);
      featuresReady = true;
      const activeIds =
        pendingSelectedIds ?? readSelectedValues(activeTomSelect);
      pendingSelectedIds = null;
      if (activeIds.length > 0) {
        swapper.update(activeIds);
        syncOptionCompatibility(activeIds);
      }
    } catch {
      if (signal.aborted) return;
      showWarning(
        swapper.banner,
        "Unable to load archetype feature data. Reload the page to retry.",
        "Archetype load failed",
      );
    }
  }
}
