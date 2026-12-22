import { fillAntiAdjacentGrid, shuffleArray } from "./collageGrid";

const COLLAGE_GRID_SELECTOR = ".system-collage-grid";
const MOBILE_MEDIA_QUERY = "(max-width: 768px)";
const RUNTIME_KEY = "__spheresSystemCollageShuffleRuntime";

interface CoverDescriptor {
  src: string;
  width: string | null;
  height: string | null;
}

interface ShuffleCollageOptions {
  cols?: number;
  rng?: () => number;
  force?: boolean;
  root?: ParentNode;
}

function detectGridColumns(): number {
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function"
  ) {
    return window.matchMedia(MOBILE_MEDIA_QUERY).matches ? 3 : 5;
  }
  return 5;
}

function extractUniqueCovers(
  images: readonly HTMLImageElement[],
): CoverDescriptor[] {
  const unique: CoverDescriptor[] = [];
  const seen = new Set<string>();
  for (const img of images) {
    const src = img.getAttribute("src") ?? "";
    if (!src || seen.has(src)) continue;
    seen.add(src);
    unique.push({
      src,
      width: img.getAttribute("width"),
      height: img.getAttribute("height"),
    });
  }
  return unique;
}

function applyCoverDescriptor(
  img: HTMLImageElement,
  cover: CoverDescriptor,
): void {
  if (img.getAttribute("src") !== cover.src) {
    img.setAttribute("src", cover.src);
  }
  if (cover.width !== null) img.setAttribute("width", cover.width);
  else img.removeAttribute("width");
  if (cover.height !== null) img.setAttribute("height", cover.height);
  else img.removeAttribute("height");
}

/**
 * Randomize the visual order of book covers inside one `.system-collage-grid`.
 * Reorders existing `<img>` nodes directly when all covers are unique, or
 * re-tiles shuffled unique covers with anti-adjacency when duplicates exist.
 */
export function shuffleCollageGrid(
  grid: HTMLElement,
  options: ShuffleCollageOptions = {},
): boolean {
  if (!options.force && grid.dataset.collageShuffled === "true") {
    return false;
  }

  const images = Array.from(grid.children).filter(
    (child): child is HTMLImageElement => child.tagName === "IMG",
  );
  if (images.length < 2) {
    grid.dataset.collageShuffled = "true";
    return false;
  }

  const uniqueCovers = extractUniqueCovers(images);
  if (uniqueCovers.length < 2) {
    grid.dataset.collageShuffled = "true";
    return false;
  }

  const rng = options.rng ?? Math.random;
  if (uniqueCovers.length === images.length) {
    const ordered = shuffleArray(images, rng);
    grid.append(...ordered);
  } else {
    const cols = options.cols ?? detectGridColumns();
    const shuffledUnique = shuffleArray(uniqueCovers, rng);
    const arranged = fillAntiAdjacentGrid(
      shuffledUnique,
      (cover) => cover.src,
      images.length,
      cols,
    );
    for (let i = 0; i < images.length; i++) {
      applyCoverDescriptor(images[i], arranged[i]);
    }
  }

  grid.dataset.collageShuffled = "true";
  return true;
}

/** Shuffle every `.system-collage-grid` currently in `options.root` (defaults to `document`). */
export function shuffleAllCollageGrids(
  options: ShuffleCollageOptions = {},
): number {
  const root =
    options.root ?? (typeof document !== "undefined" ? document : undefined);
  if (!root) return 0;
  let shuffled = 0;
  for (const grid of root.querySelectorAll<HTMLElement>(
    COLLAGE_GRID_SELECTOR,
  )) {
    if (shuffleCollageGrid(grid, options)) shuffled += 1;
  }
  return shuffled;
}

/**
 * Bind singleton View Transition and bfcache listeners so each visit to a
 * system landing page displays its book cover collage in a fresh random order
 * before the browser paints or captures the View Transition snapshot.
 */
export function initSystemCollageShuffle(): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  const hasClientRouter =
    document.querySelector('meta[name="astro-view-transitions-enabled"]') !==
    null;
  if (!hasClientRouter) {
    shuffleAllCollageGrids();
  }

  const win = window as unknown as Record<string, unknown>;
  if (win[RUNTIME_KEY]) return;
  win[RUNTIME_KEY] = true;

  document.addEventListener("astro:before-swap", (event) => {
    const newDocument = (event as Event & { newDocument?: Document })
      .newDocument;
    if (newDocument) {
      shuffleAllCollageGrids({ root: newDocument });
    }
  });
  document.addEventListener("astro:after-swap", () => {
    shuffleAllCollageGrids();
  });
  document.addEventListener("astro:page-load", () => {
    shuffleAllCollageGrids();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      shuffleAllCollageGrids({ force: true });
    }
  });
}
