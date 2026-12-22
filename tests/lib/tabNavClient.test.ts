// @vitest-environment happy-dom

import { revealActiveTab } from "@spheres-wiki/core/lib/tabNavClient";
import { beforeEach, describe, expect, it } from "vitest";

function box(left: number, right: number): () => DOMRect {
  return () => ({ left, right }) as DOMRect;
}

/** A 320px-wide tab row with the active tab at the given position. */
function mountTabs(left: number, right: number): HTMLElement {
  document.body.innerHTML = `
    <div class="main">
      <nav class="tab-nav"><a class="tab active">Store</a></nav>
    </div>
  `;
  const nav = document.querySelector<HTMLElement>(".tab-nav") as HTMLElement;
  const tab = document.querySelector<HTMLElement>(".tab") as HTMLElement;
  nav.getBoundingClientRect = box(0, 320);
  tab.getBoundingClientRect = box(left, right);
  nav.scrollLeft = 100;
  return nav;
}

describe("revealActiveTab", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("scrolls the row until a tab past the right edge is visible", () => {
    const nav = mountTabs(400, 460);
    revealActiveTab();
    expect(nav.scrollLeft).toBe(252);
  });

  it("scrolls back for a tab past the left edge", () => {
    const nav = mountTabs(-40, 20);
    revealActiveTab();
    expect(nav.scrollLeft).toBe(48);
  });

  it("leaves a visible tab alone and tolerates pages without tabs", () => {
    const nav = mountTabs(40, 100);
    revealActiveTab();
    expect(nav.scrollLeft).toBe(100);

    document.body.innerHTML = "";
    expect(() => revealActiveTab()).not.toThrow();
  });

  it("runs after each page load on the next animation frame", async () => {
    const nav = mountTabs(400, 460);
    document.dispatchEvent(new Event("astro:page-load"));
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    expect(nav.scrollLeft).toBe(252);
  });

  it("toggles has-overflow-right based on remaining horizontal scroll", () => {
    const nav = mountTabs(40, 100);
    Object.defineProperty(nav, "clientWidth", {
      value: 320,
      configurable: true,
    });
    Object.defineProperty(nav, "scrollWidth", {
      value: 500,
      configurable: true,
    });
    nav.scrollLeft = 0;
    revealActiveTab();
    expect(nav.classList.contains("has-overflow-right")).toBe(true);

    nav.scrollLeft = 180;
    revealActiveTab();
    expect(nav.classList.contains("has-overflow-right")).toBe(false);
  });
});
