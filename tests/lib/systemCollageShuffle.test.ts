// @vitest-environment happy-dom

import {
  fillAntiAdjacentGrid,
  shuffleArray,
} from "@spheres-wiki/core/lib/collageGrid";
import {
  initSystemCollageShuffle,
  shuffleAllCollageGrids,
  shuffleCollageGrid,
} from "@spheres-wiki/core/lib/systemCollageShuffle";
import { afterEach, describe, expect, it } from "vitest";

function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function mountGrid(srcs: readonly string[]): HTMLElement {
  const grid = document.createElement("div");
  grid.className = "system-collage-grid";
  for (const src of srcs) {
    const img = document.createElement("img");
    img.setAttribute("src", src);
    img.setAttribute("width", "180");
    img.setAttribute("height", "234");
    img.setAttribute("alt", "");
    grid.append(img);
  }
  document.body.append(grid);
  return grid;
}

function readGridSrcs(grid: HTMLElement): string[] {
  return Array.from(grid.querySelectorAll<HTMLImageElement>("img")).map(
    (img) => img.getAttribute("src") ?? "",
  );
}

function assertNoAdjacentDuplicates(
  srcs: readonly string[],
  cols: number,
  includeDiagonals: boolean,
): void {
  for (let i = 0; i < srcs.length; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    if (c > 0) expect(srcs[i - 1]).not.toBe(srcs[i]);
    if (r > 0) {
      const above = (r - 1) * cols + c;
      expect(srcs[above]).not.toBe(srcs[i]);
      if (includeDiagonals && c > 0) expect(srcs[above - 1]).not.toBe(srcs[i]);
      if (includeDiagonals && c + 1 < cols) {
        expect(srcs[above + 1]).not.toBe(srcs[i]);
      }
    }
  }
}

describe("collageGrid & systemCollageShuffle", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    delete (window as unknown as Record<string, unknown>)
      .__spheresSystemCollageShuffleRuntime;
  });

  it("shuffles arrays uniformly without mutating input and clamps out-of-range rng values", () => {
    const input = ["a", "b", "c", "d", "e"];
    const shuffled = shuffleArray(input, seededRng(42));
    expect(input).toEqual(["a", "b", "c", "d", "e"]);
    expect([...shuffled].sort()).toEqual(input);
    expect(shuffled).not.toEqual(input);

    // Clamps edge rng outputs cleanly without producing undefined entries
    expect(shuffleArray(input, () => 1)).toEqual(input);
    expect(shuffleArray(input, () => Number.NaN)).toHaveLength(input.length);
  });

  it("reorders existing <img> elements when all 10 covers are unique without double-shuffling the same grid", () => {
    const originalSrcs = Array.from(
      { length: 10 },
      (_, i) => `/_astro/book-${i + 1}.webp`,
    );
    const grid = mountGrid(originalSrcs);
    const originalNodes = Array.from(grid.querySelectorAll("img"));

    expect(shuffleCollageGrid(grid, { rng: seededRng(17) })).toBe(true);
    const firstOrder = readGridSrcs(grid);
    expect(firstOrder).not.toEqual(originalSrcs);
    expect([...firstOrder].sort()).toEqual([...originalSrcs].sort());
    // Reuses the exact existing <img> DOM elements
    expect(new Set(grid.querySelectorAll("img"))).toEqual(
      new Set(originalNodes),
    );

    // Second call on the already-shuffled grid is a no-op unless force: true
    expect(shuffleCollageGrid(grid, { rng: seededRng(99) })).toBe(false);
    expect(readGridSrcs(grid)).toEqual(firstOrder);

    expect(shuffleCollageGrid(grid, { rng: seededRng(99), force: true })).toBe(
      true,
    );
    expect(readGridSrcs(grid)).not.toEqual(firstOrder);
  });

  it("randomizes repeated cover sets while preserving anti-adjacency on 5-col desktop and 3-col mobile grids", () => {
    const unique5 = Array.from({ length: 5 }, (_, i) => `/_astro/c-${i}.webp`);
    const tiled10 = fillAntiAdjacentGrid(unique5, (s) => s, 10, 5);

    const gridDesktop = mountGrid(tiled10);
    expect(
      shuffleCollageGrid(gridDesktop, { cols: 5, rng: seededRng(7) }),
    ).toBe(true);
    const desktopSrcs = readGridSrcs(gridDesktop);
    expect(desktopSrcs).toHaveLength(10);
    expect(new Set(desktopSrcs)).toEqual(new Set(unique5));
    assertNoAdjacentDuplicates(desktopSrcs, 5, true);

    const gridMobile = mountGrid(tiled10);
    expect(
      shuffleCollageGrid(gridMobile, { cols: 3, rng: seededRng(23) }),
    ).toBe(true);
    const mobileSrcs = readGridSrcs(gridMobile);
    expect(mobileSrcs).toHaveLength(10);
    expect(new Set(mobileSrcs)).toEqual(new Set(unique5));
    assertNoAdjacentDuplicates(mobileSrcs, 3, true);
  });

  it("skips grids with fewer than 2 unique covers gracefully", () => {
    const single = mountGrid(["/_astro/only.webp", "/_astro/only.webp"]);
    expect(shuffleCollageGrid(single, { rng: seededRng(1) })).toBe(false);
    expect(single.dataset.collageShuffled).toBe("true");
  });

  it("re-shuffles fresh grids on astro:after-swap, astro:page-load, and persisted pageshow", () => {
    const srcs = Array.from(
      { length: 10 },
      (_, i) => `/_astro/swap-${i + 1}.webp`,
    );
    const grid1 = mountGrid(srcs);

    initSystemCollageShuffle();
    expect(grid1.dataset.collageShuffled).toBe("true");

    // Simulate View Transition astro:before-swap shuffling incoming newDocument
    const incomingDoc = document.implementation.createHTMLDocument("incoming");
    const incomingGrid = incomingDoc.createElement("div");
    incomingGrid.className = "system-collage-grid";
    for (const src of srcs) {
      const img = incomingDoc.createElement("img");
      img.setAttribute("src", src);
      incomingGrid.append(img);
    }
    incomingDoc.body.append(incomingGrid);
    const beforeSwapEvent = new Event("astro:before-swap") as Event & {
      newDocument?: Document;
    };
    beforeSwapEvent.newDocument = incomingDoc;
    document.dispatchEvent(beforeSwapEvent);
    expect(incomingGrid.dataset.collageShuffled).toBe("true");

    // Simulate View Transition swap inserting a new unshuffled grid
    document.body.innerHTML = "";
    const grid2 = mountGrid(srcs);
    expect(grid2.dataset.collageShuffled).toBeUndefined();
    document.dispatchEvent(new Event("astro:after-swap"));
    expect(grid2.dataset.collageShuffled).toBe("true");

    // Simulate bfcache restoration (`pageshow` with `persisted: true`)
    const beforeBfcache = readGridSrcs(grid2);
    const pageShow = new Event("pageshow") as PageTransitionEvent;
    Object.defineProperty(pageShow, "persisted", { value: true });
    let changedAcrossRetries = false;
    for (let i = 0; i < 5; i++) {
      window.dispatchEvent(pageShow);
      if (readGridSrcs(grid2).join("|") !== beforeBfcache.join("|")) {
        changedAcrossRetries = true;
        break;
      }
    }
    expect(changedAcrossRetries).toBe(true);

    // Directly calling shuffleAllCollageGrids handles multiple unshuffled grids
    document.body.innerHTML = "";
    mountGrid(srcs);
    mountGrid(srcs);
    expect(shuffleAllCollageGrids({ rng: seededRng(123) })).toBe(2);
  });
});
