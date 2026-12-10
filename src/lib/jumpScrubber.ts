/**
 * Touch-and-drag scrubbing for the vertical A–Z index rail. Owns the pointer
 * gesture, the loupe, and the active-letter highlight. The caller decides what
 * a letter means through `onLetter`.
 */
import { pickScrubLetter, type ScrubItem } from "@/lib/browseFilter";

/** Must match the breakpoint where `BrowseTable.astro` turns the rail upright. */
const RAIL_QUERY = "(max-width: 768px)";
/** Half the loupe height, so the loupe stays inside the rail's ends. */
const LOUPE_HALF = 22;

export interface JumpScrubberOptions {
  rail: HTMLElement;
  loupe: HTMLElement;
  /** Aborting removes every listener (SPEC V77). */
  signal: AbortSignal;
  /** Runs on touch-down and each time the letter under the pointer changes. */
  onLetter: (letter: string) => void;
}

export interface JumpScrubber {
  /** True for the click the browser sends after a gesture already handled. */
  swallowsClick(event: MouseEvent): boolean;
}

interface Scrub extends JumpScrubberOptions {
  pointerId: number | null;
  letter: string | null;
  swallowClick: boolean;
}

function railButtons(rail: HTMLElement): HTMLButtonElement[] {
  return Array.from(
    rail.querySelectorAll<HTMLButtonElement>("[data-letter-jump]"),
  );
}

function railItems(rail: HTMLElement): ScrubItem[] {
  return railButtons(rail).map((button) => {
    const { top, bottom } = button.getBoundingClientRect();
    const letter = button.dataset.letterJump ?? "";
    return { letter, top, bottom, disabled: button.disabled };
  });
}

function markActive(rail: HTMLElement, letter: string | null): void {
  for (const button of railButtons(rail)) {
    if (button.dataset.letterJump === letter) button.dataset.active = "true";
    else delete button.dataset.active;
  }
}

function placeLoupe(scrub: Scrub, clientY: number): void {
  const { top, bottom } = scrub.rail.getBoundingClientRect();
  const y = Math.min(Math.max(clientY, top + LOUPE_HALF), bottom - LOUPE_HALF);
  scrub.loupe.style.setProperty("--loupe-y", `${y}px`);
}

function showLetter(scrub: Scrub, letter: string): void {
  if (letter === scrub.letter) return;
  scrub.letter = letter;
  scrub.loupe.textContent = letter;
  markActive(scrub.rail, letter);
  scrub.onLetter(letter);
}

function track(scrub: Scrub, clientY: number): void {
  const letter = pickScrubLetter(clientY, railItems(scrub.rail));
  if (!letter) return;
  placeLoupe(scrub, clientY);
  scrub.loupe.hidden = false;
  showLetter(scrub, letter);
}

function startsScrub(event: PointerEvent): boolean {
  return (
    event.isPrimary &&
    event.button === 0 &&
    window.matchMedia(RAIL_QUERY).matches
  );
}

/** Capture keeps the drag alive when the thumb drifts off the narrow rail. */
function capturePointer(rail: HTMLElement, pointerId: number): void {
  try {
    rail.setPointerCapture?.(pointerId);
  } catch {
    // The pointer is already gone. The scrub still works without capture.
  }
}

function start(scrub: Scrub, event: PointerEvent): void {
  scrub.swallowClick = false;
  if (!startsScrub(event)) return;
  // Stops text selection and keeps focus where it is during the drag.
  event.preventDefault();
  scrub.pointerId = event.pointerId;
  capturePointer(scrub.rail, event.pointerId);
  track(scrub, event.clientY);
}

function move(scrub: Scrub, event: PointerEvent): void {
  if (event.pointerId === scrub.pointerId) track(scrub, event.clientY);
}

function end(scrub: Scrub, event: PointerEvent): void {
  if (event.pointerId !== scrub.pointerId) return;
  scrub.pointerId = null;
  scrub.letter = null;
  scrub.swallowClick = true;
  scrub.loupe.hidden = true;
  markActive(scrub.rail, null);
}

export function bindJumpScrubber(options: JumpScrubberOptions): JumpScrubber {
  const scrub: Scrub = {
    ...options,
    pointerId: null,
    letter: null,
    swallowClick: false,
  };
  const { rail, signal } = options;
  rail.addEventListener("pointerdown", (e) => start(scrub, e), { signal });
  rail.addEventListener("pointermove", (e) => move(scrub, e), { signal });
  // On window, so a release off the rail still ends a drag without capture.
  window.addEventListener("pointerup", (e) => end(scrub, e), { signal });
  window.addEventListener("pointercancel", (e) => end(scrub, e), { signal });
  return {
    swallowsClick(event) {
      // Keyboard and assistive-technology clicks have no click count.
      const swallow = scrub.swallowClick && event.detail > 0;
      scrub.swallowClick = false;
      return swallow;
    },
  };
}
