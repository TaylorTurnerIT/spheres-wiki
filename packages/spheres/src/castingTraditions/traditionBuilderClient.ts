// Ruleset-agnostic client controller for `TraditionBuilder.astro`.
// Zero dependencies on `@/pf1e/`, `@/config/`, or site-specific preference stores.

import { getClientEntryPolicy } from "@spheres-wiki/core/contracts/entryPolicy";
import { escapeHtml } from "@spheres-wiki/core/lib/html";
import {
  bindDelegatedChecklists,
  bindDelegatedDiagnostics,
  type ChecklistBucket,
  renderBoons,
  renderDiagnosticsPanel,
  renderGeneralDrawbacks,
  renderSphereDrawbacks,
  syncChecklistSelections,
} from "./builderChecklists";
import {
  type BuilderStore,
  draftToSelection,
  findSafePrerequisiteFix,
  hydrateBuilderStoreBodies,
  parseValidCam,
  sanitizeTraditionNotes,
  selectionToDraft,
} from "./builderCoreHelpers";
import {
  type BuilderDom,
  createRootMountGuard,
  createScheduler,
  queryBuilderDom,
  setSelectOptions,
} from "./builderDom";
import {
  bindExportFormatControls,
  copyTextWithFeedback,
  hasBuilderActivationIntent,
  hasShareTokenInLocation,
  hydrateFromLocation,
  type LocationLike,
} from "./builderSharedUi";
import {
  deleteSelectedSavedTradition,
  exportBackupCatalog,
  importBackupCatalog,
  loadSavedTraditionDraft,
  manualSaveTradition,
  populateSavedDropdown,
} from "./builderStorage";
import { fetchBuilderBodies, fetchBuilderStore } from "./builderStore";
import { type BuilderUrlSync, createBuilderUrlSync } from "./builderUrlSync";
import {
  pruneChoicesForSelection,
  selectionFromTradition,
  summarizeTradition,
  type TraditionRulesConfig,
} from "./rules";
import type { SharedTraditionPayload } from "./shareLink";
import type {
  AbilityScore,
  EntryRef,
  ResetConfirmationState,
  SaveStatus,
  TraditionDraft,
  TraditionSummary,
  UrlSyncState,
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

export interface BuilderStoreFilter {
  getSignature(): string;
  filterStore(rawStore: BuilderStore): BuilderStore;
  subscribe(onChange: () => void, signal: AbortSignal): void;
}

export type PendingAddAction = {
  id: string;
  kind: string;
};

export interface TraditionBuilderOptions {
  rulesConfig?: TraditionRulesConfig;
  storeFilter?: BuilderStoreFilter;
}

export interface ActivateTraditionBuilderOptions
  extends TraditionBuilderOptions {
  initialLocation?: LocationLike;
  pendingAddAction?: PendingAddAction;
}

interface BuilderControllerHandle {
  applyLocation: (loc: LocationLike) => Promise<void>;
  toggleEntry: (id: string, kind: string) => void;
  flushUrl: () => void;
  syncActionButtons: () => void;
}

interface BuilderCtx {
  dom: BuilderDom;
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
  draft: TraditionDraft;
  lastSummary: TraditionSummary | null;
  exportMode: "md" | "json";
  detailedExport: boolean;
  saveStatus: SaveStatus;
  resetState: ResetConfirmationState;
  urlSyncState: UrlSyncState;
  urlSync: BuilderUrlSync;
  schedule: (cb: () => void, ms: number) => void;
  onUpdate: (opts?: {
    fullRender?: boolean;
    syncUrl?: boolean;
    markDirty?: boolean;
  }) => void;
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
const RESET_CONFIRM_WINDOW_MS = 4000;

function emptyDraft(): TraditionDraft {
  return {
    camOverride: false,
    manualGeneralDrawbackValue: 0,
    manualBoonSlots: 0,
    drawbacks: [],
    sphereDrawbacks: [],
    boons: [],
  };
}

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
          (t.sphereDrawbacks ?? []).every((r) => isAllowed(r.id, rawD, visD)) &&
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

function renderSaveStatus(dom: BuilderDom, status: SaveStatus): void {
  const el = dom.saveStatus;
  if (!el) return;
  switch (status.kind) {
    case "idle":
      el.textContent = "";
      return;
    case "dirty":
      el.textContent = "Unsaved changes";
      return;
    case "saved":
      el.textContent = status.label;
      return;
    case "error":
      el.textContent = status.message;
      return;
  }
}

function renderResetButton(
  dom: BuilderDom,
  state: ResetConfirmationState,
): void {
  const btn = dom.resetBtn;
  if (!btn) return;
  const confirming = state.kind === "confirming";
  btn.textContent = confirming ? "Confirm Reset?" : "Reset to Defaults";
  btn.classList.toggle("is-confirming", confirming);
}

function showShareStatus(dom: BuilderDom, message: string): void {
  const el = dom.shareStatus;
  if (!el) return;
  el.textContent = message;
  el.hidden = !message;
}

function setInputValue(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null,
  value: string,
): void {
  if (el) el.value = value;
}

function syncDraftToInputs(dom: BuilderDom, draft: TraditionDraft): void {
  setInputValue(dom.name, draft.name ?? "");
  setInputValue(dom.notes, draft.notes ?? "");
  setInputValue(dom.loadTradition, draft.traditionId ?? "");
  dom.root
    .querySelectorAll<HTMLInputElement>('input[name="tb-cam"]')
    .forEach((radio) => {
      radio.checked = radio.value === draft.cam;
    });
}

function pruneDraftRefs(
  draft: TraditionDraft,
  store: BuilderStore,
): { draft: TraditionDraft; pruned: boolean } {
  const drawbackIds = new Set(store.drawbacks.map((d) => d.id));
  const boonIds = new Set(store.boons.map((b) => b.id));
  const drawbacks = draft.drawbacks.filter((ref) => drawbackIds.has(ref.id));
  const sphereDrawbacks = draft.sphereDrawbacks.filter((ref) =>
    drawbackIds.has(ref.id),
  );
  const boons = draft.boons.filter((ref) => boonIds.has(ref.id));
  const traditionId =
    draft.traditionId &&
    store.traditions.some((t) => t.id === draft.traditionId)
      ? draft.traditionId
      : undefined;
  const pruned =
    drawbacks.length !== draft.drawbacks.length ||
    sphereDrawbacks.length !== draft.sphereDrawbacks.length ||
    boons.length !== draft.boons.length;
  const choices = pruneChoicesForSelection(
    draft.choices,
    { traditionId, drawbacks, sphereDrawbacks, boons },
    store,
  );
  return {
    draft: {
      ...draft,
      traditionId,
      drawbacks,
      sphereDrawbacks,
      boons,
      choices,
    },
    pruned,
  };
}

function toggleRefInBucket(
  ctx: BuilderCtx,
  bucket: ChecklistBucket,
  id: string,
  checked: boolean,
): void {
  const current = ctx.draft[bucket];
  const next: EntryRef[] = checked
    ? current.some((ref) => ref.id === id)
      ? current
      : [...current, { id }]
    : current.filter((ref) => ref.id !== id);
  ctx.draft[bucket] = next;
  if (!checked) {
    ctx.draft.choices = pruneChoicesForSelection(
      ctx.draft.choices,
      draftToSelection(ctx.draft),
      ctx.store,
    );
  }
}

function renderCamOptions(ctx: BuilderCtx, summary: TraditionSummary): void {
  const { dom } = ctx;
  if (dom.camLock) {
    dom.camLock.classList.toggle("is-unlocked", ctx.draft.camOverride);
    dom.camLock.title = ctx.draft.camOverride
      ? "Unlocked (GM override): any ability score is selectable. Click to lock."
      : "Locked: only rules-allowed abilities are selectable. Click to unlock (GM override).";
  }

  const disabledTooltip = buildCamDisabledTooltip(ctx.rulesConfig);
  const allowedIds = ctx.draft.camOverride
    ? null
    : new Set(summary.allowedCams.map((cam) => cam.ability));

  dom.root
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
      renderExportOutput(ctx);
    })
    .catch(() => {
      ctx.bodiesRequest = null;
    });
  return ctx.bodiesRequest;
}

function renderExportOutput(ctx: BuilderCtx): void {
  const output = ctx.dom.exportOutput;
  if (!output) return;
  const needsBodies = ctx.exportMode === "json" || ctx.detailedExport;
  if (needsBodies && !ctx.bodiesLoaded && ctx.bodiesUrl) {
    void ensureBuilderBodies(ctx);
  }
  const selection = draftToSelection(ctx.draft);
  output.value =
    ctx.exportMode === "md"
      ? ctx.exportMod.exportTraditionMarkdown(
          selection,
          ctx.store,
          ctx.detailedExport,
          ctx.rulesConfig,
        )
      : ctx.exportMod.exportTraditionJson(
          selection,
          ctx.store,
          ctx.rulesConfig,
        );
}

function renderSummary(ctx: BuilderCtx, summary: TraditionSummary): void {
  const { dom } = ctx;
  if (dom.gdvDisplay) {
    dom.gdvDisplay.textContent = `${summary.totalGeneralDrawbackValue} Drawbacks`;
  }
  if (dom.boonCurrency) {
    dom.boonCurrency.textContent = `${summary.usedBoonSlots} / ${summary.totalBoonSlots} slots`;
  }
  if (dom.summaryName) {
    dom.summaryName.textContent = ctx.draft.name?.trim() || "Unnamed Tradition";
  }
  if (dom.summaryContent) {
    const rows = buildTraditionSummaryRows({
      gdv: summary.totalGeneralDrawbackValue,
      rawGdv: summary.rawGeneralDrawbackValue,
      manualGDV: summary.manualGeneralDrawbackValue,
      slots: summary.totalBoonSlots,
      rawSlots: summary.boonSlotsFromGdv,
      manualBoonSlots: summary.manualBoonSlots,
      unspent: summary.unspentGeneralDrawbackValue,
      spBonus: summary.bonusSpellPoints,
      selCam: ctx.draft.cam,
      camOverride: summary.camOverride,
    });
    dom.summaryContent.innerHTML = rows
      .map((row) => `<p class="builder-summary-row">${row}</p>`)
      .join("");
  }
  if (dom.manualGdv) {
    dom.manualGdv.textContent = String(summary.manualGeneralDrawbackValue);
  }
  if (dom.manualBslots) {
    dom.manualBslots.textContent = String(summary.manualBoonSlots);
  }

  renderDiagnosticsPanel(
    dom,
    summary,
    draftToSelection(ctx.draft),
    ctx.store,
    ctx.rulesConfig,
  );
  renderExportOutput(ctx);
}

function syncActionButtons(draft: TraditionDraft): void {
  const selected = new Set([
    ...draft.drawbacks.map((r) => r.id),
    ...draft.sphereDrawbacks.map((r) => r.id),
    ...draft.boons.map((r) => r.id),
  ]);
  document.querySelectorAll("[data-action-add]").forEach((btn) => {
    const id = (btn as HTMLElement).dataset.actionAdd;
    if (!id) return;
    btn.classList.toggle("ec-action-added", selected.has(id));
    btn.textContent = selected.has(id) ? "Added" : "Add to Builder";
  });
}

function populateSphereFilter(dom: BuilderDom, store: BuilderStore): void {
  const sel = dom.sphereFilter;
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
  dom: BuilderDom,
  store: BuilderStore,
  traditionId: string | undefined,
): void {
  const sel = dom.loadTradition;
  if (!sel) return;
  const previous = traditionId ?? sel.value;
  setSelectOptions(
    sel,
    "None",
    store.traditions.map((t) => ({ value: t.id, label: t.name })),
  );
  sel.value = store.traditions.some((t) => t.id === previous) ? previous : "";
}

function applySelectedTradition(ctx: BuilderCtx, tid: string): void {
  if (!tid) {
    ctx.draft.traditionId = undefined;
    ctx.draft.choices = pruneChoicesForSelection(
      ctx.draft.choices,
      draftToSelection(ctx.draft),
      ctx.store,
    );
    ctx.onUpdate();
    return;
  }
  const tradition = ctx.store.traditions.find((item) => item.id === tid);
  if (!tradition) return;
  const loaded = selectionFromTradition(tradition, ctx.store);
  const { draft } = pruneDraftRefs(
    {
      ...selectionToDraft(loaded),
      notes: ctx.draft.notes,
      camOverride: false,
      manualGeneralDrawbackValue: 0,
      manualBoonSlots: 0,
    },
    ctx.store,
  );
  ctx.draft = draft;
  syncDraftToInputs(ctx.dom, ctx.draft);
  ctx.onUpdate({ fullRender: true });
}

function applyDiagnosticFix(ctx: BuilderCtx, index: number): void {
  const diag = ctx.lastSummary?.diagnostics[index];
  if (!diag) return;
  const selection = draftToSelection(ctx.draft);
  const result = findSafePrerequisiteFix(
    diag,
    selection,
    ctx.store,
    ctx.rulesConfig,
  );
  if (!result.safe) return;
  ctx.draft = selectionToDraft(result.nextSelection);
  ctx.onUpdate({ fullRender: true });
}

function applyPreferencesChange(ctx: BuilderCtx): void {
  const nextSig = ctx.storeFilter.getSignature();
  if (nextSig && nextSig === ctx.prefsSig) return;
  ctx.prefsSig = nextSig;
  ctx.store = ctx.storeFilter.filterStore(ctx.rawStore);
  ctx.draft = pruneDraftRefs(ctx.draft, ctx.store).draft;
  populateTraditionDropdown(ctx.dom, ctx.store, ctx.draft.traditionId);
  populateSphereFilter(ctx.dom, ctx.store);
  const panel = ctx.dom.root.closest<HTMLElement>(".tab-panel");
  ctx.onUpdate({ fullRender: true, syncUrl: !panel?.hidden });
}

function handleResetClick(ctx: BuilderCtx): void {
  const hasSelections =
    ctx.draft.drawbacks.length > 0 ||
    ctx.draft.sphereDrawbacks.length > 0 ||
    ctx.draft.boons.length > 0;
  if (
    hasSelections &&
    (ctx.resetState.kind !== "confirming" ||
      Date.now() > ctx.resetState.expiresAt)
  ) {
    ctx.resetState = {
      kind: "confirming",
      expiresAt: Date.now() + RESET_CONFIRM_WINDOW_MS,
    };
    renderResetButton(ctx.dom, ctx.resetState);
    ctx.schedule(() => {
      if (ctx.resetState.kind === "confirming") {
        ctx.resetState = { kind: "idle" };
        renderResetButton(ctx.dom, ctx.resetState);
      }
    }, RESET_CONFIRM_WINDOW_MS);
    return;
  }

  ctx.resetState = { kind: "idle" };
  renderResetButton(ctx.dom, ctx.resetState);
  ctx.draft = emptyDraft();
  ctx.detailedExport = false;
  if (ctx.dom.detailedExport) ctx.dom.detailedExport.checked = false;
  if (ctx.dom.savedTraditions) ctx.dom.savedTraditions.value = "";
  syncDraftToInputs(ctx.dom, ctx.draft);
  showShareStatus(ctx.dom, "");
  ctx.onUpdate({ fullRender: true });
}

function handleToggleEntry(ctx: BuilderCtx, id: string, kind: string): void {
  if (kind === "drawback") {
    const selected = ctx.draft.drawbacks.some((r) => r.id === id);
    toggleRefInBucket(ctx, "drawbacks", id, !selected);
  } else if (kind === "sphere-drawback") {
    const selected = ctx.draft.sphereDrawbacks.some((r) => r.id === id);
    toggleRefInBucket(ctx, "sphereDrawbacks", id, !selected);
  } else if (kind === "boon") {
    const selected = ctx.draft.boons.some((r) => r.id === id);
    toggleRefInBucket(ctx, "boons", id, !selected);
  } else {
    return;
  }
  ctx.onUpdate({ fullRender: false });
}

async function handleShareCopyClick(ctx: BuilderCtx): Promise<void> {
  let shareUrl: string;
  try {
    const {
      buildTraditionShareUrl,
      draftToSharePayload,
      encodeTraditionShareToken,
    } = await loadShareLinkModule();
    if (ctx.signal.aborted) return;
    const token = await encodeTraditionShareToken(
      draftToSharePayload(ctx.draft),
    );
    if (ctx.signal.aborted) return;
    shareUrl = buildTraditionShareUrl(
      token,
      window.location.origin,
      ctx.dom.root.dataset.baseUrl ?? "/",
      ctx.sharePath,
    );
  } catch {
    if (!ctx.signal.aborted) {
      showShareStatus(ctx.dom, "Unable to generate share link.");
    }
    return;
  }
  await copyTextWithFeedback(shareUrl, ctx.dom.shareBtn, {
    successLabel: "Link Copied!",
    errorLabel: "Copy failed",
    resetLabel: "Copy Share Link",
    durationMs: 1800,
    schedule: ctx.schedule,
    signal: ctx.signal,
    onSuccess: () =>
      showShareStatus(ctx.dom, `Share link copied (${shareUrl.length} chars).`),
    onError: () =>
      showShareStatus(
        ctx.dom,
        `Could not copy automatically. Share link ready: ${shareUrl}`,
      ),
  });
}

function wirePrimaryControls(ctx: BuilderCtx): void {
  const { dom, signal } = ctx;
  dom.root
    .querySelectorAll<HTMLInputElement>('input[name="tb-cam"]')
    .forEach((radio) => {
      radio.addEventListener(
        "change",
        () => {
          const parsed = parseValidCam(radio.value);
          if (!parsed) return;
          ctx.draft.cam = parsed;
          ctx.onUpdate();
        },
        { signal },
      );
    });

  dom.camLock?.addEventListener(
    "click",
    () => {
      ctx.draft.camOverride = !ctx.draft.camOverride;
      if (!ctx.draft.camOverride && ctx.draft.cam) {
        const currentSummary = summarizeTradition(
          draftToSelection(ctx.draft),
          ctx.store,
          ctx.rulesConfig,
        );
        const allowed = new Set(
          currentSummary.allowedCams.map((cam) => cam.ability),
        );
        if (!allowed.has(ctx.draft.cam)) {
          ctx.draft.cam = undefined;
          syncDraftToInputs(dom, ctx.draft);
        }
      }
      ctx.onUpdate({ fullRender: true });
    },
    { signal },
  );

  const onTextInput = () => {
    ctx.draft.name = dom.name?.value || undefined;
    ctx.draft.notes = sanitizeTraditionNotes(dom.notes?.value);
    ctx.onUpdate();
  };
  dom.name?.addEventListener("input", onTextInput, { signal });
  dom.notes?.addEventListener("input", onTextInput, { signal });
  dom.name?.addEventListener("blur", () => ctx.urlSync.flush(), { signal });
  dom.notes?.addEventListener("blur", () => ctx.urlSync.flush(), { signal });

  dom.loadTradition?.addEventListener(
    "change",
    () => applySelectedTradition(ctx, dom.loadTradition?.value ?? ""),
    { signal },
  );
  dom.drawbackSearch?.addEventListener(
    "input",
    () => renderGeneralDrawbacks(dom, ctx.store, ctx.draft),
    { signal },
  );
  dom.boonSearch?.addEventListener(
    "input",
    () => renderBoons(dom, ctx.store, ctx.draft),
    { signal },
  );
  dom.sphereFilter?.addEventListener(
    "change",
    () => renderSphereDrawbacks(dom, ctx.store, ctx.draft),
    { signal },
  );
  dom.sphereDrawbackSearch?.addEventListener(
    "input",
    () => renderSphereDrawbacks(dom, ctx.store, ctx.draft),
    { signal },
  );
}

function wireExportAndShareControls(ctx: BuilderCtx): void {
  const { dom, signal } = ctx;
  bindExportFormatControls(dom.root, {
    tabSelector: ".builder-export-tab",
    readMode: (tab) => (tab.dataset.export === "json" ? "json" : "md"),
    detailedInput: dom.detailedExport,
    signal,
    onModeChange: (mode) => {
      ctx.exportMode = mode;
      renderExportOutput(ctx);
    },
    onDetailedChange: (detailed) => {
      ctx.detailedExport = detailed;
      renderExportOutput(ctx);
    },
  });

  dom.copyBtn?.addEventListener(
    "click",
    () => {
      const value = dom.exportOutput?.value ?? "";
      void copyTextWithFeedback(value, dom.copyBtn, {
        successLabel: "Copied!",
        errorLabel: "Copy failed",
        durationMs: 1500,
        schedule: ctx.schedule,
        signal,
        onError: () =>
          showShareStatus(
            dom,
            "Could not copy automatically. Select and copy the export text manually.",
          ),
      });
    },
    { signal },
  );

  dom.shareBtn?.addEventListener(
    "click",
    () => void handleShareCopyClick(ctx),
    { signal },
  );

  dom.previewShareBtn?.addEventListener(
    "click",
    async () => {
      try {
        const {
          buildTraditionShareUrl,
          draftToSharePayload,
          encodeTraditionShareToken,
        } = await loadShareLinkModule();
        if (signal.aborted) return;
        const token = await encodeTraditionShareToken(
          draftToSharePayload(ctx.draft),
        );
        if (signal.aborted) return;
        window.location.assign(
          buildTraditionShareUrl(
            token,
            window.location.origin,
            dom.root.dataset.baseUrl ?? "/",
            ctx.sharePath,
          ),
        );
      } catch {
        if (!signal.aborted) {
          showShareStatus(dom, "Unable to generate share link.");
        }
      }
    },
    { signal },
  );
}

function wireStorageAndStepperControls(ctx: BuilderCtx): void {
  const { dom, signal } = ctx;
  dom.saveBtn?.addEventListener(
    "click",
    () => {
      ctx.saveStatus = manualSaveTradition(dom, ctx.draft);
      renderSaveStatus(dom, ctx.saveStatus);
    },
    { signal },
  );
  dom.resetBtn?.addEventListener("click", () => handleResetClick(ctx), {
    signal,
  });

  dom.savedTraditions?.addEventListener(
    "change",
    () => {
      const id = dom.savedTraditions?.value ?? "";
      if (!id) return;
      const loaded = loadSavedTraditionDraft(id, ctx.store);
      if (!loaded) return;
      ctx.draft = loaded;
      ctx.saveStatus = { kind: "saved", label: "Saved" };
      renderSaveStatus(dom, ctx.saveStatus);
      syncDraftToInputs(dom, ctx.draft);
      ctx.onUpdate({ fullRender: true, markDirty: false });
    },
    { signal },
  );

  dom.deleteSaved?.addEventListener(
    "click",
    () => {
      deleteSelectedSavedTradition(dom);
    },
    { signal },
  );

  dom.exportCatalog?.addEventListener(
    "click",
    () => {
      const message = exportBackupCatalog();
      if (message) showShareStatus(dom, message);
    },
    { signal },
  );
  dom.importCatalog?.addEventListener("click", () => dom.importFile?.click(), {
    signal,
  });
  dom.importFile?.addEventListener(
    "change",
    async () => {
      const file = dom.importFile?.files?.[0];
      if (dom.importFile) dom.importFile.value = "";
      if (!file) return;
      ctx.saveStatus = await importBackupCatalog(file, dom, ctx.store);
      if (signal.aborted) return;
      renderSaveStatus(dom, ctx.saveStatus);
    },
    { signal },
  );

  dom.root
    .querySelectorAll<HTMLButtonElement>(".builder-stepper-btn")
    .forEach((btn) => {
      btn.addEventListener(
        "click",
        () => {
          const type = btn.dataset.stepper === "bslots" ? "bslots" : "gdv";
          const delta = btn.dataset.dir === "up" ? 1 : -1;
          if (type === "gdv") {
            ctx.draft.manualGeneralDrawbackValue = Math.max(
              0,
              Math.min(99, ctx.draft.manualGeneralDrawbackValue + delta),
            );
          } else {
            ctx.draft.manualBoonSlots = Math.max(
              0,
              Math.min(99, ctx.draft.manualBoonSlots + delta),
            );
          }
          ctx.onUpdate();
        },
        { signal },
      );
    });
}

function wireBuilderEvents(ctx: BuilderCtx): void {
  const { dom, signal } = ctx;
  bindDelegatedChecklists(dom, signal, (bucket, id, checked) => {
    toggleRefInBucket(ctx, bucket, id, checked);
    ctx.onUpdate();
  });
  bindDelegatedDiagnostics(dom, signal, (index) =>
    applyDiagnosticFix(ctx, index),
  );
  wirePrimaryControls(ctx);
  wireExportAndShareControls(ctx);
  wireStorageAndStepperControls(ctx);
  document.addEventListener(
    "tab-content:loaded",
    () => syncActionButtons(ctx.draft),
    { signal },
  );
  ctx.storeFilter.subscribe(() => applyPreferencesChange(ctx), signal);
}

async function applySharedPayloadToCtx(
  ctx: BuilderCtx,
  payload: SharedTraditionPayload,
): Promise<void> {
  const { sharedTraditionToDraft } = await loadShareLinkModule();
  if (ctx.signal.aborted) return;
  const rawDraft = sharedTraditionToDraft(payload);
  const { draft, pruned } = pruneDraftRefs(rawDraft, ctx.store);
  ctx.draft = draft;
  syncDraftToInputs(ctx.dom, ctx.draft);
  showShareStatus(
    ctx.dom,
    pruned
      ? "Some entries from this shared link are hidden by your Content Preferences and were omitted from the Builder."
      : "",
  );
  ctx.onUpdate({ fullRender: true, syncUrl: true, markDirty: false });
}

async function applyLocationToCtx(
  ctx: BuilderCtx,
  loc: LocationLike,
): Promise<void> {
  if (!hasShareTokenInLocation(loc) && !loc.search) {
    ctx.onUpdate({ fullRender: true, syncUrl: false, markDirty: false });
    return;
  }
  const hydrated = await hydrateFromLocation(loc, ctx.signal);
  if (!hydrated || ctx.signal.aborted) return;

  if (hydrated.source === "share") {
    await applySharedPayloadToCtx(ctx, hydrated.payload);
    return;
  }

  if (hydrated.source === "invalid-share") {
    showShareStatus(ctx.dom, "The shared tradition link could not be decoded.");
    ctx.onUpdate({ fullRender: true, syncUrl: false, markDirty: false });
    return;
  }

  if (hydrated.source === "legacy") {
    const { draft, pruned } = pruneDraftRefs(hydrated.draft, ctx.store);
    ctx.draft = draft;
    syncDraftToInputs(ctx.dom, ctx.draft);
    ctx.onUpdate({ fullRender: true, syncUrl: pruned, markDirty: false });
    return;
  }

  ctx.onUpdate({ fullRender: true, syncUrl: false, markDirty: false });
}

function showBuilderLoadError(
  builder: HTMLElement,
  signal: AbortSignal,
  onRetry: () => void,
): void {
  if (signal.aborted) return;
  builder.querySelector(".builder-load-error")?.remove();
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
  builder.insertBefore(banner, builder.querySelector(".builder-layout"));
}

const mountGuard = createRootMountGuard();
let activeRoot: HTMLElement | null = null;
let activeHandle: BuilderControllerHandle | null = null;
let activeHandlePromise: Promise<BuilderControllerHandle | null> | null = null;
let activeLocationSnapshot: LocationLike | null = null;
let beforeSwapBound = false;
let standaloneInstalled = false;

function ensureBeforeSwapListener(): void {
  if (beforeSwapBound) return;
  beforeSwapBound = true;
  document.addEventListener("astro:before-swap", () => {
    activeHandle?.flushUrl();
    mountGuard.unmount();
  });
}

async function mountBuilderRoot(
  builder: HTMLElement,
  options: ActivateTraditionBuilderOptions,
  signal: AbortSignal,
  bypassCache: boolean,
): Promise<BuilderControllerHandle | null> {
  const dom = queryBuilderDom(builder);
  const rulesConfig =
    options.rulesConfig ??
    parseTraditionRulesConfig(builder.dataset.rulesConfig);
  const storeFilter = options.storeFilter ?? createDefaultStoreFilter();
  const [rawStore, exportMod] = await Promise.all([
    fetchBuilderStore(builder.dataset.builderDataSrc, { bypassCache }),
    loadExportModule(),
  ]);
  if (signal.aborted) return null;

  const hasInlineBodies =
    rawStore.drawbacks.some((d) => Boolean(d.bodyHtml || d.bodyPlain)) ||
    rawStore.boons.some((b) => Boolean(b.bodyHtml || b.bodyPlain));
  const bodiesUrl = builder.dataset.builderBodiesSrc;

  const { schedule } = createScheduler(signal);
  let draftRef: TraditionDraft = emptyDraft();
  let syncState: UrlSyncState = { kind: "hydrating" };
  const urlSync = createBuilderUrlSync({
    root: builder,
    getDraft: () => draftRef,
    onStateChange: (next) => {
      syncState = next;
      ctx.urlSyncState = next;
    },
  });
  signal.addEventListener("abort", () => urlSync.cancel(), { once: true });

  const ctx: BuilderCtx = {
    dom,
    signal,
    rulesConfig,
    storeFilter,
    sharePath: builder.dataset.sharePath ?? DEFAULT_SHARE_PATH,
    bodiesUrl,
    bodiesLoaded: hasInlineBodies || !bodiesUrl,
    bodiesRequest: null,
    exportMod,
    rawStore,
    store: storeFilter.filterStore(rawStore),
    prefsSig: storeFilter.getSignature(),
    draft: draftRef,
    lastSummary: null,
    exportMode: "md",
    detailedExport: false,
    saveStatus: { kind: "dirty" },
    resetState: { kind: "idle" },
    urlSyncState: syncState,
    urlSync,
    schedule,
    onUpdate({ fullRender = false, syncUrl = true, markDirty = true } = {}) {
      draftRef = ctx.draft;
      if (markDirty && ctx.saveStatus.kind === "saved") {
        ctx.saveStatus = { kind: "dirty" };
        renderSaveStatus(ctx.dom, ctx.saveStatus);
      }
      const selection = draftToSelection(ctx.draft);
      const summary = summarizeTradition(selection, ctx.store, ctx.rulesConfig);
      ctx.lastSummary = summary;
      renderCamOptions(ctx, summary);
      if (fullRender) {
        syncDraftToInputs(ctx.dom, ctx.draft);
        renderGeneralDrawbacks(ctx.dom, ctx.store, ctx.draft);
        renderSphereDrawbacks(ctx.dom, ctx.store, ctx.draft);
        renderBoons(ctx.dom, ctx.store, ctx.draft);
      } else {
        syncChecklistSelections(ctx.dom, ctx.draft);
      }
      renderSummary(ctx, summary);
      syncActionButtons(ctx.draft);
      if (syncUrl) urlSync.schedule();
    },
  };

  wireBuilderEvents(ctx);
  populateTraditionDropdown(dom, ctx.store, ctx.draft.traditionId);
  populateSphereFilter(dom, ctx.store);
  populateSavedDropdown(dom);

  const initialLoc = activeLocationSnapshot ??
    options.initialLocation ?? {
      search: window.location.search,
      hash: window.location.hash,
    };
  activeLocationSnapshot = null;
  await applyLocationToCtx(ctx, initialLoc);
  draftRef = ctx.draft;
  if (signal.aborted) return null;

  const handle: BuilderControllerHandle = {
    applyLocation: (loc) => applyLocationToCtx(ctx, loc),
    toggleEntry: (id, kind) => handleToggleEntry(ctx, id, kind),
    flushUrl: () => {
      draftRef = ctx.draft;
      urlSync.flush();
    },
    syncActionButtons: () => syncActionButtons(ctx.draft),
  };
  activeHandle = handle;
  return handle;
}

function runActivation(
  builder: HTMLElement,
  options: ActivateTraditionBuilderOptions,
  bypassCache = false,
): Promise<void> {
  ensureBeforeSwapListener();
  if (options.initialLocation) {
    activeLocationSnapshot = options.initialLocation;
  }

  const forwardOptions = (handle: BuilderControllerHandle | null) => {
    if (!handle) return;
    if (options.initialLocation && activeLocationSnapshot) {
      const loc = activeLocationSnapshot;
      activeLocationSnapshot = null;
      void handle.applyLocation(loc);
    }
    if (options.pendingAddAction) {
      handle.toggleEntry(
        options.pendingAddAction.id,
        options.pendingAddAction.kind,
      );
    }
  };

  if (activeRoot === builder && activeHandlePromise && !bypassCache) {
    return activeHandlePromise.then(forwardOptions);
  }

  if (bypassCache) {
    mountGuard.unmount();
  }
  activeRoot = builder;
  let controller!: AbortController;

  mountGuard.mount(builder, () => {
    controller = new AbortController();
    return () => {
      controller.abort();
      if (activeRoot === builder) {
        activeRoot = null;
        activeHandle = null;
        activeHandlePromise = null;
      }
    };
  });

  builder.querySelector(".builder-load-error")?.remove();
  const promise = mountBuilderRoot(
    builder,
    options,
    controller.signal,
    bypassCache,
  )
    .then((handle) => {
      if (handle && options.pendingAddAction) {
        handle.toggleEntry(
          options.pendingAddAction.id,
          options.pendingAddAction.kind,
        );
      }
      return handle;
    })
    .catch(() => {
      if (activeRoot === builder) activeHandlePromise = null;
      showBuilderLoadError(builder, controller.signal, () => {
        void runActivation(builder, options, true);
      });
      return null;
    });
  activeHandlePromise = promise;
  return promise.then(() => undefined);
}

/**
 * Lazily mount (or forward actions/location to) the Casting Tradition Builder
 * on the active page. Safe to call repeatedly across tabs and View Transitions.
 */
export function activateTraditionBuilder(
  options: ActivateTraditionBuilderOptions = {},
): Promise<void> {
  const builder = document.querySelector<HTMLElement>(".tradition-builder");
  if (!builder) return Promise.resolve();
  return runActivation(builder, options);
}

function initializeStandaloneBuilder(options: TraditionBuilderOptions): void {
  const builder = document.querySelector<HTMLElement>(".tradition-builder");
  if (!builder) return;
  const loc = { search: window.location.search, hash: window.location.hash };
  const builderPanel = builder.closest<HTMLElement>(".tab-panel");
  if (hasBuilderActivationIntent(loc) || !builderPanel?.hidden) {
    void activateTraditionBuilder({ ...options, initialLocation: loc });
  }
}

/**
 * Install Astro View Transition and initial page-load listeners for standalone
 * (non-`manualInit`) `TraditionBuilder.astro` pages. Idempotent.
 */
export function installTraditionBuilderPage(
  options: TraditionBuilderOptions = {},
): void {
  ensureBeforeSwapListener();
  const run = () => initializeStandaloneBuilder(options);
  if (!standaloneInstalled) {
    standaloneInstalled = true;
    document.addEventListener("astro:page-load", run);
  }
  if (document.readyState !== "loading") {
    run();
  } else {
    document.addEventListener("DOMContentLoaded", run, { once: true });
  }
}
