// @vitest-environment happy-dom

import { encodeTraditionShareToken } from "@spheres-wiki/spheres/castingTraditions/shareLink";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type BuilderStore,
  SAVED_TRADITIONS_STORAGE_KEY,
} from "../../sites/spheres/src/spheres/castingTraditions/builderHelpers";
import { initSharedTraditionPage } from "../../sites/spheres/src/spheres/castingTraditions/sharePreviewClient";

function makeStore(): BuilderStore {
  return {
    drawbacks: [
      {
        id: "somatic-casting",
        name: "Somatic Casting",
        drawbackKind: "general",
        drawbackValue: 1,
        sphere: null,
        spheres: null,
        sourceBookTitle: "Ultimate Spheres of Power",
        tags: [],
        bodyHtml: "<p>You must gesture to cast.</p>",
        bodyPlain: "You must gesture to cast.",
      },
      {
        id: "energy-focus",
        name: "Energy Focus",
        drawbackKind: "sphere",
        drawbackValue: 0,
        sphere: "destruction",
        spheres: null,
        sourceBookTitle: "Ultimate Spheres of Power",
        tags: [],
        bodyHtml: "<p>Restricted to one blast type.</p>",
        bodyPlain: "Restricted to one blast type.",
      },
    ],
    boons: [
      {
        id: "easy-focus",
        name: "Easy Focus",
        boonCost: 1,
        sourceBookTitle: "Ultimate Spheres of Power",
        tags: [],
        bodyHtml: "<p>Maintain concentration as a move action.</p>",
        bodyPlain: "Maintain concentration as a move action.",
      },
    ],
    traditions: [],
  };
}

function requireElement<T extends Element>(
  parent: ParentNode,
  selector: string,
): T {
  const el = parent.querySelector<T>(selector);
  if (!el) throw new Error(`Missing test element: ${selector}`);
  return el;
}

function mountPreviewMarkup(): HTMLElement {
  document.body.innerHTML = `
    <div
      data-shared-tradition-page
      data-builder-data-src="/power/casting-traditions/builder-data.json"
      data-base-url="/"
      data-builder-url="/power/casting-traditions/#builder"
    >
      <div data-st-loading></div>
      <div data-st-error hidden>
        <h1 data-st-error-title></h1>
        <p data-st-error-desc></p>
      </div>
      <div data-st-fetch-error hidden>
        <button type="button" data-st-retry-btn>Retry</button>
      </div>
      <article data-st-preview hidden>
        <h1 data-st-title></h1>
        <button type="button" data-st-save-btn>Save to My Traditions</button>
        <a data-st-open-builder href="/power/casting-traditions/#builder">Open in Builder</a>
        <button type="button" data-st-copy-link-btn>Copy Share Link</button>
        <div data-st-status hidden></div>
        <dl class="detail-summary" data-st-summary></dl>
        <section data-st-notes-section hidden><div data-st-notes-body></div></section>
        <div data-st-notices hidden></div>
        <div data-st-breakdown></div>
        <button type="button" data-st-export-tab="md" class="active">Markdown</button>
        <button type="button" data-st-export-tab="json">JSON</button>
        <input type="checkbox" data-st-detailed-export />
        <textarea data-st-export-output readonly></textarea>
        <button type="button" data-st-copy-export-btn>Copy Export</button>
        <button type="button" data-st-download-md-btn>Download Markdown</button>
        <button type="button" data-st-download-json-btn>Download JSON</button>
      </article>
    </div>
  `;
  return requireElement<HTMLElement>(document, "[data-shared-tradition-page]");
}

async function flushMicrotasks(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 20));
}

describe("shared casting tradition preview client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    window.history.replaceState(null, "", "/power/casting-traditions/share/");
    document.body.innerHTML = "";
  });

  it("renders decoded tradition, escapes untrusted text, switches exports, and saves to localStorage", async () => {
    const token = await encodeTraditionShareToken({
      name: "<img src=x onerror=alert(1)> Ash Order",
      notes: "Use <b>obsidian</b> foci.\n\nNo scrolls allowed.",
      cam: "wis",
      camOverride: true,
      manualGDV: 1,
      manualBoonSlots: 0,
      drawbacks: ["somatic-casting"],
      sphereDrawbacks: ["energy-focus"],
      boons: ["easy-focus"],
    });
    window.history.replaceState(
      null,
      "",
      `/power/casting-traditions/share/#${token}`,
    );

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => makeStore(),
      }),
    );

    const root = mountPreviewMarkup();
    const cleanup = initSharedTraditionPage(root);
    try {
      await flushMicrotasks();

      const preview = requireElement<HTMLElement>(root, "[data-st-preview]");
      expect(preview.hidden).toBe(false);

      const title = requireElement<HTMLElement>(root, "[data-st-title]");
      expect(title.textContent).toBe("<img src=x onerror=alert(1)> Ash Order");
      expect(title.querySelector("img")).toBeNull();

      const notesBody = requireElement<HTMLElement>(
        root,
        "[data-st-notes-body]",
      );
      expect(notesBody.querySelector("b")).toBeNull();
      expect(notesBody.querySelectorAll("p")).toHaveLength(2);

      // Valid <dl> structure: every direct child is a <div> wrapping <dt>+<dd>.
      const summary = requireElement<HTMLElement>(root, "[data-st-summary]");
      const directChildren = Array.from(summary.children);
      expect(directChildren.length).toBeGreaterThanOrEqual(5);
      for (const child of directChildren) {
        expect(child.tagName).toBe("DIV");
        expect(child.querySelector(":scope > dt")).not.toBeNull();
        expect(child.querySelector(":scope > dd")).not.toBeNull();
      }
      expect(
        summary.querySelector(
          'a[href="/power/casting-traditions/drawbacks/somatic-casting/"]',
        ),
      ).not.toBeNull();
      expect(
        summary.querySelector(
          'a[href="/power/casting-traditions/boons/easy-focus/"]',
        ),
      ).not.toBeNull();

      const openBuilder = requireElement<HTMLAnchorElement>(
        root,
        "[data-st-open-builder]",
      );
      expect(openBuilder.getAttribute("href")).toBe(
        `/power/casting-traditions/?share=${encodeURIComponent(token)}#builder`,
      );

      // Export switches cleanly between Markdown, Detailed Markdown, and JSON.
      const exportOut = requireElement<HTMLTextAreaElement>(
        root,
        "[data-st-export-output]",
      );
      expect(exportOut.value).toContain(
        "# <img src=x onerror=alert(1)> Ash Order",
      );
      expect(exportOut.value).toContain("Use <b>obsidian</b> foci.");

      const detailed = requireElement<HTMLInputElement>(
        root,
        "[data-st-detailed-export]",
      );
      detailed.checked = true;
      detailed.dispatchEvent(new Event("change"));
      expect(exportOut.value).toContain("## Drawbacks");

      const jsonTab = requireElement<HTMLButtonElement>(
        root,
        '[data-st-export-tab="json"]',
      );
      jsonTab.click();
      const parsedExport = JSON.parse(exportOut.value);
      expect(parsedExport.cam).toBe("wis");
      expect(parsedExport.camOverride).toBe(true);

      // Save to My Traditions persists once and deduplicates repeat clicks.
      const saveBtn = requireElement<HTMLButtonElement>(
        root,
        "[data-st-save-btn]",
      );
      saveBtn.click();
      expect(saveBtn.textContent).toBe("Saved!");
      const savedList = JSON.parse(
        localStorage.getItem(SAVED_TRADITIONS_STORAGE_KEY) ?? "[]",
      );
      expect(savedList).toHaveLength(1);
      expect(savedList[0].name).toBe("<img src=x onerror=alert(1)> Ash Order");
      expect(savedList[0].notes).toBe(
        "Use <b>obsidian</b> foci.\n\nNo scrolls allowed.",
      );

      saveBtn.click();
      expect(saveBtn.textContent).toBe("Already Saved");
      expect(
        JSON.parse(localStorage.getItem(SAVED_TRADITIONS_STORAGE_KEY) ?? "[]"),
      ).toHaveLength(1);
    } finally {
      cleanup();
    }
  });

  it("shows the empty error state when no share token is present", async () => {
    const root = mountPreviewMarkup();
    const cleanup = initSharedTraditionPage(root);
    try {
      await flushMicrotasks();
      expect(root.querySelector<HTMLElement>("[data-st-error]")?.hidden).toBe(
        false,
      );
      expect(root.querySelector<HTMLElement>("[data-st-preview]")?.hidden).toBe(
        true,
      );
    } finally {
      cleanup();
    }
  });
});
