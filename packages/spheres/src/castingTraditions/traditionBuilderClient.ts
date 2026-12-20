// Ruleset-agnostic client controller for `TraditionBuilder.astro`.
// Zero dependencies on `@/pf1e/`, `@/config/`, or site-specific preference stores.

import { getClientEntryPolicy } from "@spheres-wiki/core/contracts/entryPolicy";
import { escapeHtml } from "@spheres-wiki/core/lib/html";
import {
  addDrawbackIdToSelection,
  type BuilderBodiesPayload,
  type BuilderStore,
  type ClientDrawback,
  collectRequiredIds,
  filterByText,
  formatIncompatibleName,
  groupBySphere,
  hydrateBuilderStoreBodies,
  isSafeFix,
  loadSavedTraditionsFromStorage,
  parseValidCam,
  prerequisiteExcerpt,
  pruneSelectionForStore,
  resolveEntrySnippet,
  SAVED_TRADITIONS_SCHEMA_VERSION,
  type SavedTraditionRecord,
  type SelectedIds,
  sanitizeSavedTraditionRecord,
  sanitizeTraditionNotes,
  saveSavedTraditionsToStorage,
} from "./builderCoreHelpers";
import {
  bonusSpellPointFormula,
  buildTraditionState,
  calculateAvailableBoonSlots,
  calculateGeneralDrawbackValue,
  calculateUnspentDrawbackValue,
  getAllowedCastingAbilities,
  selectionFromTradition,
  type TraditionRulesConfig,
  validateTradition,
} from "./rules";
import type { SharedTraditionPayload } from "./shareLink";
import type {
  AbilityScore,
  TraditionPredicate,
  TraditionSelection,
} from "./types";

type ExportModule = typeof import("./export");
type ShareLinkModule = typeof import("./shareLink");

let exportModulePromise: Promise<ExportModule> | null = null;
let shareLinkModulePromise: Promise<ShareLinkModule> | null = null;

function loadExportModule(): Promise<ExportModule> {
  if (!exportModulePromise) {
    exportModulePromise = import("./export").catch((err) => {
      exportModulePromise = null;
      throw err;
    });
  }
  return exportModulePromise;
}

function loadShareLinkModule(): Promise<ShareLinkModule> {
  if (!shareLinkModulePromise) {
    shareLinkModulePromise = import("./shareLink").catch((err) => {
      shareLinkModulePromise = null;
      throw err;
    });
  }
  return shareLinkModulePromise;
}

interface TraditionBuilderApi {
  toggleEntry: (id: string, kind: string) => void;
  syncActionButtons: () => void;
}

export interface BuilderStoreFilter {
  getSignature(): string;
  filterStore(rawStore: BuilderStore): BuilderStore;
  subscribe(onChange: () => void, signal: AbortSignal): void;
}

interface TraditionBuilderOptions {
  rulesConfig?: TraditionRulesConfig;
  storeFilter?: BuilderStoreFilter;
}

interface BuilderState {
  traditionId?: string;
  choices?: Record<string, string[]>;
  drawbacks: string[];
  sphereDrawbacks: string[];
  boons: string[];
  cam?: string;
  camOverride: boolean;
  manualGDV: number;
  manualBoonSlots: number;
  exportMode: "md" | "json";
  detailedExport: boolean;
  saveStatus: string;
}

interface BuilderCtx {
  root: HTMLElement;
  signal: AbortSignal;
  rulesConfig?: TraditionRulesConfig;
  storeFilter: BuilderStoreFilter;
  sharePath: string;
  bodiesUrl: string | undefined;
  bodiesLoaded: boolean;
  bodiesRequest: Promise<void> | null;
  exportMod: ExportModule;
  rawStore: BuilderStore;
  store: BuilderStore;
  prefsSig: string;
  state: BuilderState;
  schedule: (cb: () => void, ms: number) => void;
  onUpdate: (fullRender?: boolean, syncUrl?: boolean) => void;
}

const ABILITY_NAMES: Readonly<Record<AbilityScore, string>> = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma",
};

const DEFAULT_PF1E_CAM_TOOLTIP =
  "Unless a particular boon or magic trait is being used, this choice must be made from Intelligence, Wisdom, or Charisma. With GM permission, this can be overwritten by clicking the lock icon.";

const DEFAULT_SHARE_PATH = "power/casting-traditions/share/";

const ANCHOR_ICON_SVG =
  '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6"/><path d="m21 3-9 9"/><path d="M15 3h6v6"/></svg>';

function joinAbilityList(abilities: readonly AbilityScore[]): string {
  const labels = abilities.map((a) => ABILITY_NAMES[a] ?? a.toUpperCase());
  if (labels.length === 0) return "";
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} or ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, or ${labels[labels.length - 1]}`;
}

function parseBonusFormulaMap(
  raw: unknown,
): Readonly<Record<number, string>> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<number, string> = {};
  let hasEntry = false;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const num = Number(k);
    if (Number.isFinite(num) && typeof v === "string") {
      out[num] = v;
      hasEntry = true;
    }
  }
  return hasEntry ? out : undefined;
}

/**
 * Parse a JSON-serialized `TraditionRulesConfig` from `data-rules-config`,
 * ignoring invalid or malformed values cleanly.
 */
export function parseTraditionRulesConfig(
  raw: string | undefined,
): TraditionRulesConfig | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return undefined;
    }
    const rec = parsed as Record<string, unknown>;
    const defaultCamOptions = Array.isArray(rec.defaultCamOptions)
      ? rec.defaultCamOptions
          .map((a) => parseValidCam(a))
          .filter((a): a is AbilityScore => a !== undefined)
      : undefined;
    const bonusSpellPointFormulas = parseBonusFormulaMap(
      rec.bonusSpellPointFormulas,
    );
    const maxBonusSpellPointTier =
      typeof rec.maxBonusSpellPointTier === "number" &&
      Number.isFinite(rec.maxBonusSpellPointTier)
        ? Math.max(0, Math.trunc(rec.maxBonusSpellPointTier))
        : undefined;
    if (
      !defaultCamOptions?.length &&
      !bonusSpellPointFormulas &&
      maxBonusSpellPointTier === undefined
    ) {
      return undefined;
    }
    return {
      ...(defaultCamOptions?.length ? { defaultCamOptions } : {}),
      ...(bonusSpellPointFormulas ? { bonusSpellPointFormulas } : {}),
      ...(maxBonusSpellPointTier !== undefined
        ? { maxBonusSpellPointTier }
        : {}),
    };
  } catch {
    return undefined;
  }
}

/** Build the tooltip shown on disabled CAM radio options. */
export function buildCamDisabledTooltip(
  rulesConfig?: TraditionRulesConfig,
): string {
  const cams = rulesConfig?.defaultCamOptions;
  if (
    !cams ||
    cams.length === 0 ||
    (cams.length === 3 &&
      cams[0] === "int" &&
      cams[1] === "wis" &&
      cams[2] === "cha")
  ) {
    return DEFAULT_PF1E_CAM_TOOLTIP;
  }
  return `Unless a particular boon or magic trait is being used, this choice must be made from ${joinAbilityList(cams)}. With GM permission, this can be overwritten by clicking the lock icon.`;
}

/** Build the formatted summary rows for the builder summary card. */
export function buildTraditionSummaryRows(input: {
  gdv: number;
  rawGdv: number;
  manualGDV: number;
  slots: number;
  rawSlots: number;
  manualBoonSlots: number;
  unspent: number;
  spBonus: string | null;
  selCam?: string;
  camOverride: boolean;
}): string[] {
  const safeCamDisplay = input.selCam
    ? escapeHtml(input.selCam.toUpperCase())
    : "—";
  return [
    `<strong>General Drawback Value:</strong> ${input.gdv}${input.manualGDV ? ` (base: ${input.rawGdv} + GM: ${input.manualGDV})` : ""}`,
    `<strong>Available Boon Slots:</strong> ${input.slots}${input.manualBoonSlots ? ` (base: ${input.rawSlots} + GM: ${input.manualBoonSlots})` : ""}`,
    ...(input.unspent > 0 && input.spBonus
      ? [`<strong>Bonus Spell Points:</strong> ${escapeHtml(input.spBonus)}`]
      : []),
    `<strong>Casting Ability Modifier:</strong> ${safeCamDisplay}${input.camOverride ? " (GM Override)" : ""}`,
  ];
}

function createDefaultStoreFilter(): BuilderStoreFilter {
  const policy = getClientEntryPolicy();
  const isAllowed = (id: string, raw: Set<string>, vis: Set<string>) =>
    !raw.has(id) || vis.has(id);
  return {
    getSignature: () => "",
    filterStore(rawStore: BuilderStore): BuilderStore {
      const visible = (entry: { provenance?: string }) =>
        policy.isEntryVisible("power", entry.provenance);
      const drawbacks = rawStore.drawbacks.filter(visible);
      const boons = rawStore.boons.filter(visible);
      const rawD = new Set(rawStore.drawbacks.map((d) => d.id));
      const rawB = new Set(rawStore.boons.map((b) => b.id));
      const visD = new Set(drawbacks.map((d) => d.id));
      const visB = new Set(boons.map((b) => b.id));
      const traditions = rawStore.traditions.filter(
        (t) =>
          visible(t) &&
          t.drawbacks.every((r) => isAllowed(r.id, rawD, visD)) &&
          t.sphereDrawbacks.every((r) => isAllowed(r.id, rawD, visD)) &&
          t.boons.every((r) => isAllowed(r.id, rawB, visB)),
      );
      return { drawbacks, boons, traditions };
    },
    subscribe(onChange: () => void, signal: AbortSignal) {
      const unsub = policy.onPreferencesApplied(onChange);
      signal.addEventListener("abort", unsub, { once: true });
    },
  };
}

function getInputValue(id: string): string {
  return (document.getElementById(id) as HTMLInputElement | null)?.value ?? "";
}

function setInputValue(id: string, value: string): void {
  const el = document.getElementById(id) as
    | HTMLInputElement
    | HTMLTextAreaElement
    | HTMLSelectElement
    | null;
  if (el) el.value = value;
}

function setElementText(id: string, text: string): void {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function showShareStatus(message: string): void {
  const el = document.getElementById("tb-share-status");
  if (!el) return;
  el.textContent = message;
  el.hidden = !message;
}

function getSelectedIds(state: BuilderState): SelectedIds {
  return {
    drawbacks: state.drawbacks,
    sphereDrawbacks: state.sphereDrawbacks,
    boons: state.boons,
  };
}

function toTraditionData(store: BuilderStore) {
  return {
    drawbacks: store.drawbacks as any[],
    boons: store.boons as any[],
    traditions: store.traditions as any[],
  };
}

function getSelection(state: BuilderState): TraditionSelection {
  return {
    traditionId: state.traditionId,
    name: getInputValue("tb-name") || undefined,
    notes: sanitizeTraditionNotes(getInputValue("tb-notes")),
    cam: state.cam as AbilityScore | undefined,
    camOverride: state.camOverride || undefined,
    manualGeneralDrawbackValue: state.manualGDV || undefined,
    manualBoonSlots: state.manualBoonSlots || undefined,
    drawbacks: state.drawbacks.map((id) => ({ id })),
    sphereDrawbacks: state.sphereDrawbacks.map((id) => ({ id })),
    boons: state.boons.map((id) => ({ id })),
    choices: state.choices,
  };
}

function getSharePayload(state: BuilderState): SharedTraditionPayload {
  const name = getInputValue("tb-name").trim() || undefined;
  const notes = sanitizeTraditionNotes(getInputValue("tb-notes"));
  return {
    ...(name ? { name } : {}),
    ...(notes ? { notes } : {}),
    ...(state.cam ? { cam: parseValidCam(state.cam) } : {}),
    camOverride: state.camOverride,
    manualGDV: state.manualGDV,
    manualBoonSlots: state.manualBoonSlots,
    ...(state.traditionId ? { traditionId: state.traditionId } : {}),
    ...(state.choices ? { choices: state.choices } : {}),
    drawbacks: [...state.drawbacks],
    sphereDrawbacks: [...state.sphereDrawbacks],
    boons: [...state.boons],
  };
}

function cssEscapeSelectorValue(value: string): string {
  return typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? CSS.escape(value)
    : value.replace(/["\\]/g, "\\$&");
}

function findFocusSelector(container: HTMLElement): string | null {
  const active = document.activeElement as HTMLElement | null;
  if (!active || !container.contains(active)) return null;
  const checkbox = active.closest<HTMLInputElement>(
    "input[data-drawback], input[data-sphere-drawback], input[data-boon]",
  );
  if (checkbox?.dataset.drawback) {
    return `input[data-drawback="${cssEscapeSelectorValue(checkbox.dataset.drawback)}"]`;
  }
  if (checkbox?.dataset.sphereDrawback) {
    return `input[data-sphere-drawback="${cssEscapeSelectorValue(checkbox.dataset.sphereDrawback)}"]`;
  }
  if (checkbox?.dataset.boon) {
    return `input[data-boon="${cssEscapeSelectorValue(checkbox.dataset.boon)}"]`;
  }
  if (active instanceof HTMLAnchorElement && active.dataset.anchorId) {
    return `a[data-anchor-id="${cssEscapeSelectorValue(active.dataset.anchorId)}"]`;
  }
  return null;
}

function withPreservedFocusAndScroll(
  container: HTMLElement,
  renderFn: () => void,
): void {
  const scrollTop = container.scrollTop;
  const focusSelector = findFocusSelector(container);
  renderFn();
  container.scrollTop = scrollTop;
  if (focusSelector) {
    container
      .querySelector<HTMLElement>(focusSelector)
      ?.focus({ preventScroll: true });
  }
}

function setSelectOptions(
  sel: HTMLSelectElement | null,
  emptyLabel: string,
  options: Array<{ value: string; label: string }>,
): void {
  if (!sel) return;
  const nodes: HTMLOptionElement[] = [];
  const defaultOpt = document.createElement("option");
  defaultOpt.value = "";
  defaultOpt.textContent = emptyLabel;
  nodes.push(defaultOpt);
  for (const optData of options) {
    const opt = document.createElement("option");
    opt.value = optData.value;
    opt.textContent = optData.label;
    nodes.push(opt);
  }
  sel.replaceChildren(...nodes);
}

function renderChecklistAnchor(
  safeId: string,
  safeName: string,
  tab: string,
): string {
  return `<a href="#${safeId}" class="bcl-anchor" data-anchor-tab="${tab}" data-anchor-id="${safeId}" aria-label="View ${safeName} details" title="View entry details">${ANCHOR_ICON_SVG}</a>`;
}

function bindChecklistToggles(
  container: HTMLElement,
  selector: string,
  dataKey: "drawback" | "sphereDrawback" | "boon",
  onToggle: (id: string, checked: boolean) => void,
  signal: AbortSignal,
): void {
  container.querySelectorAll<HTMLInputElement>(selector).forEach((cb) => {
    cb.addEventListener(
      "change",
      () => {
        const id = cb.dataset[dataKey];
        if (id) onToggle(id, cb.checked);
      },
      { signal },
    );
  });
}

function toggleIdInList(
  list: string[],
  id: string,
  checked: boolean,
): string[] {
  if (checked) return list.includes(id) ? list : [...list, id];
  return list.filter((item) => item !== id);
}

function renderCamOptions(ctx: BuilderCtx): void {
  const lockBtn = document.getElementById("tb-cam-lock");
  if (lockBtn) {
    lockBtn.classList.toggle("is-unlocked", ctx.state.camOverride);
    lockBtn.title = ctx.state.camOverride
      ? "Unlocked (GM override): any ability score is selectable. Click to lock."
      : "Locked: only rules-allowed abilities are selectable. Click to unlock (GM override).";
  }

  const disabledTooltip = buildCamDisabledTooltip(ctx.rulesConfig);
  const allowedIds = ctx.state.camOverride
    ? null
    : new Set(
        getAllowedCastingAbilities(
          buildTraditionState(
            getSelection(ctx.state),
            toTraditionData(ctx.store),
          ),
          ctx.rulesConfig,
        ).map((a) => a.ability),
      );

  ctx.root
    .querySelectorAll<HTMLInputElement>('input[name="tb-cam"]')
    .forEach((radio) => {
      const label = radio.closest("label");
      if (!allowedIds) {
        radio.disabled = false;
        label?.classList.remove("cam-disabled");
        radio.title = "";
        return;
      }
      const isAllowed = allowedIds.has(radio.value as AbilityScore);
      radio.disabled = !isAllowed;
      if (label) {
        label.classList.toggle("cam-disabled", !isAllowed);
        label.title = isAllowed ? "" : disabledTooltip;
      }
      if (!isAllowed && radio.checked) {
        radio.checked = false;
        ctx.state.cam = undefined;
      }
    });
}

function formatDiagnosticMessage(
  d: { code: string; message: string; sourceIds: string[] },
  store: BuilderStore,
): string {
  if (d.code === "incompatible-selection" && d.sourceIds[1]) {
    const second = formatIncompatibleName(d.sourceIds[1], store);
    const first =
      store.drawbacks.find((dd) => dd.id === d.sourceIds[0])?.name ??
      store.boons.find((bb) => bb.id === d.sourceIds[0])?.name ??
      d.sourceIds[0];
    return `${first} is incompatible with ${second}.`;
  }
  if (d.code === "missing-prerequisite" && d.sourceIds[0]) {
    const entryId = d.sourceIds[0];
    const entry =
      store.drawbacks.find((dd) => dd.id === entryId) ??
      store.boons.find((bb) => bb.id === entryId);
    if (entry) {
      return `${entry.name} requires ${prerequisiteExcerpt(entry as { requires?: TraditionPredicate }, store)}.`;
    }
  }
  return d.message;
}

function applyDiagnosticFix(ctx: BuilderCtx, sourceIds: string[]): void {
  const entry =
    ctx.store.drawbacks.find((d) => d.id === sourceIds[0]) ??
    ctx.store.boons.find((b) => b.id === sourceIds[0]);
  if (!entry?.requires) return;
  const requiredIds = collectRequiredIds(entry.requires as TraditionPredicate);
  const nextIds = {
    drawbacks: [...ctx.state.drawbacks],
    sphereDrawbacks: [...ctx.state.sphereDrawbacks],
    boons: [...ctx.state.boons],
  };
  for (const id of requiredIds) {
    const drawback = ctx.store.drawbacks.find((d) => d.id === id);
    if (drawback) {
      addDrawbackIdToSelection(nextIds, drawback);
      continue;
    }
    if (
      ctx.store.boons.some((b) => b.id === id) &&
      !nextIds.boons.includes(id)
    ) {
      nextIds.boons.push(id);
    }
  }
  ctx.state.drawbacks = nextIds.drawbacks;
  ctx.state.sphereDrawbacks = nextIds.sphereDrawbacks;
  ctx.state.boons = nextIds.boons;
  ctx.onUpdate(true);
}

function renderDiagnosticsPanel(
  ctx: BuilderCtx,
  diags: Array<{
    severity: string;
    code: string;
    message: string;
    sourceIds: string[];
  }>,
): void {
  const diagEl = document.getElementById("tb-diagnostics");
  if (!diagEl) return;
  if (diags.length === 0) {
    diagEl.hidden = true;
    diagEl.innerHTML = "";
    return;
  }
  diagEl.hidden = false;
  const selectedIds = getSelectedIds(ctx.state);
  diagEl.innerHTML = diags
    .map((d) => {
      const message = formatDiagnosticMessage(d, ctx.store);
      const safeFix = isSafeFix(
        d as any,
        ctx.store,
        selectedIds,
        ctx.rulesConfig,
      );
      const fixBtn = safeFix
        ? `<button type="button" class="builder-diag-fix" data-diag-code="${escapeHtml(d.code)}" data-diag-source="${escapeHtml(d.sourceIds.join(","))}">Fix</button>`
        : "";
      return `<div class="builder-diag builder-diag--${escapeHtml(d.severity)}">${escapeHtml(message)} ${fixBtn}</div>`;
    })
    .join("");
  diagEl
    .querySelectorAll<HTMLButtonElement>(".builder-diag-fix")
    .forEach((btn) => {
      btn.addEventListener(
        "click",
        () => applyDiagnosticFix(ctx, btn.dataset.diagSource?.split(",") ?? []),
        { signal: ctx.signal },
      );
    });
}

function ensureBuilderBodies(ctx: BuilderCtx): Promise<void> {
  if (ctx.bodiesLoaded || !ctx.bodiesUrl) return Promise.resolve();
  if (ctx.bodiesRequest) return ctx.bodiesRequest;
  ctx.bodiesRequest = fetchBuilderBodies(ctx.bodiesUrl)
    .then((bodies) => {
      if (ctx.signal.aborted) return;
      hydrateBuilderStoreBodies(ctx.rawStore, bodies);
      hydrateBuilderStoreBodies(ctx.store, bodies);
      ctx.bodiesLoaded = true;
      updateExportOutput(ctx, getSelection(ctx.state));
    })
    .catch(() => {
      ctx.bodiesRequest = null;
    });
  return ctx.bodiesRequest;
}

function updateExportOutput(
  ctx: BuilderCtx,
  selection: TraditionSelection,
): void {
  const output = document.getElementById(
    "tb-export-output",
  ) as HTMLTextAreaElement | null;
  if (!output) return;
  const needsBodies =
    ctx.state.exportMode === "json" || ctx.state.detailedExport;
  if (needsBodies && !ctx.bodiesLoaded && ctx.bodiesUrl) {
    void ensureBuilderBodies(ctx);
  }
  const data = toTraditionData(ctx.store);
  output.value =
    ctx.state.exportMode === "md"
      ? ctx.exportMod.exportTraditionMarkdown(
          selection,
          data,
          ctx.state.detailedExport,
          ctx.rulesConfig,
        )
      : ctx.exportMod.exportTraditionJson(selection, data);
}

function renderSummary(ctx: BuilderCtx): void {
  const selection = getSelection(ctx.state);
  const data = toTraditionData(ctx.store);
  const built = buildTraditionState(selection, data);
  const rawGdv = calculateGeneralDrawbackValue(built);
  const gdv = rawGdv + ctx.state.manualGDV;
  const rawSlots = calculateAvailableBoonSlots(built);
  const slots = Math.max(0, rawSlots + ctx.state.manualBoonSlots);
  const boonCost = built.boons.reduce((sum, { ref }) => {
    const b = ctx.store.boons.find((bb) => bb.id === ref.id);
    return sum + (b?.boonCost ?? 0);
  }, 0);
  const unspent = calculateUnspentDrawbackValue(built);
  const spBonus = bonusSpellPointFormula(unspent, ctx.rulesConfig);

  setElementText("tb-gdv-display", `${gdv} Drawbacks`);
  setElementText("tb-boon-currency", `${boonCost} / ${slots} slots`);
  setElementText(
    "tb-summary-name",
    selection.name?.trim() || "Unnamed Tradition",
  );

  const body = document.getElementById("tb-summary-content");
  if (body) {
    const rows = buildTraditionSummaryRows({
      gdv,
      rawGdv,
      manualGDV: ctx.state.manualGDV,
      slots,
      rawSlots,
      manualBoonSlots: ctx.state.manualBoonSlots,
      unspent,
      spBonus,
      selCam: ctx.state.cam,
      camOverride: ctx.state.camOverride,
    });
    body.innerHTML = rows
      .map((r) => `<p class="builder-summary-row">${r}</p>`)
      .join("");
    setElementText("tb-manual-gdv", String(ctx.state.manualGDV));
    setElementText("tb-manual-bslots", String(ctx.state.manualBoonSlots));
  }

  renderDiagnosticsPanel(
    ctx,
    validateTradition(selection, data, ctx.rulesConfig),
  );
  updateExportOutput(ctx, selection);
}

function renderGeneralDrawbacks(ctx: BuilderCtx): void {
  const container = document.getElementById("tb-general-drawbacks");
  if (!container) return;
  withPreservedFocusAndScroll(container, () => {
    const search = getInputValue("tb-drawback-search").toLowerCase();
    const generals = ctx.store.drawbacks.filter(
      (d) => d.drawbackKind === "general",
    );
    const visible = filterByText(generals, search);
    container.innerHTML = visible
      .map((d) => {
        const checked = ctx.state.drawbacks.includes(d.id) ? "checked" : "";
        const safeId = escapeHtml(d.id);
        const safeName = escapeHtml(d.name);
        return `<div class="builder-check-item" title="${escapeHtml(resolveEntrySnippet(d))}">
            <label class="builder-check-label">
              <input type="checkbox" data-drawback="${safeId}" ${checked} />
              <span class="bcl-name">${safeName}</span>
            </label>
            ${renderChecklistAnchor(safeId, safeName, "general-drawbacks")}
            <span class="bcl-badge">${escapeHtml(d.drawbackValue)} Drawbacks</span>
          </div>`;
      })
      .join("");
    bindChecklistToggles(
      container,
      "input[type=checkbox][data-drawback]",
      "drawback",
      (id, checked) => {
        ctx.state.drawbacks = toggleIdInList(ctx.state.drawbacks, id, checked);
        ctx.onUpdate();
      },
      ctx.signal,
    );
  });
}

function renderSphereDrawbacks(ctx: BuilderCtx): void {
  const container = document.getElementById("tb-sphere-drawbacks");
  if (!container) return;
  withPreservedFocusAndScroll(container, () => {
    const sphereFilter = getInputValue("tb-sphere-filter");
    const search = getInputValue("tb-sphere-drawback-search").toLowerCase();
    const sphere = ctx.store.drawbacks.filter(
      (d) => d.drawbackKind === "sphere" || d.drawbackKind === "dual-sphere",
    );
    let filtered = filterByText(sphere, search);
    if (sphereFilter) {
      filtered = filtered.filter(
        (d) =>
          d.sphere === sphereFilter || (d.spheres ?? []).includes(sphereFilter),
      );
    }
    const grouped = groupBySphere(filtered as ClientDrawback[]);
    let html = "";
    for (const [sphereName, items] of grouped) {
      html += `<div class="bcl-group-header eyebrow">${escapeHtml(sphereName)}</div>`;
      for (const d of items) {
        const checked = ctx.state.sphereDrawbacks.includes(d.id)
          ? "checked"
          : "";
        const safeId = escapeHtml(d.id);
        const safeName = escapeHtml(d.name);
        html += `<div class="builder-check-item" title="${escapeHtml(resolveEntrySnippet(d))}">
            <label class="builder-check-label">
              <input type="checkbox" data-sphere-drawback="${safeId}" ${checked} />
              <span class="bcl-name">${safeName}</span>
            </label>
            ${renderChecklistAnchor(safeId, safeName, "sphere-drawbacks")}
          </div>`;
      }
    }
    container.innerHTML = html;
    bindChecklistToggles(
      container,
      "input[type=checkbox][data-sphere-drawback]",
      "sphereDrawback",
      (id, checked) => {
        ctx.state.sphereDrawbacks = toggleIdInList(
          ctx.state.sphereDrawbacks,
          id,
          checked,
        );
        ctx.onUpdate();
      },
      ctx.signal,
    );
  });
}

function renderBoons(ctx: BuilderCtx): void {
  const container = document.getElementById("tb-boons");
  if (!container) return;
  withPreservedFocusAndScroll(container, () => {
    const search = getInputValue("tb-boon-search").toLowerCase();
    const visible = filterByText(ctx.store.boons, search);
    container.innerHTML = visible
      .map((b) => {
        const checked = ctx.state.boons.includes(b.id) ? "checked" : "";
        const safeId = escapeHtml(b.id);
        const safeName = escapeHtml(b.name);
        const slotLabel = `${escapeHtml(b.boonCost)} slot${b.boonCost !== 1 ? "s" : ""}`;
        return `<div class="builder-check-item" title="${escapeHtml(resolveEntrySnippet(b))}">
            <label class="builder-check-label">
              <input type="checkbox" data-boon="${safeId}" ${checked} />
              <span class="bcl-name">${safeName}</span>
            </label>
            ${renderChecklistAnchor(safeId, safeName, "boons")}
            <span class="bcl-badge bcl-boon">${slotLabel}</span>
          </div>`;
      })
      .join("");
    bindChecklistToggles(
      container,
      "input[type=checkbox][data-boon]",
      "boon",
      (id, checked) => {
        ctx.state.boons = toggleIdInList(ctx.state.boons, id, checked);
        ctx.onUpdate();
      },
      ctx.signal,
    );
  });
}

function syncChecklistSelections(ctx: BuilderCtx): void {
  ctx.root
    .querySelectorAll<HTMLInputElement>("input[data-drawback]")
    .forEach((cb) => {
      cb.checked = ctx.state.drawbacks.includes(cb.dataset.drawback ?? "");
    });
  ctx.root
    .querySelectorAll<HTMLInputElement>("input[data-sphere-drawback]")
    .forEach((cb) => {
      cb.checked = ctx.state.sphereDrawbacks.includes(
        cb.dataset.sphereDrawback ?? "",
      );
    });
  ctx.root
    .querySelectorAll<HTMLInputElement>("input[data-boon]")
    .forEach((cb) => {
      cb.checked = ctx.state.boons.includes(cb.dataset.boon ?? "");
    });
}

function syncActionButtons(state: BuilderState): void {
  const selected = new Set([
    ...state.drawbacks,
    ...state.sphereDrawbacks,
    ...state.boons,
  ]);
  document.querySelectorAll("[data-action-add]").forEach((btn) => {
    const id = (btn as HTMLElement).dataset.actionAdd;
    if (!id) return;
    btn.classList.toggle("ec-action-added", selected.has(id));
    btn.textContent = selected.has(id) ? "Added" : "Add to Builder";
  });
}

function encodeUrlState(ctx: BuilderCtx): void {
  const params = new URLSearchParams();
  if (ctx.state.drawbacks.length)
    params.set("d", ctx.state.drawbacks.join(","));
  if (ctx.state.sphereDrawbacks.length) {
    params.set("sd", ctx.state.sphereDrawbacks.join(","));
  }
  if (ctx.state.boons.length) params.set("b", ctx.state.boons.join(","));
  if (ctx.state.cam) params.set("cam", ctx.state.cam);
  const nextUrl = new URL(window.location.href);
  for (const key of ["d", "sd", "b", "cam", "share", "t"]) {
    nextUrl.searchParams.delete(key);
  }
  for (const [k, v] of params) nextUrl.searchParams.set(k, v);
  const builderPanel = ctx.root.closest<HTMLElement>(".tab-panel");
  if (builderPanel && !builderPanel.hidden) nextUrl.hash = "builder";
  window.history.replaceState(window.history.state, "", nextUrl);
}

function populateSphereFilter(store: BuilderStore): void {
  const sel = document.getElementById(
    "tb-sphere-filter",
  ) as HTMLSelectElement | null;
  if (!sel) return;
  const previous = sel.value;
  const sphereNames = new Set(
    store.drawbacks
      .filter(
        (d) => d.drawbackKind === "sphere" || d.drawbackKind === "dual-sphere",
      )
      .flatMap((d) => (d.sphere ? [d.sphere] : (d.spheres ?? []))),
  );
  setSelectOptions(
    sel,
    "All Spheres",
    [...sphereNames].sort().map((s) => ({ value: s, label: s })),
  );
  sel.value = sphereNames.has(previous) ? previous : "";
}

function populateTraditionDropdown(
  store: BuilderStore,
  traditionId: string | undefined,
): void {
  const sel = document.getElementById(
    "tb-load-tradition",
  ) as HTMLSelectElement | null;
  if (!sel) return;
  const previous = traditionId ?? sel.value;
  setSelectOptions(
    sel,
    "None",
    store.traditions.map((t) => ({ value: t.id, label: t.name })),
  );
  sel.value = store.traditions.some((t) => t.id === previous) ? previous : "";
}

function populateSavedDropdown(selectId?: string): void {
  const sel = document.getElementById(
    "tb-saved-traditions",
  ) as HTMLSelectElement | null;
  if (!sel) return;
  const saved = loadSavedTraditionsFromStorage();
  setSelectOptions(
    sel,
    "— Load saved tradition —",
    saved.map((s) => ({
      value: s.id,
      label: `${s.name} (${new Date(s.ts).toLocaleDateString()})`,
    })),
  );
  if (selectId) sel.value = selectId;
}

function applySelectedTradition(ctx: BuilderCtx, tid: string): void {
  if (!tid) {
    ctx.state.traditionId = undefined;
    ctx.state.choices = undefined;
    ctx.onUpdate();
    return;
  }
  const t = ctx.store.traditions.find((item) => item.id === tid);
  if (!t) return;
  const synthEntry = {
    ...t,
    type: "tradition" as const,
    system: "",
    sourceBook: "",
    tags: [],
    traditionKind: t.traditionKind as any,
    cam: t.cam as any,
  };
  const loaded = selectionFromTradition(
    synthEntry as any,
    toTraditionData(ctx.store),
  );
  const pruned = pruneSelectionForStore(
    {
      drawbacks: loaded.drawbacks.map((r) => r.id),
      sphereDrawbacks: (loaded.sphereDrawbacks ?? []).map((r) => r.id),
      boons: loaded.boons.map((r) => r.id),
    },
    ctx.store,
  );
  ctx.state.traditionId = loaded.traditionId;
  ctx.state.choices = loaded.choices
    ? Object.fromEntries(
        Object.entries(loaded.choices).map(([k, v]) => [k, [...v]]),
      )
    : undefined;
  ctx.state.drawbacks = pruned.drawbacks;
  ctx.state.sphereDrawbacks = pruned.sphereDrawbacks;
  ctx.state.boons = pruned.boons;
  ctx.state.cam = loaded.cam;
  ctx.state.camOverride = false;
  ctx.state.manualGDV = 0;
  ctx.state.manualBoonSlots = 0;
  if (loaded.name) setInputValue("tb-name", loaded.name);
  ctx.onUpdate(true);
}

function applyPreferencesChange(ctx: BuilderCtx): void {
  const nextSig = ctx.storeFilter.getSignature();
  if (nextSig && nextSig === ctx.prefsSig) return;
  ctx.prefsSig = nextSig;
  ctx.store = ctx.storeFilter.filterStore(ctx.rawStore);
  if (
    ctx.state.traditionId &&
    !ctx.store.traditions.some((t) => t.id === ctx.state.traditionId)
  ) {
    ctx.state.traditionId = undefined;
  }
  const pruned = pruneSelectionForStore(getSelectedIds(ctx.state), ctx.store);
  ctx.state.drawbacks = pruned.drawbacks;
  ctx.state.sphereDrawbacks = pruned.sphereDrawbacks;
  ctx.state.boons = pruned.boons;
  populateTraditionDropdown(ctx.store, ctx.state.traditionId);
  populateSphereFilter(ctx.store);
  const isBuilderActive = !ctx.root.closest<HTMLElement>(".tab-panel")?.hidden;
  ctx.onUpdate(true, isBuilderActive);
}

function buildSavedTraditionRecord(
  state: BuilderState,
  id: string,
  name: string,
): SavedTraditionRecord {
  const notes = sanitizeTraditionNotes(getInputValue("tb-notes"));
  return {
    id,
    name,
    ...(notes ? { notes } : {}),
    v: SAVED_TRADITIONS_SCHEMA_VERSION,
    ts: Date.now(),
    ...(state.traditionId ? { traditionId: state.traditionId } : {}),
    ...(state.choices ? { choices: state.choices } : {}),
    drawbacks: state.drawbacks,
    sphereDrawbacks: state.sphereDrawbacks,
    boons: state.boons,
    cam: parseValidCam(state.cam),
    camOverride: state.camOverride,
    manualGDV: state.manualGDV,
    manualBoonSlots: state.manualBoonSlots,
  };
}

function manualSaveTradition(ctx: BuilderCtx): void {
  const name = getInputValue("tb-name").trim() || "Unnamed Tradition";
  const saved = loadSavedTraditionsFromStorage();
  const selectedId = getInputValue("tb-saved-traditions");
  let activeId: string;

  if (selectedId && saved.some((s) => s.id === selectedId)) {
    const update = confirm(
      `"${name}" is already selected.\n\nOK = Update existing\nCancel = Save as new`,
    );
    if (update) {
      const idx = saved.findIndex((s) => s.id === selectedId);
      if (idx !== -1) {
        saved[idx] = buildSavedTraditionRecord(ctx.state, saved[idx].id, name);
      }
      activeId = selectedId;
    } else {
      activeId = crypto.randomUUID();
      saved.push(buildSavedTraditionRecord(ctx.state, activeId, name));
    }
  } else {
    activeId = crypto.randomUUID();
    saved.push(buildSavedTraditionRecord(ctx.state, activeId, name));
  }

  ctx.state.saveStatus = saveSavedTraditionsToStorage(saved)
    ? "Saved"
    : "Save failed";
  setElementText("tb-save-status", ctx.state.saveStatus);
  populateSavedDropdown(activeId);
}

function loadSavedTradition(ctx: BuilderCtx, id: string): void {
  const record = loadSavedTraditionsFromStorage().find((s) => s.id === id);
  if (!record) return;
  const pruned = pruneSelectionForStore(
    {
      drawbacks: record.drawbacks,
      sphereDrawbacks: record.sphereDrawbacks,
      boons: record.boons,
    },
    ctx.store,
  );
  ctx.state.traditionId =
    record.traditionId &&
    ctx.store.traditions.some((t) => t.id === record.traditionId)
      ? record.traditionId
      : undefined;
  ctx.state.choices = record.choices
    ? Object.fromEntries(
        Object.entries(record.choices).map(([k, v]) => [k, [...v]]),
      )
    : undefined;
  ctx.state.drawbacks = pruned.drawbacks;
  ctx.state.sphereDrawbacks = pruned.sphereDrawbacks;
  ctx.state.boons = pruned.boons;
  ctx.state.cam = parseValidCam(record.cam);
  ctx.state.camOverride = record.camOverride;
  ctx.state.manualGDV = record.manualGDV;
  ctx.state.manualBoonSlots = record.manualBoonSlots;
  setInputValue("tb-load-tradition", ctx.state.traditionId ?? "");
  setInputValue("tb-name", record.name);
  setInputValue("tb-notes", record.notes ?? "");
  ctx.onUpdate(true);
}

function resetBuilderDefaults(ctx: BuilderCtx): void {
  const hasSelections =
    ctx.state.drawbacks.length > 0 ||
    ctx.state.sphereDrawbacks.length > 0 ||
    ctx.state.boons.length > 0;
  if (
    hasSelections &&
    !confirm(
      "Reset the builder to defaults? Your current selections will be lost. (Saved traditions are not affected.)",
    )
  ) {
    return;
  }
  ctx.state.traditionId = undefined;
  ctx.state.choices = undefined;
  ctx.state.drawbacks = [];
  ctx.state.sphereDrawbacks = [];
  ctx.state.boons = [];
  ctx.state.cam = undefined;
  ctx.state.camOverride = false;
  ctx.state.manualGDV = 0;
  ctx.state.manualBoonSlots = 0;
  ctx.state.detailedExport = false;
  setInputValue("tb-load-tradition", "");
  setInputValue("tb-name", "");
  setInputValue("tb-notes", "");
  const detCheck = document.getElementById(
    "tb-detailed-export",
  ) as HTMLInputElement | null;
  if (detCheck) detCheck.checked = false;
  setInputValue("tb-saved-traditions", "");
  showShareStatus("");
  ctx.onUpdate(true);
}

function buildRecordFromCatalogImport(
  rawTrad: unknown,
  store: BuilderStore,
  existing: SavedTraditionRecord[],
  existingIds: Set<string>,
): SavedTraditionRecord[] {
  const sanitized = sanitizeSavedTraditionRecord(rawTrad, store);
  if (!sanitized) return existing;
  if (existingIds.has(sanitized.id)) {
    if (
      !confirm(
        `Saved tradition "${sanitized.name}" already exists. Overwrite it?`,
      )
    ) {
      return existing;
    }
    const filtered = existing.filter((s) => s.id !== sanitized.id);
    filtered.push(sanitized);
    return filtered;
  }
  existingIds.add(sanitized.id);
  return [...existing, sanitized];
}

function importBackupCatalog(ctx: BuilderCtx, file: File): void {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result as string);
      if (!data.traditions || !Array.isArray(data.traditions)) {
        throw new Error("Invalid format");
      }
      const merge = confirm(
        "Merge imported traditions with existing saved traditions?\n\nOK = Merge\nCancel = Replace all",
      );
      let existing: SavedTraditionRecord[] = merge
        ? loadSavedTraditionsFromStorage()
        : [];
      const existingIds = new Set(existing.map((s) => s.id));
      for (const rawTrad of data.traditions) {
        existing = buildRecordFromCatalogImport(
          rawTrad,
          ctx.store,
          existing,
          existingIds,
        );
      }
      ctx.state.saveStatus = saveSavedTraditionsToStorage(existing)
        ? "Imported"
        : "Import failed";
      setElementText("tb-save-status", ctx.state.saveStatus);
      populateSavedDropdown();
    } catch {
      alert("Invalid catalog file.");
    }
  };
  reader.readAsText(file);
}

function exportBackupCatalog(): void {
  const saved = loadSavedTraditionsFromStorage();
  if (saved.length === 0) {
    alert("No saved traditions to export.");
    return;
  }
  const blob = new Blob(
    [
      JSON.stringify(
        {
          schemaVersion: SAVED_TRADITIONS_SCHEMA_VERSION,
          traditions: saved,
        },
        null,
        2,
      ),
    ],
    { type: "application/json" },
  );
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = `casting-traditions-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(blobUrl);
}

async function fetchBuilderBodies(
  bodiesUrl: string,
): Promise<BuilderBodiesPayload> {
  const response = await fetch(bodiesUrl);
  if (!response.ok) {
    throw new Error(`Builder bodies request failed: ${response.status}`);
  }
  return (await response.json()) as BuilderBodiesPayload;
}

async function fetchBuilderStore(
  dataUrl: string | undefined,
): Promise<BuilderStore> {
  if (!dataUrl) return { drawbacks: [], boons: [], traditions: [] };
  const response = await fetch(dataUrl);
  if (!response.ok) {
    throw new Error(`Builder data request failed: ${response.status}`);
  }
  return (await response.json()) as BuilderStore;
}

function applySharedPayload(
  ctx: BuilderCtx,
  decoded: SharedTraditionPayload,
): void {
  ctx.state.traditionId =
    decoded.traditionId &&
    ctx.store.traditions.some((t) => t.id === decoded.traditionId)
      ? decoded.traditionId
      : undefined;
  ctx.state.choices = decoded.choices
    ? Object.fromEntries(
        Object.entries(decoded.choices).map(([k, v]) => [k, [...v]]),
      )
    : undefined;
  ctx.state.drawbacks = [...decoded.drawbacks];
  ctx.state.sphereDrawbacks = [...decoded.sphereDrawbacks];
  ctx.state.boons = [...decoded.boons];
  ctx.state.cam = decoded.cam;
  ctx.state.camOverride = decoded.camOverride;
  ctx.state.manualGDV = decoded.manualGDV;
  ctx.state.manualBoonSlots = decoded.manualBoonSlots;
  setInputValue("tb-name", decoded.name ?? "");
  setInputValue("tb-notes", decoded.notes ?? "");
}

function loadLegacyUrlParams(state: BuilderState): boolean {
  const params = new URLSearchParams(window.location.search);
  const d = params.get("d");
  const sd = params.get("sd");
  const b = params.get("b");
  const cam = params.get("cam");
  if (!d && !sd && !b && !cam) return false;
  if (d) state.drawbacks = d.split(",").filter(Boolean);
  if (sd) state.sphereDrawbacks = sd.split(",").filter(Boolean);
  if (b) state.boons = b.split(",").filter(Boolean);
  if (cam) state.cam = parseValidCam(cam);
  return true;
}

function hasShareTokenInLocation(locationLike: {
  search?: string;
  hash?: string;
}): boolean {
  if (locationLike.search) {
    const params = new URLSearchParams(locationLike.search);
    if (params.get("share")?.trim() || params.get("t")?.trim()) {
      return true;
    }
  }
  const rawHash = (locationLike.hash ?? "").replace(/^#/, "").trim();
  if (!rawHash) return false;
  if (rawHash.startsWith("v1.") || rawHash.startsWith("v1u.")) {
    return true;
  }
  if (rawHash.includes("=")) {
    const hashParams = new URLSearchParams(rawHash);
    if (hashParams.get("share")?.trim() || hashParams.get("t")?.trim()) {
      return true;
    }
  }
  return false;
}

async function loadInitialUrlState(
  ctx: BuilderCtx,
): Promise<"share" | "legacy" | false> {
  if (hasShareTokenInLocation(window.location)) {
    try {
      const { extractShareTokenFromLocation, decodeTraditionShareToken } =
        await loadShareLinkModule();
      if (ctx.signal.aborted) return false;
      const shareToken = extractShareTokenFromLocation({
        search: window.location.search,
        hash: window.location.hash,
      });
      if (shareToken) {
        const decoded = await decodeTraditionShareToken(shareToken);
        if (ctx.signal.aborted) return false;
        if (decoded) {
          applySharedPayload(ctx, decoded);
          return "share";
        }
        showShareStatus("The shared tradition link could not be decoded.");
      }
    } catch {
      if (!ctx.signal.aborted) {
        showShareStatus("The shared tradition link could not be loaded.");
      }
    }
  }
  return loadLegacyUrlParams(ctx.state) ? "legacy" : false;
}

function wireBuilderEvents(ctx: BuilderCtx): void {
  const { root, signal } = ctx;
  root
    .querySelectorAll<HTMLInputElement>('input[name="tb-cam"]')
    .forEach((r) => {
      r.addEventListener(
        "change",
        () => {
          ctx.state.cam = r.value;
          ctx.onUpdate();
        },
        { signal },
      );
    });

  document.getElementById("tb-cam-lock")?.addEventListener(
    "click",
    () => {
      ctx.state.camOverride = !ctx.state.camOverride;
      ctx.onUpdate(true);
    },
    { signal },
  );

  document
    .getElementById("tb-name")
    ?.addEventListener("input", () => ctx.onUpdate(), { signal });
  document
    .getElementById("tb-notes")
    ?.addEventListener("input", () => ctx.onUpdate(), { signal });
  document
    .getElementById("tb-load-tradition")
    ?.addEventListener(
      "change",
      (e) => applySelectedTradition(ctx, (e.target as HTMLSelectElement).value),
      { signal },
    );
  document
    .getElementById("tb-drawback-search")
    ?.addEventListener("input", () => renderGeneralDrawbacks(ctx), { signal });
  document
    .getElementById("tb-boon-search")
    ?.addEventListener("input", () => renderBoons(ctx), { signal });
  document
    .getElementById("tb-sphere-filter")
    ?.addEventListener("change", () => renderSphereDrawbacks(ctx), { signal });
  document
    .getElementById("tb-sphere-drawback-search")
    ?.addEventListener("input", () => renderSphereDrawbacks(ctx), { signal });

  wireExportAndShareEvents(ctx);
  wireStorageAndStepperEvents(ctx);
  ctx.storeFilter.subscribe(() => applyPreferencesChange(ctx), signal);
}

function wireExportAndShareEvents(ctx: BuilderCtx): void {
  const { root, signal } = ctx;
  document.getElementById("tb-detailed-export")?.addEventListener(
    "change",
    () => {
      ctx.state.detailedExport =
        (
          document.getElementById(
            "tb-detailed-export",
          ) as HTMLInputElement | null
        )?.checked ?? false;
      updateExportOutput(ctx, getSelection(ctx.state));
    },
    { signal },
  );

  root
    .querySelectorAll<HTMLButtonElement>(".builder-export-tab")
    .forEach((btn) => {
      btn.addEventListener(
        "click",
        () => {
          root.querySelectorAll(".builder-export-tab").forEach((b) => {
            b.classList.remove("active");
            b.setAttribute("aria-selected", "false");
          });
          btn.classList.add("active");
          btn.setAttribute("aria-selected", "true");
          ctx.state.exportMode = (btn.dataset.export as "md" | "json") ?? "md";
          updateExportOutput(ctx, getSelection(ctx.state));
        },
        { signal },
      );
    });

  document.getElementById("tb-copy-btn")?.addEventListener(
    "click",
    async () => {
      const ta = document.getElementById(
        "tb-export-output",
      ) as HTMLTextAreaElement | null;
      if (!ta) return;
      await navigator.clipboard.writeText(ta.value).catch(() => undefined);
      const btn = document.getElementById(
        "tb-copy-btn",
      ) as HTMLButtonElement | null;
      if (!btn) return;
      const orig = btn.textContent;
      btn.textContent = "Copied!";
      ctx.schedule(() => {
        btn.textContent = orig;
      }, 1500);
    },
    { signal },
  );

  document
    .getElementById("tb-share-btn")
    ?.addEventListener("click", () => handleShareCopyClick(ctx), { signal });

  document.getElementById("tb-preview-share-btn")?.addEventListener(
    "click",
    async () => {
      try {
        const { encodeTraditionShareToken, buildTraditionShareUrl } =
          await loadShareLinkModule();
        if (signal.aborted) return;
        const token = await encodeTraditionShareToken(
          getSharePayload(ctx.state),
        );
        if (signal.aborted) return;
        window.location.assign(
          buildTraditionShareUrl(
            token,
            window.location.origin,
            root.dataset.baseUrl ?? "/",
            ctx.sharePath,
          ),
        );
      } catch {
        if (!signal.aborted) {
          showShareStatus("Unable to generate share link.");
        }
      }
    },
    { signal },
  );
}

async function handleShareCopyClick(ctx: BuilderCtx): Promise<void> {
  const btn = document.getElementById(
    "tb-share-btn",
  ) as HTMLButtonElement | null;
  let shareUrl: string;
  try {
    const { encodeTraditionShareToken, buildTraditionShareUrl } =
      await loadShareLinkModule();
    if (ctx.signal.aborted) return;
    const token = await encodeTraditionShareToken(getSharePayload(ctx.state));
    if (ctx.signal.aborted) return;
    shareUrl = buildTraditionShareUrl(
      token,
      window.location.origin,
      ctx.root.dataset.baseUrl ?? "/",
      ctx.sharePath,
    );
  } catch {
    if (!ctx.signal.aborted) {
      showShareStatus("Unable to generate share link.");
    }
    return;
  }
  const copied = await navigator.clipboard
    ?.writeText(shareUrl)
    .then(() => true)
    .catch(() => false);
  if (ctx.signal.aborted) return;
  if (copied) {
    if (btn) {
      btn.textContent = "Link Copied!";
      ctx.schedule(() => {
        btn.textContent = "Copy Share Link";
      }, 1800);
    }
    showShareStatus(`Share link copied (${shareUrl.length} chars).`);
  } else {
    showShareStatus(`Share link ready: ${shareUrl}`);
  }
}

function wireStorageAndStepperEvents(ctx: BuilderCtx): void {
  const { root, signal } = ctx;
  document
    .getElementById("tb-save-btn")
    ?.addEventListener("click", () => manualSaveTradition(ctx), { signal });
  document
    .getElementById("tb-reset-btn")
    ?.addEventListener("click", () => resetBuilderDefaults(ctx), { signal });

  document.getElementById("tb-saved-traditions")?.addEventListener(
    "change",
    () => {
      const id = getInputValue("tb-saved-traditions");
      if (id) loadSavedTradition(ctx, id);
    },
    { signal },
  );

  document.getElementById("tb-delete-saved")?.addEventListener(
    "click",
    () => {
      const id = getInputValue("tb-saved-traditions");
      if (
        !id ||
        !confirm("Delete this saved tradition? This cannot be undone.")
      ) {
        return;
      }
      const saved = loadSavedTraditionsFromStorage().filter((s) => s.id !== id);
      saveSavedTraditionsToStorage(saved);
      populateSavedDropdown();
    },
    { signal },
  );

  document
    .getElementById("tb-export-catalog")
    ?.addEventListener("click", exportBackupCatalog, { signal });
  document
    .getElementById("tb-import-catalog")
    ?.addEventListener(
      "click",
      () => document.getElementById("tb-import-file")?.click(),
      { signal },
    );
  document.getElementById("tb-import-file")?.addEventListener(
    "change",
    () => {
      const input = document.getElementById(
        "tb-import-file",
      ) as HTMLInputElement | null;
      const file = input?.files?.[0];
      if (file) importBackupCatalog(ctx, file);
      if (input) input.value = "";
    },
    { signal },
  );

  root
    .querySelectorAll<HTMLButtonElement>(".builder-stepper-btn")
    .forEach((btn) => {
      btn.addEventListener(
        "click",
        () => {
          const type = btn.dataset.stepper as "gdv" | "bslots";
          const delta = btn.dataset.dir === "up" ? 1 : -1;
          if (type === "gdv") {
            ctx.state.manualGDV = Math.max(0, ctx.state.manualGDV + delta);
            setElementText("tb-manual-gdv", String(ctx.state.manualGDV));
          } else {
            ctx.state.manualBoonSlots = Math.max(
              0,
              ctx.state.manualBoonSlots + delta,
            );
            setElementText(
              "tb-manual-bslots",
              String(ctx.state.manualBoonSlots),
            );
          }
          ctx.onUpdate();
        },
        { signal },
      );
    });
}

let cleanupTraditionBuilderPage = () => {};
let cleanupBuilderActivation = () => {};
let runtimeInstalled = false;

async function initTraditionBuilder(
  builder: HTMLElement,
  options: TraditionBuilderOptions = {},
): Promise<TraditionBuilderApi | null> {
  cleanupTraditionBuilderPage();
  const controller = new AbortController();
  const { signal } = controller;
  const pendingTimers = new Set<ReturnType<typeof setTimeout>>();

  cleanupTraditionBuilderPage = () => {
    controller.abort();
    for (const timer of pendingTimers) clearTimeout(timer);
    pendingTimers.clear();
  };

  const rulesConfig =
    options.rulesConfig ??
    parseTraditionRulesConfig(builder.dataset.rulesConfig);
  const storeFilter = options.storeFilter ?? createDefaultStoreFilter();
  const [rawStore, exportMod] = await Promise.all([
    fetchBuilderStore(builder.dataset.builderDataSrc),
    loadExportModule(),
  ]);
  if (signal.aborted) return null;

  const hasInlineBodies =
    rawStore.drawbacks.some((d) => Boolean(d.bodyHtml || d.bodyPlain)) ||
    rawStore.boons.some((b) => Boolean(b.bodyHtml || b.bodyPlain));
  const ctx: BuilderCtx = {
    root: builder,
    signal,
    rulesConfig,
    storeFilter,
    sharePath: builder.dataset.sharePath ?? DEFAULT_SHARE_PATH,
    bodiesUrl: builder.dataset.builderBodiesSrc,
    bodiesLoaded: hasInlineBodies || !builder.dataset.builderBodiesSrc,
    bodiesRequest: null,
    exportMod,
    rawStore,
    store: storeFilter.filterStore(rawStore),
    prefsSig: storeFilter.getSignature(),
    state: {
      drawbacks: [],
      sphereDrawbacks: [],
      boons: [],
      camOverride: false,
      manualGDV: 0,
      manualBoonSlots: 0,
      exportMode: "md",
      detailedExport: false,
      saveStatus: "",
    },
    schedule: (cb, delay) => {
      const timer = setTimeout(() => {
        pendingTimers.delete(timer);
        if (!signal.aborted) cb();
      }, delay);
      pendingTimers.add(timer);
    },
    onUpdate: (fullRender = false, syncUrl = true) => {
      if (ctx.state.saveStatus === "Saved") {
        ctx.state.saveStatus = "Unsaved changes";
        setElementText("tb-save-status", ctx.state.saveStatus);
      }
      renderCamOptions(ctx);
      if (fullRender) {
        ctx.root
          .querySelectorAll<HTMLInputElement>('input[name="tb-cam"]')
          .forEach((r) => {
            r.checked = r.value === ctx.state.cam;
          });
        renderGeneralDrawbacks(ctx);
        renderSphereDrawbacks(ctx);
        renderBoons(ctx);
      } else {
        syncChecklistSelections(ctx);
      }
      renderSummary(ctx);
      syncActionButtons(ctx.state);
      if (syncUrl) encodeUrlState(ctx);
    },
  };

  wireBuilderEvents(ctx);
  const loadedSource = await loadInitialUrlState(ctx);
  if (signal.aborted) return null;

  const initialRaw = getSelectedIds(ctx.state);
  const initialPruned = pruneSelectionForStore(initialRaw, ctx.store);
  const prunedOnInit =
    initialPruned.drawbacks.length !== initialRaw.drawbacks.length ||
    initialPruned.sphereDrawbacks.length !==
      initialRaw.sphereDrawbacks.length ||
    initialPruned.boons.length !== initialRaw.boons.length;
  ctx.state.drawbacks = initialPruned.drawbacks;
  ctx.state.sphereDrawbacks = initialPruned.sphereDrawbacks;
  ctx.state.boons = initialPruned.boons;
  if (loadedSource === "share" && prunedOnInit) {
    showShareStatus(
      "Some entries from this shared link are hidden by your Content Preferences and were omitted from the Builder.",
    );
  }

  populateTraditionDropdown(ctx.store, ctx.state.traditionId);
  populateSphereFilter(ctx.store);
  populateSavedDropdown();
  ctx.onUpdate(true, prunedOnInit && loadedSource !== "share");

  return {
    toggleEntry(id: string, kind: string) {
      if (kind === "drawback") {
        ctx.state.drawbacks = ctx.state.drawbacks.includes(id)
          ? ctx.state.drawbacks.filter((x) => x !== id)
          : [...ctx.state.drawbacks, id];
      } else if (kind === "sphere-drawback") {
        ctx.state.sphereDrawbacks = ctx.state.sphereDrawbacks.includes(id)
          ? ctx.state.sphereDrawbacks.filter((x) => x !== id)
          : [...ctx.state.sphereDrawbacks, id];
      } else if (kind === "boon") {
        ctx.state.boons = ctx.state.boons.includes(id)
          ? ctx.state.boons.filter((x) => x !== id)
          : [...ctx.state.boons, id];
      }
      ctx.onUpdate(false);
    },
    syncActionButtons: () => syncActionButtons(ctx.state),
  };
}

function hasBuilderUrlState(): boolean {
  if (hasShareTokenInLocation(window.location)) return true;
  const params = new URLSearchParams(window.location.search);
  return ["share", "t", "d", "sd", "b", "cam"].some((key) =>
    Boolean(params.get(key)),
  );
}

function clearBuilderLoadError(builder: HTMLElement | null): void {
  builder?.querySelector(".builder-load-error")?.remove();
}

function showBuilderLoadError(
  builder: HTMLElement | null,
  signal: AbortSignal,
  onRetry: () => void,
): void {
  if (!builder || signal.aborted) return;
  clearBuilderLoadError(builder);
  const banner = document.createElement("div");
  banner.className = "builder-load-error";
  banner.setAttribute("role", "alert");
  const msg = document.createElement("span");
  msg.textContent = "Unable to load Casting Tradition Builder data.";
  const retryBtn = document.createElement("button");
  retryBtn.type = "button";
  retryBtn.className = "btn";
  retryBtn.textContent = "Retry";
  retryBtn.addEventListener(
    "click",
    () => {
      banner.remove();
      onRetry();
    },
    { once: true, signal },
  );
  banner.append(msg, retryBtn);
  const layout = builder.querySelector(".builder-layout");
  builder.insertBefore(banner, layout ?? null);
}

function initializeTraditionBuilderPage(
  options: TraditionBuilderOptions = {},
): void {
  cleanupTraditionBuilderPage();
  cleanupBuilderActivation();
  cleanupBuilderActivation = () => {};

  const builderEl = document.querySelector<HTMLElement>(".tradition-builder");
  if (!builderEl) return;

  const activationController = new AbortController();
  const { signal } = activationController;
  cleanupBuilderActivation = () => activationController.abort();
  let initPromise: Promise<TraditionBuilderApi | null> | null = null;

  const ensureInitialized = (): Promise<TraditionBuilderApi | null> => {
    if (initPromise) return initPromise;
    const builder = document.querySelector<HTMLElement>(".tradition-builder");
    if (!builder) return Promise.resolve(null);
    clearBuilderLoadError(builder);
    initPromise = initTraditionBuilder(builder, options).catch((error) => {
      initPromise = null;
      throw error;
    });
    return initPromise;
  };

  const runBuilderInit = (
    onReady?: (api: TraditionBuilderApi | null) => void,
  ) => {
    const builder = document.querySelector<HTMLElement>(".tradition-builder");
    ensureInitialized()
      .then((api) => {
        if (!signal.aborted && onReady) onReady(api);
      })
      .catch(() => {
        showBuilderLoadError(builder, signal, () => runBuilderInit(onReady));
      });
  };

  const initializeWhenVisible = () => {
    const builder = document.querySelector<HTMLElement>(".tradition-builder");
    if (!builder) return;
    const builderPanel = builder.closest<HTMLElement>(".tab-panel");
    if (builderPanel?.hidden) return;
    runBuilderInit();
  };

  const syncButtonsIfReady = () => {
    if (!initPromise) return;
    void initPromise
      .then((api) => {
        if (!signal.aborted) api?.syncActionButtons();
      })
      .catch(() => undefined);
  };

  const builderTab = document.querySelector<HTMLButtonElement>(
    '.tab[data-tab="builder"]',
  );
  if (builderTab) {
    builderTab.addEventListener(
      "click",
      () => {
        setTimeout(initializeWhenVisible, 0);
      },
      { signal },
    );
  }
  document.addEventListener(
    "tab-content:loaded",
    () => {
      initializeWhenVisible();
      syncButtonsIfReady();
    },
    { signal },
  );
  document.addEventListener(
    "click",
    async (e) => {
      const btn = (e.target as HTMLElement).closest?.(
        "[data-action-add]",
      ) as HTMLElement | null;
      if (!btn) return;
      e.preventDefault();
      const id = btn.dataset.actionAdd;
      const kind = btn.dataset.actionKind;
      if (!id || !kind) return;
      try {
        const api = await ensureInitialized();
        if (signal.aborted || !api) return;
        api.toggleEntry(id, kind);
      } catch {
        const builder =
          document.querySelector<HTMLElement>(".tradition-builder");
        showBuilderLoadError(builder, signal, () =>
          runBuilderInit((api) => api?.toggleEntry(id, kind)),
        );
      }
    },
    { signal },
  );

  if (hasBuilderUrlState()) {
    if (
      builderTab &&
      hasShareTokenInLocation(window.location) &&
      builderTab.getAttribute("aria-selected") !== "true"
    ) {
      builderTab.click();
    }
    runBuilderInit((api) => api?.syncActionButtons());
  } else {
    initializeWhenVisible();
  }
}

/**
 * Install Astro View Transition and initial page-load listeners for
 * `TraditionBuilder.astro`. Idempotent across View Transitions.
 */
export function installTraditionBuilderPage(
  options: TraditionBuilderOptions = {},
): void {
  const run = () => initializeTraditionBuilderPage(options);
  if (!runtimeInstalled) {
    runtimeInstalled = true;
    document.addEventListener("astro:before-swap", () => {
      cleanupTraditionBuilderPage();
      cleanupTraditionBuilderPage = () => {};
      cleanupBuilderActivation();
      cleanupBuilderActivation = () => {};
    });
    document.addEventListener("astro:page-load", run);
    document.addEventListener("DOMContentLoaded", run, { once: true });
  }
  if (document.readyState !== "loading") run();
}
