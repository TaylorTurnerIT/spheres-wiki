/**
 * Unified global `/` and `Cmd/Ctrl+K` search shortcut router with
 * `AbortSignal` cleanup for View Transitions.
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

/** Return true when a modal dialog (`aria-modal="true"`) is currently open. */
export function isModalOpen(): boolean {
  return (
    typeof document !== "undefined" &&
    document.querySelector('[aria-modal="true"]') !== null
  );
}

/** Return true when keyboard focus or event target is inside an editable element. */
export function isEditableBlocked(event: KeyboardEvent): boolean {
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
