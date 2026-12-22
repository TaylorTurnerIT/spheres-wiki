// Root-scoped DOM queries, timer scheduling, and View Transitions mount guards
// shared by the Casting Tradition Builder and Share Preview controllers.

export type Scheduler = {
  schedule: (cb: () => void, ms: number) => void;
  clear: () => void;
};

export interface BuilderDom {
  root: HTMLElement;
  name: HTMLInputElement | null;
  notes: HTMLTextAreaElement | null;
  camLock: HTMLButtonElement | null;
  camOptions: HTMLElement | null;
  loadTradition: HTMLSelectElement | null;
  gdvDisplay: HTMLElement | null;
  manualGdv: HTMLElement | null;
  drawbackSearch: HTMLInputElement | null;
  generalDrawbacks: HTMLElement | null;
  boonCurrency: HTMLElement | null;
  manualBslots: HTMLElement | null;
  boonSearch: HTMLInputElement | null;
  boons: HTMLElement | null;
  sphereFilter: HTMLSelectElement | null;
  sphereDrawbackSearch: HTMLInputElement | null;
  sphereDrawbacks: HTMLElement | null;
  saveStatus: HTMLElement | null;
  summaryName: HTMLElement | null;
  diagnostics: HTMLElement | null;
  summaryContent: HTMLElement | null;
  detailedExport: HTMLInputElement | null;
  exportOutput: HTMLTextAreaElement | null;
  saveBtn: HTMLButtonElement | null;
  copyBtn: HTMLButtonElement | null;
  resetBtn: HTMLButtonElement | null;
  shareBtn: HTMLButtonElement | null;
  previewShareBtn: HTMLButtonElement | null;
  shareStatus: HTMLElement | null;
  savedTraditions: HTMLSelectElement | null;
  deleteSaved: HTMLButtonElement | null;
  exportCatalog: HTMLButtonElement | null;
  importCatalog: HTMLButtonElement | null;
  importFile: HTMLInputElement | null;
}

function q<T extends Element>(root: HTMLElement, selector: string): T | null {
  return root.querySelector<T>(selector);
}

/** Query every builder control strictly within `root` (zero global ID lookups). */
export function queryBuilderDom(root: HTMLElement): BuilderDom {
  return {
    root,
    name: q<HTMLInputElement>(root, "[data-tb-name]"),
    notes: q<HTMLTextAreaElement>(root, "[data-tb-notes]"),
    camLock: q<HTMLButtonElement>(root, "[data-tb-cam-lock]"),
    camOptions: q<HTMLElement>(root, "[data-tb-cam-options]"),
    loadTradition: q<HTMLSelectElement>(root, "[data-tb-load-tradition]"),
    gdvDisplay: q<HTMLElement>(root, "[data-tb-gdv-display]"),
    manualGdv: q<HTMLElement>(root, "[data-tb-manual-gdv]"),
    drawbackSearch: q<HTMLInputElement>(root, "[data-tb-drawback-search]"),
    generalDrawbacks: q<HTMLElement>(root, "[data-tb-general-drawbacks]"),
    boonCurrency: q<HTMLElement>(root, "[data-tb-boon-currency]"),
    manualBslots: q<HTMLElement>(root, "[data-tb-manual-bslots]"),
    boonSearch: q<HTMLInputElement>(root, "[data-tb-boon-search]"),
    boons: q<HTMLElement>(root, "[data-tb-boons]"),
    sphereFilter: q<HTMLSelectElement>(root, "[data-tb-sphere-filter]"),
    sphereDrawbackSearch: q<HTMLInputElement>(
      root,
      "[data-tb-sphere-drawback-search]",
    ),
    sphereDrawbacks: q<HTMLElement>(root, "[data-tb-sphere-drawbacks]"),
    saveStatus: q<HTMLElement>(root, "[data-tb-save-status]"),
    summaryName: q<HTMLElement>(root, "[data-tb-summary-name]"),
    diagnostics: q<HTMLElement>(root, "[data-tb-diagnostics]"),
    summaryContent: q<HTMLElement>(root, "[data-tb-summary-content]"),
    detailedExport: q<HTMLInputElement>(root, "[data-tb-detailed-export]"),
    exportOutput: q<HTMLTextAreaElement>(root, "[data-tb-export-output]"),
    saveBtn: q<HTMLButtonElement>(root, "[data-tb-save-btn]"),
    copyBtn: q<HTMLButtonElement>(root, "[data-tb-copy-btn]"),
    resetBtn: q<HTMLButtonElement>(root, "[data-tb-reset-btn]"),
    shareBtn: q<HTMLButtonElement>(root, "[data-tb-share-btn]"),
    previewShareBtn: q<HTMLButtonElement>(root, "[data-tb-preview-share-btn]"),
    shareStatus: q<HTMLElement>(root, "[data-tb-share-status]"),
    savedTraditions: q<HTMLSelectElement>(root, "[data-tb-saved-traditions]"),
    deleteSaved: q<HTMLButtonElement>(root, "[data-tb-delete-saved]"),
    exportCatalog: q<HTMLButtonElement>(root, "[data-tb-export-catalog]"),
    importCatalog: q<HTMLButtonElement>(root, "[data-tb-import-catalog]"),
    importFile: q<HTMLInputElement>(root, "[data-tb-import-file]"),
  };
}

/** Create a timeout scheduler bound to an `AbortSignal`. */
export function createScheduler(signal: AbortSignal): Scheduler {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const clear = () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  };
  signal.addEventListener("abort", clear, { once: true });
  return {
    schedule(cb, ms) {
      if (signal.aborted) return;
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (!signal.aborted) cb();
      }, ms);
      timers.add(timer);
    },
    clear,
  };
}

export function cssEscapeSelectorValue(value: string): string {
  return typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? CSS.escape(value)
    : value.replace(/["\\]/g, "\\$&");
}

export function setSelectOptions(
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

/**
 * Prevent double-initialization of the same root element across initial load
 * and Astro View Transition `astro:page-load` events.
 */
export function createRootMountGuard(): {
  mount: (root: HTMLElement, factory: () => () => void) => boolean;
  unmount: () => void;
} {
  const mounted = new WeakMap<HTMLElement, () => void>();
  let activeRoot: HTMLElement | null = null;

  const unmount = () => {
    if (!activeRoot) return;
    const cleanup = mounted.get(activeRoot);
    mounted.delete(activeRoot);
    activeRoot = null;
    cleanup?.();
  };

  return {
    mount(root, factory) {
      if (activeRoot === root && mounted.has(root)) return false;
      unmount();
      activeRoot = root;
      const cleanup = factory();
      mounted.set(root, cleanup);
      return true;
    },
    unmount,
  };
}
