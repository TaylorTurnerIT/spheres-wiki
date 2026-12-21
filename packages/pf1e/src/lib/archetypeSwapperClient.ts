/**
 * Client lifecycle controller for the PF1e Archetype Swapper.
 *
 * Models page lifecycle explicitly as a discriminated typestate
 * (`unmounted -> hydrated -> active -> disposed`) so non-class View
 * Transitions never snapshot the page, double-init is prevented, and all
 * listeners/adapters tear down cleanly on `astro:before-swap` (SPEC V25).
 * Supports both lazy static JSON endpoints (`featuresSrc`, preserving cold
 * page payload budgets) and inline compacted `<template>` fallbacks.
 */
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
  readonly value: string;
  readonly text: string;
  readonly name: string;
  readonly desc: string;
  readonly prefSystem?: string;
  readonly prefProvenance?: string;
  readonly order: number;
  readonly optionEl: HTMLOptionElement;
}

type TomSelectInstance = NonNullable<ReturnType<typeof createTomSelect>>;

interface TomSelectOptionData {
  value: string;
  text: string;
  name: string;
  desc: string;
  disabled?: boolean;
  $order: number;
  $option: HTMLOptionElement;
  $div?: HTMLElement;
}

interface VisibilitySyncResult {
  readonly optionsChanged: boolean;
  readonly selectionChanged: boolean;
  readonly keptSelected: string[];
  readonly removedSelected: string[];
  readonly reexposedIds: string[];
}

export interface SwapperSelectAdapter {
  getSelected(): string[];
  setSelected(ids: readonly string[]): void;
  hasOption(id: string): boolean;
  syncVisibility(
    allOptions: readonly SnapshotArchetypeOption[],
    visibleIds: ReadonlySet<string>,
    hiddenByPrefsIds: ReadonlySet<string>,
  ): VisibilitySyncResult;
  syncCompatibility(
    currentSelected: readonly string[],
    features: readonly RenderedSwapFeature[],
    baseNames: ReadonlyMap<string, string>,
  ): void;
  focus?(): void;
  open?(): void;
  destroy(): void;
}

export interface HydratedSwapperContext {
  readonly doc: Document;
  readonly win: Window;
  readonly selectEl: HTMLSelectElement;
  readonly banner: HTMLElement | null;
  readonly allOptions: readonly SnapshotArchetypeOption[];
  readonly optionNameById: ReadonlyMap<string, string>;
  features: readonly RenderedSwapFeature[];
  featuresReady: boolean;
  pendingSelectedIds: string[] | null;
  readonly baseNames: ReadonlyMap<string, string>;
  readonly restore: () => void;
  readonly controller: AbortController;
  readonly hiddenByPrefsIds: Set<string>;
  readonly urlOrder: string[];
}

export interface ActiveSwapperContext extends HydratedSwapperContext {
  readonly adapter: SwapperSelectAdapter;
}

export type SwapperLifecycleState =
  | { readonly phase: "unmounted" }
  | { readonly phase: "hydrated"; readonly ctx: HydratedSwapperContext }
  | { readonly phase: "active"; readonly ctx: ActiveSwapperContext }
  | { readonly phase: "disposed" };

export interface SwapperInitOptions {
  readonly doc?: Document;
  readonly win?: Window;
  readonly createAdapter?: (
    selectEl: HTMLSelectElement,
    signal: AbortSignal,
    onChange: (values: string[]) => void,
  ) => SwapperSelectAdapter;
}

export interface MountArchetypeSwapperOptions extends SwapperInitOptions {
  readonly focus?: boolean;
  readonly open?: boolean;
}

const featuresCache = new Map<string, Promise<RenderedSwapFeature[]>>();
let state: SwapperLifecycleState = { phase: "unmounted" };

function parseJsonOrDefault<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseTemplateLevel(raw: string | undefined): number | number[] {
  const parsed = parseJsonOrDefault<unknown>(raw, 0);
  if (typeof parsed === "number" && Number.isFinite(parsed)) return parsed;
  if (Array.isArray(parsed)) {
    const valid = parsed.filter(
      (value): value is number =>
        typeof value === "number" && Number.isFinite(value),
    );
    return valid.length > 0 ? valid : 0;
  }
  return 0;
}

function readTemplateFeature(t: HTMLTemplateElement): RenderedSwapFeature {
  const nonExclusiveTargets = parseJsonOrDefault<string[]>(
    t.dataset.nonExclusiveTargets,
    [],
  );
  const compatibleWith = parseJsonOrDefault<string[]>(
    t.dataset.compatibleWith,
    [],
  );
  const mutuallyExclusive =
    t.dataset.mutuallyExclusive === undefined
      ? true
      : t.dataset.mutuallyExclusive !== "false";
  const body = t.content.querySelector(".archetype-feature-rendered-content");
  return {
    featureId: t.dataset.featureId ?? "",
    name: t.dataset.name ?? "",
    ...(t.dataset.href ? { href: t.dataset.href } : {}),
    archetypeId: t.dataset.archetypeId ?? "",
    level: parseTemplateLevel(t.dataset.level),
    replaces: parseJsonOrDefault<string[]>(t.dataset.replaces, []),
    alters: parseJsonOrDefault<string[]>(t.dataset.alters, []),
    mutuallyExclusive,
    ...(nonExclusiveTargets.length > 0 ? { nonExclusiveTargets } : {}),
    ...(compatibleWith.length > 0 ? { compatibleWith } : {}),
    classOverrides: parseJsonOrDefault<Record<string, string>>(
      t.dataset.classOverrides,
      {},
    ),
    html: body ? body.innerHTML : t.innerHTML,
  };
}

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

function readTomSelectValues(ts: TomSelectInstance): string[] {
  const raw = ts.getValue();
  if (Array.isArray(raw)) return raw.filter(Boolean);
  return raw ? [raw] : [];
}

function readTomSelectOption(
  ts: TomSelectInstance,
  value: string,
): TomSelectOptionData | undefined {
  if (!Object.hasOwn(ts.options, value)) {
    return undefined;
  }
  return ts.options[value] as TomSelectOptionData;
}

function updateTomSelectDisabled(
  ts: TomSelectInstance,
  optValue: string,
  opt: TomSelectOptionData,
  disabled: boolean,
): void {
  if (opt.disabled === disabled) return;
  opt.disabled = disabled;
  // TomSelect leaves detached cached `$div` elements stale when a search
  // query filtered them out of `dropdown_content`.
  if (opt.$div && !ts.dropdown_content?.contains(opt.$div)) {
    opt.$div.remove();
    delete opt.$div;
  }
  const wasActive = ts.activeOption?.dataset?.value === optValue;
  ts.updateOption(optValue, opt);
  // Keep keyboard navigation from getting stranded on a disabled activeOption.
  if (disabled && wasActive) {
    const first = ts.selectable?.()[0];
    if (first instanceof HTMLElement) {
      ts.setActiveOption(first);
    } else {
      ts.clearActiveOption();
    }
  }
}

function createTomSelectAdapter(ts: TomSelectInstance): SwapperSelectAdapter {
  return {
    getSelected: () => readTomSelectValues(ts),
    setSelected: (ids) => {
      ts.setValue([...ids], true);
    },
    hasOption: (id) => Object.hasOwn(ts.options, id),
    syncVisibility(allOptions, visibleIds, hiddenByPrefsIds) {
      const currentSelected = readTomSelectValues(ts);
      const keptSelected = currentSelected.filter((id) => visibleIds.has(id));
      const removedSelected = currentSelected.filter(
        (id) => !visibleIds.has(id),
      );
      const selectionChanged = removedSelected.length > 0;
      const reexposedIds: string[] = [];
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
            if (hiddenByPrefsIds.has(opt.value)) {
              reexposedIds.push(opt.value);
            }
          }
        } else if (present) {
          opt.optionEl.selected = false;
          ts.removeOption(opt.value, true);
          optionsChanged = true;
        }
      }

      if (optionsChanged) ts.refreshOptions(false);
      return {
        optionsChanged,
        selectionChanged,
        keptSelected,
        removedSelected,
        reexposedIds,
      };
    },
    syncCompatibility(currentSelected, features, baseNames) {
      const selectedSet = new Set(currentSelected);
      for (const optValue of Object.keys(ts.options)) {
        const opt = readTomSelectOption(ts, optValue);
        if (!opt) continue;
        if (!selectedSet.has(optValue)) {
          const compatible = isArchetypeCompatible(
            optValue,
            currentSelected,
            features,
            baseNames,
          );
          updateTomSelectDisabled(ts, optValue, opt, !compatible);
        } else if (opt.disabled) {
          updateTomSelectDisabled(ts, optValue, opt, false);
        }
      }
    },
    focus: () => {
      ts.focus();
    },
    open: () => {
      ts.open();
    },
    destroy: () => {
      ts.destroy();
    },
  };
}

function createNativeSelectAdapter(
  selectEl: HTMLSelectElement,
  signal: AbortSignal,
  onChange: (values: string[]) => void,
): SwapperSelectAdapter {
  const getSelected = () =>
    Array.from(selectEl.selectedOptions)
      .filter((opt) => !opt.hidden)
      .map((opt) => opt.value)
      .filter(Boolean);

  const handleChange = () => {
    if (signal.aborted) return;
    onChange(getSelected());
  };
  selectEl.addEventListener("change", handleChange, { signal });

  const findOption = (id: string) =>
    Array.from(selectEl.options).find((opt) => opt.value === id);

  return {
    getSelected,
    setSelected(ids) {
      const wanted = new Set(ids);
      for (const opt of Array.from(selectEl.options)) {
        opt.selected = !opt.hidden && wanted.has(opt.value);
      }
    },
    hasOption(id) {
      const opt = findOption(id);
      return Boolean(opt && !opt.hidden);
    },
    syncVisibility(allOptions, visibleIds, hiddenByPrefsIds) {
      const currentSelected = getSelected();
      const keptSelected = currentSelected.filter((id) => visibleIds.has(id));
      const removedSelected = currentSelected.filter(
        (id) => !visibleIds.has(id),
      );
      const reexposedIds: string[] = [];
      let optionsChanged = false;

      for (const opt of allOptions) {
        const shouldHide = !visibleIds.has(opt.value);
        if (opt.optionEl.hidden !== shouldHide) {
          const wasHidden = opt.optionEl.hidden;
          opt.optionEl.hidden = shouldHide;
          if (shouldHide) opt.optionEl.selected = false;
          optionsChanged = true;
          if (wasHidden && !shouldHide && hiddenByPrefsIds.has(opt.value)) {
            reexposedIds.push(opt.value);
          }
        }
      }

      return {
        optionsChanged,
        selectionChanged: removedSelected.length > 0,
        keptSelected,
        removedSelected,
        reexposedIds,
      };
    },
    syncCompatibility(currentSelected, features, baseNames) {
      const selectedSet = new Set(currentSelected);
      for (const opt of Array.from(selectEl.options)) {
        if (opt.hidden) {
          opt.disabled = true;
          continue;
        }
        if (selectedSet.has(opt.value)) {
          opt.disabled = false;
        } else {
          opt.disabled = !isArchetypeCompatible(
            opt.value,
            currentSelected,
            features,
            baseNames,
          );
        }
      }
    },
    focus: () => {
      selectEl.focus();
    },
    destroy() {
      selectEl.removeEventListener("change", handleChange);
    },
  };
}

function defaultCreateAdapter(
  selectEl: HTMLSelectElement,
  signal: AbortSignal,
  onChange: (values: string[]) => void,
): SwapperSelectAdapter {
  selectEl.classList.remove("ts-hidden-select");
  const ts = createTomSelect(selectEl, {
    placeholder: "Select Archetypes...",
    plugins: ["remove_button"],
    closeAfterSelect: true,
    maxOptions: null,
    render: {
      option(
        data: Record<string, unknown>,
        escapeText: (value: string) => string,
      ) {
        const text = typeof data.text === "string" ? data.text : "";
        const desc = typeof data.desc === "string" ? data.desc : "";
        return (
          `<div class="ts-custom-option">` +
          `<span class="title">${escapeText(text)}</span>` +
          `<div class="description">${escapeText(desc)}</div>` +
          `</div>`
        );
      },
    },
    onChange(values: string | string[]) {
      if (signal.aborted) return;
      const list = Array.isArray(values) ? values : values ? [values] : [];
      onChange(list.filter(Boolean));
    },
  });
  if (ts) return createTomSelectAdapter(ts);
  return createNativeSelectAdapter(selectEl, signal, onChange);
}

function showWarning(
  doc: Document,
  banner: HTMLElement | null,
  message: string,
  label = "Archetype conflict",
): void {
  if (!banner) return;
  banner.hidden = !message;
  banner.innerHTML = "";
  if (!message) return;
  const strong = doc.createElement("strong");
  strong.className = "warning-label";
  strong.textContent = label;
  const text = doc.createElement("span");
  text.className = "warning-text";
  text.textContent = message;
  banner.append(strong, text);
}

function syncArchetypeUrlParam(win: Window, values: readonly string[]): void {
  const urlParams = new URLSearchParams(win.location.search);
  if (values.length > 0) {
    urlParams.set("archetypes", values.join(","));
  } else {
    urlParams.delete("archetypes");
  }
  const query = urlParams.toString();
  const newUrl =
    win.location.pathname + (query ? `?${query}` : "") + win.location.hash;
  win.history.replaceState(win.history.state, "", newUrl);
}

function mergeOrderedUrlIds(
  urlOrder: readonly string[],
  activeIds: readonly string[],
  hiddenByPrefsIds: ReadonlySet<string>,
): string[] {
  const keepSet = new Set([...activeIds, ...hiddenByPrefsIds]);
  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const id of urlOrder) {
    if (keepSet.has(id) && !seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  for (const id of activeIds) {
    if (!seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  for (const id of hiddenByPrefsIds) {
    if (!seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  return ordered;
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function updateHiddenBanner(
  ctx: HydratedSwapperContext,
  hasConflict: boolean,
): void {
  if (hasConflict) return;
  if (ctx.hiddenByPrefsIds.size === 0) {
    showWarning(ctx.doc, ctx.banner, "");
    return;
  }
  const names = Array.from(
    ctx.hiddenByPrefsIds,
    (id) => ctx.optionNameById.get(id) ?? id,
  );
  showWarning(
    ctx.doc,
    ctx.banner,
    `Hidden by active content preferences: ${names.join(", ")}.`,
    "Archetype hidden",
  );
}

function renderSelection(
  ctx: HydratedSwapperContext,
  selectedIds: readonly string[],
): boolean {
  ctx.restore();
  ctx.doc.dispatchEvent(new CustomEvent(CLASS_FEATURES_RESET_EVENT));
  const selectedSet = new Set(selectedIds);
  const active = ctx.features.filter((f) => selectedSet.has(f.archetypeId));
  const optionName = (id: string) => ctx.optionNameById.get(id) ?? id;
  const conflict = findArchetypeConflict(active, ctx.baseNames);
  if (conflict) {
    showWarning(
      ctx.doc,
      ctx.banner,
      describeConflict(
        conflict,
        optionName,
        (id) => ctx.baseNames.get(id) ?? id,
      ),
    );
  } else {
    updateHiddenBanner(ctx, false);
    if (active.length > 0) {
      applyArchetypeSwap(ctx.doc, active, optionName);
    }
  }
  ctx.doc.dispatchEvent(new CustomEvent(TOC_REFRESH_EVENT));
  return conflict !== null;
}

function applySelection(
  ctx: ActiveSwapperContext,
  selectedIds: readonly string[],
): void {
  if (!ctx.featuresReady) {
    ctx.pendingSelectedIds = [...selectedIds];
    return;
  }
  const hasConflict = renderSelection(ctx, selectedIds);
  ctx.adapter.syncCompatibility(selectedIds, ctx.features, ctx.baseNames);
  if (!hasConflict) updateHiddenBanner(ctx, false);
}

function syncUrlWithHidden(
  ctx: HydratedSwapperContext,
  activeIds: readonly string[],
): void {
  const merged = mergeOrderedUrlIds(
    ctx.urlOrder,
    activeIds,
    ctx.hiddenByPrefsIds,
  );
  ctx.urlOrder.length = 0;
  ctx.urlOrder.push(...merged);
  syncArchetypeUrlParam(ctx.win, merged);
}

function hydrateFromUrl(ctx: ActiveSwapperContext): void {
  const urlParams = new URLSearchParams(ctx.win.location.search);
  if (!urlParams.has("archetypes")) return;
  const rawIds = (urlParams.get("archetypes") ?? "").split(",").filter(Boolean);
  const requestedIds = Array.from(new Set(rawIds));

  const activeIds: string[] = [];
  const preservedIds: string[] = [];
  ctx.hiddenByPrefsIds.clear();

  for (const id of requestedIds) {
    if (ctx.adapter.hasOption(id)) {
      activeIds.push(id);
      preservedIds.push(id);
    } else if (ctx.optionNameById.has(id)) {
      ctx.hiddenByPrefsIds.add(id);
      preservedIds.push(id);
    }
  }

  ctx.urlOrder.length = 0;
  ctx.urlOrder.push(...preservedIds);

  if (!arraysEqual(rawIds, preservedIds)) {
    syncArchetypeUrlParam(ctx.win, preservedIds);
  }

  if (activeIds.length > 0) {
    ctx.adapter.setSelected(activeIds);
    applySelection(ctx, activeIds);
  } else {
    updateHiddenBanner(ctx, false);
  }
}

function syncVisibleOptions(ctx: ActiveSwapperContext): void {
  if (ctx.controller.signal.aborted) return;
  const policy = getClientEntryPolicy();
  const visibleIds = new Set(
    ctx.allOptions
      .filter((opt) =>
        policy.isEntryVisible(opt.prefSystem, opt.prefProvenance),
      )
      .map((opt) => opt.value),
  );
  const {
    optionsChanged,
    selectionChanged,
    keptSelected,
    removedSelected,
    reexposedIds,
  } = ctx.adapter.syncVisibility(
    ctx.allOptions,
    visibleIds,
    ctx.hiddenByPrefsIds,
  );

  for (const id of removedSelected) {
    ctx.hiddenByPrefsIds.add(id);
  }
  const restoredSelected = [...keptSelected];
  for (const id of reexposedIds) {
    ctx.hiddenByPrefsIds.delete(id);
    if (!restoredSelected.includes(id)) restoredSelected.push(id);
  }

  const orderedSelected = mergeOrderedUrlIds(
    ctx.urlOrder,
    restoredSelected,
    new Set(),
  );

  if (reexposedIds.length > 0) {
    ctx.adapter.setSelected(orderedSelected);
    syncUrlWithHidden(ctx, orderedSelected);
    applySelection(ctx, orderedSelected);
  } else if (selectionChanged) {
    syncUrlWithHidden(ctx, keptSelected);
    applySelection(ctx, keptSelected);
  } else if (optionsChanged && keptSelected.length > 0 && ctx.featuresReady) {
    ctx.adapter.syncCompatibility(keptSelected, ctx.features, ctx.baseNames);
  }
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

export function getSwapperLifecycleState(): SwapperLifecycleState {
  return state;
}

export function disposeArchetypeSwapper(): void {
  if (state.phase === "active") {
    state.ctx.controller.abort();
    state.ctx.adapter.destroy();
  } else if (state.phase === "hydrated") {
    state.ctx.controller.abort();
  }
  state = { phase: "disposed" };
}

export function cleanupArchetypeSwapper(): void {
  disposeArchetypeSwapper();
}

function activateSwapper(
  selectEl: HTMLSelectElement,
  doc: Document,
  win: Window,
  featuresReady: boolean,
  createAdapter?: SwapperInitOptions["createAdapter"],
): ActiveSwapperContext {
  if (state.phase === "hydrated" || state.phase === "active") {
    disposeArchetypeSwapper();
  }
  doc.getElementById("archetype-select-placeholder")?.remove();

  const controller = new AbortController();
  const { signal } = controller;
  const allOptions = snapshotSelectOptions(selectEl);
  const optionNameById = new Map(
    allOptions.map((opt) => [opt.value, opt.name]),
  );
  const features = featuresReady
    ? Array.from(
        doc.querySelectorAll<HTMLTemplateElement>(
          ".archetype-feature-template",
        ),
        readTemplateFeature,
      )
    : [];
  const baseNames = new Map(
    Array.from(doc.querySelectorAll<HTMLElement>(".class-feature"), (card) => [
      card.id,
      card.dataset.name ?? card.id,
    ]),
  );

  const hydratedCtx: HydratedSwapperContext = {
    doc,
    win,
    selectEl,
    banner: doc.querySelector<HTMLElement>(".archetype-warning-banner"),
    allOptions,
    optionNameById,
    features,
    featuresReady,
    pendingSelectedIds: null,
    baseNames,
    restore: snapshotClassPage(doc),
    controller,
    hiddenByPrefsIds: new Set(),
    urlOrder: [],
  };
  state = { phase: "hydrated", ctx: hydratedCtx };

  const handleChange = (values: string[]) => {
    if (state.phase !== "active" || state.ctx.controller.signal.aborted) return;
    syncUrlWithHidden(state.ctx, values);
    applySelection(state.ctx, values);
  };

  const factory = createAdapter ?? defaultCreateAdapter;
  const adapter = factory(selectEl, signal, handleChange);
  const activeCtx: ActiveSwapperContext = { ...hydratedCtx, adapter };
  state = { phase: "active", ctx: activeCtx };

  syncVisibleOptions(activeCtx);
  const unsubscribePrefs = getClientEntryPolicy().onPreferencesApplied(() => {
    if (state.phase !== "active" || state.ctx.controller.signal.aborted) return;
    syncVisibleOptions(state.ctx);
  });
  signal.addEventListener("abort", unsubscribePrefs, { once: true });

  hydrateFromUrl(activeCtx);
  return activeCtx;
}

export function initializeArchetypeSwapper(
  options: SwapperInitOptions = {},
): SwapperLifecycleState {
  const doc = options.doc ?? document;
  const win = options.win ?? window;
  const selectEl = doc.getElementById("archetype-select");
  if (!(selectEl instanceof HTMLSelectElement)) {
    if (state.phase === "hydrated" || state.phase === "active") {
      disposeArchetypeSwapper();
    }
    state = { phase: "unmounted" };
    return state;
  }

  activateSwapper(selectEl, doc, win, true, options.createAdapter);
  return state;
}

function applyMountFocus(
  adapter: SwapperSelectAdapter,
  mountOpts: MountArchetypeSwapperOptions,
): void {
  if (mountOpts.focus) adapter.focus?.();
  if (mountOpts.open) adapter.open?.();
}

async function hydrateLazyFeatures(
  activeCtx: ActiveSwapperContext,
  featuresPromise: Promise<RenderedSwapFeature[]>,
): Promise<void> {
  try {
    const loaded = await featuresPromise;
    if (activeCtx.controller.signal.aborted) return;
    activeCtx.features = loaded;
    activeCtx.featuresReady = true;
    const activeIds =
      activeCtx.pendingSelectedIds ?? activeCtx.adapter.getSelected();
    activeCtx.pendingSelectedIds = null;
    if (activeIds.length > 0) {
      applySelection(activeCtx, activeIds);
    } else {
      activeCtx.adapter.syncCompatibility(
        [],
        activeCtx.features,
        activeCtx.baseNames,
      );
    }
  } catch {
    if (activeCtx.controller.signal.aborted) return;
    showWarning(
      activeCtx.doc,
      activeCtx.banner,
      "Unable to load archetype feature data. Reload the page to retry.",
      "Archetype load failed",
    );
  }
}

export async function mountArchetypeSwapper(
  selectEl: HTMLSelectElement,
  mountOpts: MountArchetypeSwapperOptions = {},
): Promise<SwapperLifecycleState> {
  if (state.phase === "active" && state.ctx.selectEl === selectEl) {
    applyMountFocus(state.ctx.adapter, mountOpts);
    return state;
  }

  const doc = mountOpts.doc ?? selectEl.ownerDocument ?? document;
  const win = mountOpts.win ?? doc.defaultView ?? window;
  const group = selectEl.closest<HTMLElement>(".archetypes-selector-group");
  const featuresSrc = group?.dataset.archetypeFeaturesSrc;
  const featuresPromise = featuresSrc
    ? fetchArchetypeSwapFeatures(featuresSrc)
    : null;

  const activeCtx = activateSwapper(
    selectEl,
    doc,
    win,
    !featuresSrc,
    mountOpts.createAdapter,
  );
  applyMountFocus(activeCtx.adapter, mountOpts);

  if (featuresPromise) {
    await hydrateLazyFeatures(activeCtx, featuresPromise);
  }

  return state;
}
