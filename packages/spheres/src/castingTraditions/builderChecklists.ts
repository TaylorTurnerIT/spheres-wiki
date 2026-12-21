// Checklist and diagnostics rendering with parent event delegation so
// re-renders never attach per-row listeners or retain detached DOM nodes.

import { escapeHtml } from "@spheres-wiki/core/lib/html";
import {
  type BuilderStore,
  filterByText,
  findSafePrerequisiteFix,
  groupBySphere,
  resolveEntrySnippet,
} from "./builderCoreHelpers";
import { type BuilderDom, cssEscapeSelectorValue } from "./builderDom";
import { formatDiagnosticMessage } from "./builderSharedUi";
import type { TraditionRulesConfig } from "./rules";
import type {
  TraditionDiagnostic,
  TraditionDraft,
  TraditionSelection,
  TraditionSummary,
} from "./types";

// Reuses the licensed CoreSvgSprite `#ui-link` symbol (SPEC V96).
const ANCHOR_ICON_USE =
  '<svg width="10" height="10" aria-hidden="true"><use href="#ui-link"/></svg>';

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

function renderChecklistAnchor(
  safeId: string,
  safeName: string,
  tab: string,
): string {
  return `<a href="#${safeId}" class="bcl-anchor" data-anchor-tab="${tab}" data-anchor-id="${safeId}" aria-label="View ${safeName} details" title="View entry details">${ANCHOR_ICON_USE}</a>`;
}

function selectedIdSet(refs: readonly { id: string }[]): Set<string> {
  return new Set(refs.map((ref) => ref.id));
}

export function renderGeneralDrawbacks(
  dom: BuilderDom,
  store: BuilderStore,
  draft: TraditionDraft,
): void {
  const container = dom.generalDrawbacks;
  if (!container) return;
  withPreservedFocusAndScroll(container, () => {
    const search = (dom.drawbackSearch?.value ?? "").toLowerCase();
    const generals = store.drawbacks.filter(
      (d) => d.drawbackKind === "general",
    );
    const visible = filterByText(generals, search);
    const selected = selectedIdSet(draft.drawbacks);
    container.innerHTML = visible
      .map((d) => {
        const checked = selected.has(d.id) ? "checked" : "";
        const safeId = escapeHtml(d.id);
        const safeName = escapeHtml(d.name);
        const tooltip = escapeHtml(resolveEntrySnippet(d));
        return `<div class="builder-check-item" title="${tooltip}">
            <label class="builder-check-label">
              <input type="checkbox" data-drawback="${safeId}" ${checked} />
              <span class="bcl-name">${safeName}</span>
            </label>
            ${renderChecklistAnchor(safeId, safeName, "general-drawbacks")}
            <span class="bcl-badge">${escapeHtml(d.drawbackValue)} Drawbacks</span>
          </div>`;
      })
      .join("");
  });
}

export function renderSphereDrawbacks(
  dom: BuilderDom,
  store: BuilderStore,
  draft: TraditionDraft,
): void {
  const container = dom.sphereDrawbacks;
  if (!container) return;
  withPreservedFocusAndScroll(container, () => {
    const sphereFilter = dom.sphereFilter?.value ?? "";
    const search = (dom.sphereDrawbackSearch?.value ?? "").toLowerCase();
    const sphere = store.drawbacks.filter(
      (d) => d.drawbackKind === "sphere" || d.drawbackKind === "dual-sphere",
    );
    let filtered = filterByText(sphere, search);
    if (sphereFilter) {
      filtered = filtered.filter(
        (d) =>
          d.sphere === sphereFilter || (d.spheres ?? []).includes(sphereFilter),
      );
    }
    const grouped = groupBySphere(filtered);
    const selected = selectedIdSet(draft.sphereDrawbacks);
    let html = "";
    for (const [sphereName, items] of grouped) {
      html += `<div class="bcl-group-header eyebrow">${escapeHtml(sphereName)}</div>`;
      for (const d of items) {
        const checked = selected.has(d.id) ? "checked" : "";
        const safeId = escapeHtml(d.id);
        const safeName = escapeHtml(d.name);
        const tooltip = escapeHtml(resolveEntrySnippet(d));
        html += `<div class="builder-check-item" title="${tooltip}">
            <label class="builder-check-label">
              <input type="checkbox" data-sphere-drawback="${safeId}" ${checked} />
              <span class="bcl-name">${safeName}</span>
            </label>
            ${renderChecklistAnchor(safeId, safeName, "sphere-drawbacks")}
          </div>`;
      }
    }
    container.innerHTML = html;
  });
}

export function renderBoons(
  dom: BuilderDom,
  store: BuilderStore,
  draft: TraditionDraft,
): void {
  const container = dom.boons;
  if (!container) return;
  withPreservedFocusAndScroll(container, () => {
    const search = (dom.boonSearch?.value ?? "").toLowerCase();
    const visible = filterByText(store.boons, search);
    const selected = selectedIdSet(draft.boons);
    container.innerHTML = visible
      .map((b) => {
        const checked = selected.has(b.id) ? "checked" : "";
        const safeId = escapeHtml(b.id);
        const safeName = escapeHtml(b.name);
        const tooltip = escapeHtml(resolveEntrySnippet(b));
        const slotLabel = `${escapeHtml(b.boonCost)} slot${b.boonCost !== 1 ? "s" : ""}`;
        return `<div class="builder-check-item" title="${tooltip}">
            <label class="builder-check-label">
              <input type="checkbox" data-boon="${safeId}" ${checked} />
              <span class="bcl-name">${safeName}</span>
            </label>
            ${renderChecklistAnchor(safeId, safeName, "boons")}
            <span class="bcl-badge bcl-boon">${slotLabel}</span>
          </div>`;
      })
      .join("");
  });
}

export function syncChecklistSelections(
  dom: BuilderDom,
  draft: TraditionDraft,
): void {
  const drawbackIds = selectedIdSet(draft.drawbacks);
  const sphereDrawbackIds = selectedIdSet(draft.sphereDrawbacks);
  const boonIds = selectedIdSet(draft.boons);

  dom.generalDrawbacks
    ?.querySelectorAll<HTMLInputElement>("input[data-drawback]")
    .forEach((cb) => {
      cb.checked = drawbackIds.has(cb.dataset.drawback ?? "");
    });
  dom.sphereDrawbacks
    ?.querySelectorAll<HTMLInputElement>("input[data-sphere-drawback]")
    .forEach((cb) => {
      cb.checked = sphereDrawbackIds.has(cb.dataset.sphereDrawback ?? "");
    });
  dom.boons
    ?.querySelectorAll<HTMLInputElement>("input[data-boon]")
    .forEach((cb) => {
      cb.checked = boonIds.has(cb.dataset.boon ?? "");
    });
}

export type ChecklistBucket = "drawbacks" | "sphereDrawbacks" | "boons";

function bindDelegatedBucket(
  container: HTMLElement | null,
  attr: "drawback" | "sphereDrawback" | "boon",
  bucket: ChecklistBucket,
  signal: AbortSignal,
  onToggle: (bucket: ChecklistBucket, id: string, checked: boolean) => void,
): void {
  container?.addEventListener(
    "change",
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement) || target.type !== "checkbox") {
        return;
      }
      const id = target.dataset[attr];
      if (id) onToggle(bucket, id, target.checked);
    },
    { signal },
  );
}

/** Bind one delegated `change` listener per stable checklist container. */
export function bindDelegatedChecklists(
  dom: BuilderDom,
  signal: AbortSignal,
  onToggle: (bucket: ChecklistBucket, id: string, checked: boolean) => void,
): void {
  bindDelegatedBucket(
    dom.generalDrawbacks,
    "drawback",
    "drawbacks",
    signal,
    onToggle,
  );
  bindDelegatedBucket(
    dom.sphereDrawbacks,
    "sphereDrawback",
    "sphereDrawbacks",
    signal,
    onToggle,
  );
  bindDelegatedBucket(dom.boons, "boon", "boons", signal, onToggle);
}

/** Render diagnostics using the single computed `summary` and `findSafePrerequisiteFix`. */
export function renderDiagnosticsPanel(
  dom: BuilderDom,
  summary: TraditionSummary,
  selection: TraditionSelection,
  store: BuilderStore,
  rulesConfig?: TraditionRulesConfig,
): TraditionDiagnostic[] {
  const diagEl = dom.diagnostics;
  if (!diagEl) return summary.diagnostics;
  if (summary.diagnostics.length === 0) {
    diagEl.hidden = true;
    diagEl.innerHTML = "";
    return summary.diagnostics;
  }
  diagEl.hidden = false;
  diagEl.innerHTML = summary.diagnostics
    .map((diag, index) => {
      const message = formatDiagnosticMessage(diag, store);
      const fix = findSafePrerequisiteFix(diag, selection, store, rulesConfig);
      const fixBtn = fix.safe
        ? `<button type="button" class="builder-diag-fix" data-diag-index="${index}">Fix</button>`
        : "";
      return `<div class="builder-diag builder-diag--${escapeHtml(diag.severity)}">${escapeHtml(message)} ${fixBtn}</div>`;
    })
    .join("");
  return summary.diagnostics;
}

/** Bind one delegated `click` listener on the diagnostics container. */
export function bindDelegatedDiagnostics(
  dom: BuilderDom,
  signal: AbortSignal,
  onFix: (index: number) => void,
): void {
  dom.diagnostics?.addEventListener(
    "click",
    (event) => {
      const btn = (event.target as Element | null)?.closest?.(
        "button.builder-diag-fix",
      ) as HTMLButtonElement | null;
      if (!btn || !dom.diagnostics?.contains(btn)) return;
      const rawIndex = btn.dataset.diagIndex;
      const index = rawIndex ? Number.parseInt(rawIndex, 10) : Number.NaN;
      if (Number.isInteger(index) && index >= 0) onFix(index);
    },
    { signal },
  );
}
