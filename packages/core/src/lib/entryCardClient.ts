/**
 * Shared collapsible EntryCard toggle, plain-text extraction, and copy-button
 * feedback controller. Fixes rapid double-click lock by preserving each
 * button's original label, icon, and aria-label in a WeakMap.
 */

const INTERACTIVE_NON_TOGGLE_SELECTOR =
  "a, button:not(.entry-card-toggle), input, select, textarea, summary, label";

interface ActiveCopyFlash {
  timerId: ReturnType<typeof setTimeout>;
  origLabel: string;
  origHref: string;
  origAria: string | null;
}

const activeCopyFlashes = new WeakMap<HTMLButtonElement, ActiveCopyFlash>();

function findDirectCardChild(
  card: HTMLElement,
  className: string,
): HTMLElement | null {
  for (const child of Array.from(card.children)) {
    if (child instanceof HTMLElement && child.classList.contains(className)) {
      return child;
    }
  }
  return null;
}

/** Return whether a collapsible EntryCard or `<details>` element is open. */
export function isCollapsibleCardOpen(card: HTMLElement): boolean {
  if (card instanceof HTMLDetailsElement) return card.open;
  return card.dataset.open !== "false";
}

/** Toggle open/closed DOM state and ARIA attributes on a collapsible EntryCard. */
export function setCollapsibleCardOpen(card: HTMLElement, open: boolean): void {
  if (card instanceof HTMLDetailsElement) {
    card.open = open;
    return;
  }
  card.dataset.open = String(open);
  const summary = findDirectCardChild(card, "entry-card-summary");
  const toggle =
    summary?.querySelector<HTMLButtonElement>(".entry-card-toggle") ??
    card.querySelector<HTMLButtonElement>(".entry-card-toggle");
  toggle?.setAttribute("aria-expanded", String(open));
  const body = findDirectCardChild(card, "entry-card-body");
  if (!body) return;
  if (open) body.removeAttribute("hidden");
  else body.setAttribute("hidden", "until-found");
}

/** Resolve a click target inside a collapsible EntryCard to a toggle action. */
export function resolveCollapsibleToggleTarget(
  target: HTMLElement,
): { card: HTMLElement; nextOpen: boolean } | null {
  if (target.closest(INTERACTIVE_NON_TOGGLE_SELECTOR)) return null;

  const toggleOrSummary = target.closest<HTMLElement>(
    ".entry-card-toggle, .entry-card-summary, .entry-card-preview",
  );
  if (toggleOrSummary) {
    const card = toggleOrSummary.closest<HTMLElement>(
      ".entry-card--collapsible",
    );
    if (card) return { card, nextOpen: !isCollapsibleCardOpen(card) };
    return null;
  }

  if (
    target.classList.contains("entry-card--collapsible") &&
    !isCollapsibleCardOpen(target)
  ) {
    return { card: target, nextOpen: true };
  }
  return null;
}

function collapseSpaces(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function formatTableBlock(table: Element): string {
  const rows = Array.from(table.querySelectorAll("tr"));
  return rows
    .map((row) =>
      Array.from(row.querySelectorAll("th, td"))
        .map((cell) => collapseSpaces(cell.textContent ?? ""))
        .join(" | "),
    )
    .filter(Boolean)
    .join("\n");
}

function formatProseBlock(el: Element): string {
  const tag = el.tagName;
  if (tag === "UL" || tag === "OL") {
    return Array.from(el.children)
      .filter((child) => child.tagName === "LI")
      .map((li) => `- ${collapseSpaces(li.textContent ?? "")}`)
      .filter((line) => line.length > 2)
      .join("\n");
  }
  if (tag === "TABLE") return formatTableBlock(el);
  return collapseSpaces(el.textContent ?? "");
}

/** Extract clean plain text (title, source, rules body) from an EntryCard. */
export function extractCardCopyText(card: HTMLElement): string {
  const title = collapseSpaces(
    card.querySelector(".talent-name")?.textContent ?? "",
  );
  const source = collapseSpaces(
    card.querySelector(".talent-source")?.textContent ?? "",
  );
  const header = title && source ? `${title} (${source})` : title;
  const desc = card.querySelector(".entry-description");
  const blocks = desc
    ? Array.from(desc.children).map(formatProseBlock).filter(Boolean)
    : [];
  const body =
    blocks.length > 0
      ? blocks.join("\n\n")
      : collapseSpaces(desc?.textContent ?? "");
  return [header, body].filter(Boolean).join("\n\n");
}

interface FlashCopyButtonOptions {
  defaultIcon?: string;
  defaultLabel?: string;
  defaultAria?: string;
  copiedLabel?: string;
  copiedAria?: string;
  durationMs?: number;
}

/**
 * Show temporary "Copied" feedback on a copy button while safely resetting
 * prior timers and preserving the original icon, label, and aria-label.
 */
export function flashCopyButton(
  btn: HTMLButtonElement,
  options: FlashCopyButtonOptions = {},
): void {
  const label = btn.querySelector<HTMLElement>(".entry-copy-label");
  const use = btn.querySelector<SVGUseElement>("use");
  const existing = activeCopyFlashes.get(btn);
  const origLabel =
    existing?.origLabel ?? options.defaultLabel ?? label?.textContent ?? "";
  const origHref =
    existing?.origHref ??
    options.defaultIcon ??
    use?.getAttribute("href") ??
    "";
  const origAria =
    existing?.origAria ?? options.defaultAria ?? btn.getAttribute("aria-label");

  if (existing) {
    clearTimeout(existing.timerId);
  }

  btn.dataset.copied = "true";
  if (label) label.textContent = options.copiedLabel ?? "Copied";
  if (use) use.setAttribute("href", "#ui-check");
  if (options.copiedAria) {
    btn.setAttribute("aria-label", options.copiedAria);
  }

  const timerId = setTimeout(() => {
    activeCopyFlashes.delete(btn);
    delete btn.dataset.copied;
    if (label && origLabel) label.textContent = origLabel;
    if (use && origHref) use.setAttribute("href", origHref);
    if (origAria !== null) btn.setAttribute("aria-label", origAria);
    else btn.removeAttribute("aria-label");
  }, options.durationMs ?? 1600);

  activeCopyFlashes.set(btn, {
    timerId,
    origLabel,
    origHref,
    origAria,
  });
}
