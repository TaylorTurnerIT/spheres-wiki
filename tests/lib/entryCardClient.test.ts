// @vitest-environment happy-dom

import {
  extractCardCopyText,
  flashCopyButton,
  isCollapsibleCardOpen,
  resolveCollapsibleToggleTarget,
  setCollapsibleCardOpen,
} from "@spheres-wiki/core/lib/entryCardClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("entryCardClient", () => {
  it("toggles collapsible cards and details elements cleanly", () => {
    document.body.innerHTML = `
      <div class="entry-card-block entry-card--collapsible" data-open="false">
        <div class="entry-card-summary">
          <a class="talent-name" href="/x/">Sample</a>
          <button type="button" class="entry-card-toggle" aria-expanded="false"></button>
        </div>
        <div class="entry-card-body" hidden="until-found"></div>
      </div>
    `;
    const card = document.querySelector(
      ".entry-card--collapsible",
    ) as HTMLElement;
    const summary = card.querySelector(".entry-card-summary") as HTMLElement;
    const link = card.querySelector("a.talent-name") as HTMLElement;
    const toggle = card.querySelector(
      ".entry-card-toggle",
    ) as HTMLButtonElement;
    const body = card.querySelector(".entry-card-body") as HTMLElement;

    expect(isCollapsibleCardOpen(card)).toBe(false);
    expect(resolveCollapsibleToggleTarget(link)).toBeNull();
    expect(resolveCollapsibleToggleTarget(summary)).toEqual({
      card,
      nextOpen: true,
    });

    setCollapsibleCardOpen(card, true);
    expect(isCollapsibleCardOpen(card)).toBe(true);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(body.hasAttribute("hidden")).toBe(false);

    setCollapsibleCardOpen(card, false);
    expect(isCollapsibleCardOpen(card)).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(body.getAttribute("hidden")).toBe("until-found");

    const details = document.createElement("details");
    expect(isCollapsibleCardOpen(details)).toBe(false);
    setCollapsibleCardOpen(details, true);
    expect(isCollapsibleCardOpen(details)).toBe(true);
  });

  it("extracts formatted plain text from entry cards", () => {
    const card = document.createElement("div");
    card.innerHTML = `
      <span class="talent-name">Aberrant Body</span>
      <span class="talent-source">Ultimate Spheres of Power</span>
      <div class="entry-description">
        <p>Acid spit and many eyes.</p>
        <ul><li>Cannot be flanked.</li></ul>
      </div>
    `;
    expect(extractCardCopyText(card)).toBe(
      "Aberrant Body (Ultimate Spheres of Power)\n\nAcid spit and many eyes.\n\n- Cannot be flanked.",
    );
  });

  it("restores original label/icon/aria on rapid double-click", () => {
    document.body.innerHTML = `
      <button type="button" class="entry-copy-btn" aria-label="Copy link to Test">
        <svg><use href="#ui-link"></use></svg>
        <span class="entry-copy-label">Copy link</span>
      </button>
    `;
    const btn = document.querySelector("button") as HTMLButtonElement;
    const label = btn.querySelector(".entry-copy-label") as HTMLElement;
    const use = btn.querySelector("use") as SVGUseElement;

    flashCopyButton(btn, { copiedAria: "Link copied", durationMs: 1600 });
    expect(btn.dataset.copied).toBe("true");
    expect(label.textContent).toBe("Copied");
    expect(use.getAttribute("href")).toBe("#ui-check");
    expect(btn.getAttribute("aria-label")).toBe("Link copied");

    // Double-click mid-flash must NOT lock label/icon to "Copied" / "#ui-check".
    vi.advanceTimersByTime(800);
    flashCopyButton(btn, { copiedAria: "Link copied", durationMs: 1600 });

    vi.advanceTimersByTime(900);
    expect(btn.dataset.copied).toBe("true");

    vi.advanceTimersByTime(700);
    expect(btn.dataset.copied).toBeUndefined();
    expect(label.textContent).toBe("Copy link");
    expect(use.getAttribute("href")).toBe("#ui-link");
    expect(btn.getAttribute("aria-label")).toBe("Copy link to Test");
  });
});
