/**
 * Unified global `/` and `Cmd/Ctrl+K` search shortcut router and printable
 * type-to-search handler with `AbortSignal` cleanup for View Transitions.
 */

function isEditableElement(el: EventTarget | Element | null): boolean {
  if (!el || typeof HTMLElement === "undefined") return false;
  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  ) {
    return true;
  }
  return el instanceof HTMLElement && el.isContentEditable;
}

function isPlainSlashKey(event: KeyboardEvent): boolean {
  return event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey;
}

function isSearchPaletteShortcut(event: KeyboardEvent): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  );
}

function isPrintableSearchKey(event: KeyboardEvent): boolean {
  return (
    event.key.length === 1 &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.isComposing &&
    event.key !== " " &&
    event.key !== "/"
  );
}

function isModalOpen(): boolean {
  return (
    typeof document !== "undefined" &&
    document.querySelector('[aria-modal="true"]') !== null
  );
}

function isEditableBlocked(event: KeyboardEvent): boolean {
  return (
    isEditableElement(event.target) ||
    isEditableElement(
      typeof document !== "undefined" ? document.activeElement : null,
    )
  );
}

interface GlobalSearchShortcutOptions {
  signal: AbortSignal;
  getTargetInput: () => HTMLInputElement | null;
  allowPalette?: boolean;
  stopPropagation?: boolean;
  target?: EventTarget;
  onFocus?: (input: HTMLInputElement, kind: "slash" | "palette") => void;
}

/** Bind global `/` (and optional `Cmd/Ctrl+K`) shortcut focusing the resolved input. */
export function bindGlobalSearchShortcut(
  options: GlobalSearchShortcutOptions,
): void {
  const listenTarget =
    options.target ?? (typeof window !== "undefined" ? window : null);
  if (!listenTarget) return;

  const allowPalette = options.allowPalette !== false;

  listenTarget.addEventListener(
    "keydown",
    (rawEvent) => {
      const event = rawEvent as KeyboardEvent;
      if (event.defaultPrevented || isModalOpen()) return;

      const isSlash = isPlainSlashKey(event) && !isEditableBlocked(event);
      const isPalette = allowPalette && isSearchPaletteShortcut(event);
      if (!isSlash && !isPalette) return;

      const targetInput = options.getTargetInput();
      if (!targetInput) return;

      event.preventDefault();
      if (options.stopPropagation) event.stopPropagation();
      targetInput.focus();
      targetInput.select();
      options.onFocus?.(targetInput, isSlash ? "slash" : "palette");
    },
    { signal: options.signal },
  );
}

interface TypeToSearchOptions {
  signal: AbortSignal;
  getTargetInput: () => HTMLInputElement | null;
  target?: EventTarget;
}

/** Bind printable character type-to-search focusing and appending into the active input. */
export function bindTypeToSearch(options: TypeToSearchOptions): void {
  const listenTarget =
    options.target ?? (typeof window !== "undefined" ? window : null);
  if (!listenTarget) return;

  listenTarget.addEventListener(
    "keydown",
    (rawEvent) => {
      const event = rawEvent as KeyboardEvent;
      if (
        event.defaultPrevented ||
        isModalOpen() ||
        !isPrintableSearchKey(event) ||
        isEditableBlocked(event)
      ) {
        return;
      }
      const targetInput = options.getTargetInput();
      if (!targetInput) return;

      event.preventDefault();
      targetInput.focus();
      const nextValue = targetInput.value + event.key;
      targetInput.value = nextValue;
      targetInput.setSelectionRange?.(nextValue.length, nextValue.length);
      targetInput.dispatchEvent(new Event("input", { bubbles: true }));
    },
    { signal: options.signal },
  );
}
