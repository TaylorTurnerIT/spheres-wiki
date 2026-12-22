// @vitest-environment happy-dom

import {
  type BuilderStore,
  SAVED_TRADITIONS_STORAGE_KEY,
} from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import { encodeTraditionShareToken } from "@spheres-wiki/spheres/castingTraditions/shareLink";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  initSharedTraditionPage,
  installSharedTraditionPage,
} from "../../sites/spheres/src/spheres/castingTraditions/sharePreviewClient";

let testSeq = 0;
function nextDataUrl(): string {
  testSeq += 1;
  return `/power/casting-traditions/builder-data.json?t=${testSeq}`;
}

function makeStore(): BuilderStore {
  return {
    drawbacks: [
      {
        id: "somatic-casting",
        name: "Somatic Casting",
        drawbackKind: "general",
        drawbackValue: 1,
        sourceBookTitle: "Ultimate Spheres of Power",
        bodyHtml: "<p>You must gesture to cast.</p>",
      },
      {
        id: "energy-focus",
        name: "Energy Focus",
        drawbackKind: "sphere",
        drawbackValue: 0,
        sphere: "destruction",
        sourceBookTitle: "Ultimate Spheres of Power",
        bodyHtml: "<p>Restricted to one blast type.</p>",
      },
      {
        id: "choice-drawback",
        name: "Choice Drawback",
        drawbackKind: "general",
        drawbackValue: 2,
        sourceBookTitle: "Ultimate Spheres of Power",
        bodyHtml: "<p>Grants a boon via choice.</p>",
        choices: [
          {
            id: "boon-pick",
            label: "Pick a Boon",
            min: 1,
            max: 1,
            options: [
              {
                id: "grant-easy-focus",
                label: "Easy Focus",
                grants: [{ id: "easy-focus", kind: "boon" }],
              },
            ],
          },
        ],
      },
    ],
    boons: [
      {
        id: "easy-focus",
        name: "Easy Focus",
        boonCost: 1,
        sourceBookTitle: "Ultimate Spheres of Power",
        bodyHtml: "<p>Maintain concentration as a move action.</p>",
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

function mountPreviewMarkup(dataUrl = nextDataUrl()): HTMLElement {
  document.body.innerHTML = `
    <div
      data-shared-tradition-page
      data-builder-data-src="${dataUrl}"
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

async function flushMicrotasks(ms = 30): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

describe("shared casting tradition preview client", () => {
  afterEach(() => {
    document.dispatchEvent(new Event("astro:before-swap"));
    vi.restoreAllMocks();
    localStorage.clear();
    window.history.replaceState(null, "", "/power/casting-traditions/share/");
    document.body.innerHTML = "";
  });

  it("renders decoded tradition (without bodyPlain), escapes untrusted text, switches exports, uses #share= builder link, and saves", async () => {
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
    // Drain happy-dom's async hashchange event fired by replaceState before mount.
    await flushMicrotasks(5);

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
        `/power/casting-traditions/#share=${encodeURIComponent(token)}`,
      );

      // Export switches cleanly between Markdown, Detailed Markdown (deriving bodyPlain), and JSON.
      const exportOut = requireElement<HTMLTextAreaElement>(
        root,
        "[data-st-export-output]",
      );
      expect(exportOut.value).toContain(
        "# <img src=x onerror=alert(1)> Ash Order",
      );
      expect(exportOut.value).toContain("Use <b>obsidian</b> foci.");
      expect(exportOut.value).toContain("**GM Drawback Adjustment:** +1");
      expect(exportOut.value).toContain("**CAM Override:** Yes (GM)");

      const detailed = requireElement<HTMLInputElement>(
        root,
        "[data-st-detailed-export]",
      );
      detailed.checked = true;
      detailed.dispatchEvent(new Event("change"));
      expect(exportOut.value).toContain("## Drawbacks");
      expect(exportOut.value).toContain("You must gesture to cast.");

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

  it("mounts once across installSharedTraditionPage + astro:page-load without double fetching", async () => {
    const token = await encodeTraditionShareToken({
      name: "Single Fetch Order",
      camOverride: false,
      manualGDV: 0,
      manualBoonSlots: 0,
      drawbacks: ["somatic-casting"],
      sphereDrawbacks: [],
      boons: [],
    });
    window.history.replaceState(
      null,
      "",
      `/power/casting-traditions/share/#${token}`,
    );
    // Drain happy-dom's async hashchange event fired by replaceState before mount.
    await flushMicrotasks(5);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => makeStore(),
    });
    vi.stubGlobal("fetch", fetchMock);

    mountPreviewMarkup();
    installSharedTraditionPage();
    document.dispatchEvent(new Event("astro:page-load"));
    document.dispatchEvent(new Event("astro:page-load"));
    await flushMicrotasks();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-st-title]")?.textContent).toBe(
      "Single Fetch Order",
    );

    // Swap tears down and remounts cleanly on a fresh root using cached store.
    document.dispatchEvent(new Event("astro:before-swap"));
    const nextRoot = mountPreviewMarkup();
    document.dispatchEvent(new Event("astro:page-load"));
    await flushMicrotasks();
    expect(
      nextRoot.querySelector("[data-st-preview]")?.hasAttribute("hidden"),
    ).toBe(false);
  });

  it("ignores stale async resolution when hashchange navigates to a newer token", async () => {
    const tokenA = await encodeTraditionShareToken({
      name: "Slow Tradition A",
      camOverride: false,
      manualGDV: 0,
      manualBoonSlots: 0,
      drawbacks: ["somatic-casting"],
      sphereDrawbacks: [],
      boons: [],
    });
    const tokenB = await encodeTraditionShareToken({
      name: "Fast Tradition B",
      camOverride: false,
      manualGDV: 0,
      manualBoonSlots: 0,
      drawbacks: ["somatic-casting"],
      sphereDrawbacks: [],
      boons: [],
    });

    const dataUrl = nextDataUrl();
    let resolveSlow!: (value: unknown) => void;
    let callCount = 0;
    const fetchMock = vi.fn().mockImplementation(() => {
      callCount += 1;
      if (callCount === 1) {
        return new Promise((resolve) => {
          resolveSlow = resolve;
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => makeStore(),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    window.history.replaceState(
      null,
      "",
      `/power/casting-traditions/share/#${tokenA}`,
    );
    const root = mountPreviewMarkup(dataUrl);
    const cleanup = initSharedTraditionPage(root);
    try {
      await flushMicrotasks(15);
      // Now navigate to token B before A finishes.
      window.history.replaceState(
        null,
        "",
        `/power/casting-traditions/share/#${tokenB}`,
      );
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      await flushMicrotasks(15);
      // Resolve slow request A now; B must stay rendered.
      resolveSlow({ ok: true, json: async () => makeStore() });
      await flushMicrotasks(25);

      expect(requireElement(root, "[data-st-title]").textContent).toBe(
        "Fast Tradition B",
      );
    } finally {
      cleanup();
    }
  });

  it("renders choice-granted boons, EntryRef metadata, GM overrides, and missing IDs consistently", async () => {
    const token = await encodeTraditionShareToken({
      name: "Choice & Meta",
      cam: "int",
      camOverride: false,
      manualGDV: 0,
      manualBoonSlots: 1,
      drawbacks: ["choice-drawback"],
      drawbackRefs: [{ id: "choice-drawback", count: 2, option: "fire" }],
      sphereDrawbacks: [],
      boons: ["unknown-boon"],
      choices: { "boon-pick": ["grant-easy-focus"] },
    });
    window.history.replaceState(
      null,
      "",
      `/power/casting-traditions/share/#${token}`,
    );
    // Drain happy-dom's async hashchange event fired by replaceState before mount.
    await flushMicrotasks(5);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => makeStore() }),
    );

    const root = mountPreviewMarkup();
    const cleanup = initSharedTraditionPage(root);
    try {
      await flushMicrotasks();
      const summaryText =
        requireElement(root, "[data-st-summary]").textContent ?? "";
      expect(summaryText).toContain("Choice Drawback ×2 (fire)");
      expect(summaryText).toContain("Easy Focus");
      expect(summaryText).toContain("GM: 1");

      const noticesText =
        requireElement(root, "[data-st-notices]").textContent ?? "";
      expect(noticesText).toContain("unknown-boon");
      expect(requireElement(root, "[data-st-breakdown]").textContent).toContain(
        "Easy Focus",
      );
    } finally {
      cleanup();
    }
  });

  it("displays boonSlotsFromGdv (not rawBoonSlots) when both manualGDV and manualBoonSlots are set", async () => {
    const token = await encodeTraditionShareToken({
      name: "Dual GM Overrides",
      camOverride: false,
      manualGDV: 2,
      manualBoonSlots: 1,
      drawbacks: [],
      sphereDrawbacks: [],
      boons: [],
    });
    window.history.replaceState(
      null,
      "",
      `/power/casting-traditions/share/#${token}`,
    );
    await flushMicrotasks(5);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => makeStore() }),
    );

    const root = mountPreviewMarkup();
    const cleanup = initSharedTraditionPage(root);
    try {
      await flushMicrotasks();
      const summaryText =
        requireElement(root, "[data-st-summary]").textContent ?? "";
      expect(summaryText).toContain("0 / 2 (base: 1 + GM: 1)");
    } finally {
      cleanup();
    }
  });

  it("shows explicit error feedback when clipboard writes fail and retries failed fetches", async () => {
    const token = await encodeTraditionShareToken({
      name: "Clipboard & Retry",
      camOverride: false,
      manualGDV: 0,
      manualBoonSlots: 0,
      drawbacks: ["somatic-casting"],
      sphereDrawbacks: [],
      boons: [],
    });
    window.history.replaceState(
      null,
      "",
      `/power/casting-traditions/share/#${token}`,
    );
    // Drain happy-dom's async hashchange event fired by replaceState before mount.
    await flushMicrotasks(5);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, json: async () => makeStore() });
    vi.stubGlobal("fetch", fetchMock);

    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });

    const root = mountPreviewMarkup();
    const cleanup = initSharedTraditionPage(root);
    try {
      await flushMicrotasks();
      expect(
        requireElement<HTMLElement>(root, "[data-st-fetch-error]").hidden,
      ).toBe(false);

      requireElement<HTMLButtonElement>(root, "[data-st-retry-btn]").click();
      await flushMicrotasks();
      expect(
        requireElement<HTMLElement>(root, "[data-st-preview]").hidden,
      ).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      const copyLinkBtn = requireElement<HTMLButtonElement>(
        root,
        "[data-st-copy-link-btn]",
      );
      copyLinkBtn.click();
      await flushMicrotasks();
      expect(copyLinkBtn.textContent).toBe("Copy failed");
      expect(requireElement(root, "[data-st-status]").textContent).toContain(
        "Could not copy automatically",
      );

      const copyExportBtn = requireElement<HTMLButtonElement>(
        root,
        "[data-st-copy-export-btn]",
      );
      copyExportBtn.click();
      await flushMicrotasks();
      expect(copyExportBtn.textContent).toBe("Copy failed");
    } finally {
      cleanup();
    }
  });
});
