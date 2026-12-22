/**
 * Declarative instant client-side table filter for Akashic catalog tables.
 * Re-binds on `astro:page-load` (SPEC V25) and syncs URL query parameters.
 */

function rowMatchesFilter(
  row: HTMLTableRowElement,
  searchTerm: string,
  selectFilters: ReadonlyArray<{ key: string; value: string }>,
): boolean {
  if (searchTerm) {
    const haystack = (
      row.dataset.search ??
      row.textContent ??
      ""
    ).toLowerCase();
    if (!haystack.includes(searchTerm)) return false;
  }
  for (const { key, value } of selectFilters) {
    if (!value) continue;
    const raw = (row.dataset[key] ?? "").toLowerCase();
    const tokens = raw.split("|").filter(Boolean);
    if (!tokens.includes(value.toLowerCase())) return false;
  }
  return true;
}

function initFilterRoot(root: HTMLElement, signal: AbortSignal): void {
  const searchInput = root.querySelector<HTMLInputElement>("[data-ak-search]");
  const selects = [
    ...root.querySelectorAll<HTMLSelectElement>("[data-ak-filter]"),
  ];
  const resetBtn = root.querySelector<HTMLButtonElement>("[data-ak-reset]");
  const countEl = root.querySelector<HTMLElement>("[data-ak-count]");
  const emptyEl = root.querySelector<HTMLElement>("[data-ak-empty]");
  const rows = [...root.querySelectorAll<HTMLTableRowElement>("[data-ak-row]")];
  const noun = root.dataset.akNoun ?? "entries";

  const applyParamsFromUrl = () => {
    const params = new URLSearchParams(window.location.search);
    if (searchInput && params.has("q")) {
      searchInput.value = params.get("q") ?? "";
    }
    for (const sel of selects) {
      const key = sel.dataset.akFilter ?? "";
      const paramVal = params.get(key);
      if (paramVal) {
        const optionExists = [...sel.options].some((o) => o.value === paramVal);
        if (optionExists) sel.value = paramVal;
      }
    }
  };

  const applyFilters = () => {
    const term = (searchInput?.value ?? "").trim().toLowerCase();
    const active = selects.map((sel) => ({
      key: sel.dataset.akFilter ?? "",
      value: sel.value,
    }));
    let shown = 0;
    for (const row of rows) {
      const match = rowMatchesFilter(row, term, active);
      row.hidden = !match;
      if (match) shown += 1;
    }
    if (countEl) {
      countEl.textContent =
        shown === rows.length
          ? `Showing all ${rows.length} ${noun}`
          : `Showing ${shown} of ${rows.length} ${noun}`;
    }
    if (emptyEl) {
      emptyEl.hidden = shown > 0;
    }
  };

  applyParamsFromUrl();
  applyFilters();

  searchInput?.addEventListener("input", applyFilters, { signal });
  for (const sel of selects) {
    sel.addEventListener("change", applyFilters, { signal });
  }
  resetBtn?.addEventListener(
    "click",
    () => {
      if (searchInput) searchInput.value = "";
      for (const sel of selects) sel.value = "";
      applyFilters();
    },
    { signal },
  );
}

let activeController: AbortController | null = null;

function mountAkashicFilters(): void {
  activeController?.abort();
  activeController = new AbortController();
  const roots = document.querySelectorAll<HTMLElement>("[data-ak-filter-root]");
  for (const root of roots) {
    initFilterRoot(root, activeController.signal);
  }
}

document.addEventListener("astro:before-swap", () => {
  activeController?.abort();
  activeController = null;
});
document.addEventListener("astro:page-load", mountAkashicFilters);
