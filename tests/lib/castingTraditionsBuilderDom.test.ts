// @vitest-environment happy-dom

import {
  type BuilderStore,
  SAVED_TRADITIONS_STORAGE_KEY,
} from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import { encodeTraditionShareToken } from "@spheres-wiki/spheres/castingTraditions/shareLink";
import {
  activateTraditionBuilder,
  type BuilderStoreFilter,
  installTraditionBuilderPage,
} from "@spheres-wiki/spheres/castingTraditions/traditionBuilderClient";
import { afterEach, describe, expect, it, vi } from "vitest";

let testSeq = 0;
function nextDataUrl(): string {
  testSeq += 1;
  return `/power/casting-traditions/builder-data.json?b=${testSeq}`;
}

function req<T extends Element>(parent: ParentNode, selector: string): T {
  const el = parent.querySelector<T>(selector);
  if (!el) throw new Error(`Missing test element: ${selector}`);
  return el;
}

const PASS_THROUGH_FILTER: BuilderStoreFilter = {
  getSignature: () => "all",
  filterStore: (rawStore) => rawStore,
  subscribe: () => undefined,
};

function makeStore(): BuilderStore {
  return {
    drawbacks: [
      {
        id: "somatic-casting",
        name: "Somatic Casting",
        drawbackKind: "general",
        drawbackValue: 1,
        sourceBookTitle: "Ultimate Spheres of Power",
        bodyHtml: "<p>You must gesture to cast spells.</p>",
      },
      {
        id: "verbal-casting",
        name: "Verbal Casting",
        drawbackKind: "general",
        drawbackValue: 1,
        sourceBookTitle: "Ultimate Spheres of Power",
        bodyHtml: "<p>You must speak clearly to cast spells.</p>",
        choices: [
          {
            id: "voice-style",
            label: "Voice Style",
            min: 0,
            max: 1,
            options: [{ id: "chant", label: "Chant" }],
          },
        ],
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
    ],
    boons: [
      {
        id: "easy-focus",
        name: "Easy Focus",
        boonCost: 1,
        sourceBookTitle: "Ultimate Spheres of Power",
        bodyHtml: "<p>Maintain concentration as a move action.</p>",
        requires: { drawback: "somatic-casting" },
      },
    ],
    traditions: [
      {
        id: "preset-mage",
        name: "Preset Mage",
        traditionKind: "standard",
        cam: { mode: "choose-one", abilities: ["int", "wis"] },
        drawbacks: [
          { id: "verbal-casting", count: 2, option: "chant" },
          { id: "somatic-casting" },
        ],
        sphereDrawbacks: [{ id: "energy-focus", sphere: "destruction" }],
        boons: [{ id: "easy-focus" }],
        choiceSelections: { "voice-style": ["chant"] },
      },
    ],
  };
}

function builderInnerHtml(): string {
  const camRadios = ["str", "dex", "con", "int", "wis", "cha"]
    .map(
      (a) =>
        `<label class="cam-option"><input type="radio" name="tb-cam" value="${a}" /> ${a.toUpperCase()}</label>`,
    )
    .join("");
  return `
    <div class="builder-layout">
      <input data-tb-name type="text" />
      <textarea data-tb-notes></textarea>
      <button data-tb-cam-lock type="button"></button>
      <div data-tb-cam-options>${camRadios}</div>
      <select data-tb-load-tradition><option value="">None</option></select>
      <span data-tb-gdv-display>0 Drawbacks</span>
      <button class="builder-stepper-btn" data-stepper="gdv" data-dir="down" type="button">-</button>
      <span data-tb-manual-gdv>0</span>
      <button class="builder-stepper-btn" data-stepper="gdv" data-dir="up" type="button">+</button>
      <input data-tb-drawback-search type="search" />
      <div data-tb-general-drawbacks></div>
      <span data-tb-boon-currency>0 / 0 slots</span>
      <button class="builder-stepper-btn" data-stepper="bslots" data-dir="down" type="button">-</button>
      <span data-tb-manual-bslots>0</span>
      <button class="builder-stepper-btn" data-stepper="bslots" data-dir="up" type="button">+</button>
      <input data-tb-boon-search type="search" />
      <div data-tb-boons></div>
      <select data-tb-sphere-filter><option value="">All Spheres</option></select>
      <input data-tb-sphere-drawback-search type="search" />
      <div data-tb-sphere-drawbacks></div>
      <span data-tb-save-status>Unsaved changes</span>
      <h4 data-tb-summary-name>Unnamed Tradition</h4>
      <div data-tb-diagnostics hidden></div>
      <div data-tb-summary-content></div>
      <button type="button" class="builder-export-tab active" data-export="md">Markdown</button>
      <button type="button" class="builder-export-tab" data-export="json">JSON</button>
      <input type="checkbox" data-tb-detailed-export />
      <textarea data-tb-export-output readonly></textarea>
      <button data-tb-save-btn type="button">Save</button>
      <button data-tb-copy-btn type="button">Copy</button>
      <button data-tb-reset-btn type="button">Reset to Defaults</button>
      <button data-tb-share-btn type="button">Copy Share Link</button>
      <button data-tb-preview-share-btn type="button">Open Share Preview</button>
      <div data-tb-share-status hidden></div>
      <select data-tb-saved-traditions><option value="">— Load saved tradition —</option></select>
      <button data-tb-delete-saved type="button"></button>
      <button data-tb-export-catalog type="button">Export Catalog</button>
      <button data-tb-import-catalog type="button">Import Catalog</button>
      <input type="file" data-tb-import-file hidden />
    </div>
  `;
}

function mountBuilderMarkup(
  dataUrl = nextDataUrl(),
  hiddenPanel = false,
): HTMLElement {
  document.body.innerHTML = `
    <div class="tab-panel" ${hiddenPanel ? "hidden" : ""}>
      <div
        class="tradition-builder"
        data-builder-data-src="${dataUrl}"
        data-base-url="/"
        data-builder-manual-init="true"
      >
        ${builderInnerHtml()}
      </div>
    </div>
  `;
  return req<HTMLElement>(document, ".tradition-builder");
}

async function flush(ms = 25): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

describe("casting tradition builder client", () => {
  afterEach(() => {
    document.dispatchEvent(new Event("astro:before-swap"));
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    window.history.replaceState(null, "", "/power/casting-traditions/");
    document.body.innerHTML = "";
  });

  it("initializes once across repeated activateTraditionBuilder calls and derives tooltips without bodyPlain", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => makeStore(),
    });
    vi.stubGlobal("fetch", fetchMock);

    const root = mountBuilderMarkup();
    await Promise.all([
      activateTraditionBuilder({ storeFilter: PASS_THROUGH_FILTER }),
      activateTraditionBuilder({ storeFilter: PASS_THROUGH_FILTER }),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const item = root.querySelector<HTMLElement>(".builder-check-item");
    expect(item?.getAttribute("title")).toContain(
      "You must gesture to cast spells.",
    );
    expect(
      root
        .querySelector("[data-tb-general-drawbacks] svg use")
        ?.getAttribute("href"),
    ).toBe("#ui-link");
  });

  it("skips fetching when Builder tab panel is hidden on standalone mount", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => makeStore(),
    });
    vi.stubGlobal("fetch", fetchMock);

    mountBuilderMarkup(nextDataUrl(), true);
    installTraditionBuilderPage({ storeFilter: PASS_THROUGH_FILTER });
    document.dispatchEvent(new Event("astro:page-load"));
    await flush();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("scopes DOM lookups strictly to the active builder root (no global ID collisions)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => makeStore() }),
    );
    document.body.innerHTML = `
      <div class="tab-panel">
        <div class="tradition-builder" data-builder-data-src="${nextDataUrl()}" data-base-url="/" data-builder-manual-init="true">
          ${builderInnerHtml()}
        </div>
      </div>
      <div class="tab-panel" hidden>
        <div class="tradition-builder" id="decoy-root" data-builder-data-src="${nextDataUrl()}" data-base-url="/">
          ${builderInnerHtml()}
        </div>
      </div>
    `;
    const active = req<HTMLElement>(document, ".tradition-builder");
    const decoy = req<HTMLElement>(document, "#decoy-root");
    await activateTraditionBuilder({ storeFilter: PASS_THROUGH_FILTER });

    expect(
      active.querySelectorAll("[data-tb-general-drawbacks] .builder-check-item")
        .length,
    ).toBe(2);
    expect(
      decoy.querySelectorAll("[data-tb-general-drawbacks] .builder-check-item")
        .length,
    ).toBe(0);
  });

  it("uses parent event delegation across re-renders and runs diagnostic Fix safely", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => makeStore() }),
    );
    const root = mountBuilderMarkup();
    const generalContainer = req<HTMLElement>(
      root,
      "[data-tb-general-drawbacks]",
    );
    const addSpy = vi.spyOn(generalContainer, "addEventListener");

    await activateTraditionBuilder({ storeFilter: PASS_THROUGH_FILTER });
    expect(addSpy).toHaveBeenCalledTimes(1);

    // Filter forces checklist innerHTML rebuild; no new listeners attached.
    const search = req<HTMLInputElement>(root, "[data-tb-drawback-search]");
    search.value = "somatic";
    search.dispatchEvent(new Event("input"));
    search.value = "";
    search.dispatchEvent(new Event("input"));
    expect(addSpy).toHaveBeenCalledTimes(1);

    // Select boon without prerequisite -> diagnostic Fix adds somatic-casting.
    const boonCb = req<HTMLInputElement>(root, 'input[data-boon="easy-focus"]');
    boonCb.checked = true;
    boonCb.dispatchEvent(new Event("change", { bubbles: true }));

    const diagEl = req<HTMLElement>(root, "[data-tb-diagnostics]");
    expect(diagEl.hidden).toBe(false);
    const fixBtn = req<HTMLButtonElement>(diagEl, ".builder-diag-fix");
    fixBtn.click();

    const somaticCb = req<HTMLInputElement>(
      root,
      'input[data-drawback="somatic-casting"]',
    );
    expect(somaticCb.checked).toBe(true);
  });

  it("debounces replaceState, preserves history.state, and writes full draft to #share=", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => makeStore() }),
    );
    const initialState = { scrollY: 42, astroIndex: 3 };
    window.history.replaceState(initialState, "", "/power/casting-traditions/");
    const replaceSpy = vi.spyOn(window.history, "replaceState");

    const root = mountBuilderMarkup();
    await activateTraditionBuilder({ storeFilter: PASS_THROUGH_FILTER });
    replaceSpy.mockClear();

    vi.useFakeTimers();
    const nameInput = req<HTMLInputElement>(root, "[data-tb-name]");
    const notesInput = req<HTMLTextAreaElement>(root, "[data-tb-notes]");
    for (let i = 1; i <= 5; i += 1) {
      nameInput.value = `Order ${i}`;
      nameInput.dispatchEvent(new Event("input"));
    }
    notesInput.value = "No arcane scrolls.";
    notesInput.dispatchEvent(new Event("input"));

    expect(replaceSpy).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(350);
    vi.useRealTimers();
    await flush(15);

    expect(replaceSpy).toHaveBeenCalledTimes(1);
    expect(replaceSpy.mock.calls[0][0]).toEqual(initialState);
    expect(window.location.hash).toContain("#share=");
    expect(window.location.search).toBe("");
  });

  it("hydrates from initialLocation even after hash is overwritten, preserves EntryRef on presets, and prunes stale choices", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => makeStore() }),
    );
    const token = await encodeTraditionShareToken({
      name: "Shared Ember",
      notes: "Table rule",
      cam: "int",
      camOverride: true,
      manualGDV: 2,
      manualBoonSlots: 1,
      drawbacks: ["verbal-casting"],
      drawbackRefs: [{ id: "verbal-casting", count: 2, option: "chant" }],
      sphereDrawbacks: [],
      boons: ["easy-focus"],
      choices: { "voice-style": ["chant"] },
    });
    // Simulate TabbedContent already replacing location.hash with #builder.
    window.history.replaceState(null, "", "/power/casting-traditions/#builder");

    const root = mountBuilderMarkup();
    await activateTraditionBuilder({
      storeFilter: PASS_THROUGH_FILTER,
      initialLocation: {
        search: "",
        hash: `#share=${encodeURIComponent(token)}`,
      },
    });

    expect(req<HTMLInputElement>(root, "[data-tb-name]").value).toBe(
      "Shared Ember",
    );
    const exportOut = req<HTMLTextAreaElement>(root, "[data-tb-export-output]");
    expect(exportOut.value).toContain("Verbal Casting x2 (chant)");
    expect(exportOut.value).toContain("**GM Drawback Adjustment:** +2");
    expect(exportOut.value).toContain("**GM Boon Slots Adjustment:** +1");
    expect(exportOut.value).toContain("**CAM Override:** Yes (GM)");
    expect(req(root, "[data-tb-summary-content]").textContent).toContain(
      "Available Boon Slots: 3 (base: 2 + GM: 1)",
    );

    // Switch to preset tradition -> preserves EntryRef metadata & choices.
    const loadSel = req<HTMLSelectElement>(root, "[data-tb-load-tradition]");
    loadSel.value = "preset-mage";
    loadSel.dispatchEvent(new Event("change"));
    expect(exportOut.value).toContain("Verbal Casting x2 (chant)");

    // Deselect verbal-casting -> prunes stale voice-style choice.
    const verbalCb = req<HTMLInputElement>(
      root,
      'input[data-drawback="verbal-casting"]',
    );
    verbalCb.checked = false;
    verbalCb.dispatchEvent(new Event("change", { bubbles: true }));
    req<HTMLButtonElement>(root, '[data-export="json"]').click();
    const parsed = JSON.parse(exportOut.value);
    expect(parsed.drawbacks).toEqual([
      expect.objectContaining({ id: "somatic-casting" }),
    ]);
    expect(req(root, "[data-tb-diagnostics]").textContent ?? "").not.toContain(
      "Unknown choice",
    );
  });

  it("does not overwrite active tab hash when Builder panel is hidden during debounce", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => makeStore() }),
    );
    const root = mountBuilderMarkup();
    const panel = req<HTMLElement>(document, ".tab-panel");
    await activateTraditionBuilder({ storeFilter: PASS_THROUGH_FILTER });

    vi.useFakeTimers();
    const nameInput = req<HTMLInputElement>(root, "[data-tb-name]");
    nameInput.value = "Hidden Edit";
    nameInput.dispatchEvent(new Event("input"));

    // User switches to Boons tab before the 300ms URL debounce fires.
    panel.hidden = true;
    window.history.replaceState(null, "", "/power/casting-traditions/#boons");
    await vi.advanceTimersByTimeAsync(350);
    vi.useRealTimers();
    await flush(15);

    expect(window.location.hash).toBe("#boons");
  });

  it("keeps SaveStatus as Saved when loading a saved tradition and displays boonSlotsFromGdv with both GM overrides", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => makeStore() }),
    );
    const root = mountBuilderMarkup();
    await activateTraditionBuilder({ storeFilter: PASS_THROUGH_FILTER });

    // rawGDV=0, manualGDV=2 => boonSlotsFromGdv=1; + manualBoonSlots=1 => total 2 (base: 1 + GM: 1).
    const gdvUp = req<HTMLButtonElement>(
      root,
      '.builder-stepper-btn[data-stepper="gdv"][data-dir="up"]',
    );
    const slotsUp = req<HTMLButtonElement>(
      root,
      '.builder-stepper-btn[data-stepper="bslots"][data-dir="up"]',
    );
    gdvUp.click();
    gdvUp.click();
    slotsUp.click();
    expect(req(root, "[data-tb-summary-content]").textContent).toContain(
      "Available Boon Slots: 2 (base: 1 + GM: 1)",
    );

    req<HTMLButtonElement>(root, "[data-tb-save-btn]").click();
    expect(req(root, "[data-tb-save-status]").textContent).toBe("Saved");

    const savedSelect = req<HTMLSelectElement>(
      root,
      "[data-tb-saved-traditions]",
    );
    const savedId = savedSelect.value;
    expect(savedId).not.toBe("");
    // Flip dirty, then reload the saved record -> status must stay "Saved".
    gdvUp.click();
    expect(req(root, "[data-tb-save-status]").textContent).toBe(
      "Unsaved changes",
    );
    savedSelect.value = savedId;
    savedSelect.dispatchEvent(new Event("change"));
    expect(req(root, "[data-tb-save-status]").textContent).toBe("Saved");

    // Subsequent edit transitions back to dirty.
    gdvUp.click();
    expect(req(root, "[data-tb-save-status]").textContent).toBe(
      "Unsaved changes",
    );
  });

  it("handles GM override steppers, CAM re-lock clearing, SaveStatus, 2-step reset, and clipboard error UI", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => makeStore() }),
    );
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("blocked")) },
    });
    const origRandomUuid = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", {
      configurable: true,
      value: undefined,
    });

    const root = mountBuilderMarkup();
    try {
      await activateTraditionBuilder({ storeFilter: PASS_THROUGH_FILTER });

      // Toggle drawback -> save -> dirty on next edit.
      const somaticCb = req<HTMLInputElement>(
        root,
        'input[data-drawback="somatic-casting"]',
      );
      somaticCb.checked = true;
      somaticCb.dispatchEvent(new Event("change", { bubbles: true }));
      req<HTMLButtonElement>(root, "[data-tb-save-btn]").click();
      expect(req(root, "[data-tb-save-status]").textContent).toBe("Saved");
      expect(
        JSON.parse(localStorage.getItem(SAVED_TRADITIONS_STORAGE_KEY) ?? "[]"),
      ).toHaveLength(1);

      req<HTMLButtonElement>(
        root,
        '.builder-stepper-btn[data-stepper="gdv"][data-dir="up"]',
      ).click();
      expect(req(root, "[data-tb-save-status]").textContent).toBe(
        "Unsaved changes",
      );
      expect(req(root, "[data-tb-manual-gdv]").textContent).toBe("1");

      // Unlock CAM, pick STR, re-lock -> clears disallowed STR.
      const lockBtn = req<HTMLButtonElement>(root, "[data-tb-cam-lock]");
      lockBtn.click();
      const strRadio = req<HTMLInputElement>(
        root,
        'input[name="tb-cam"][value="str"]',
      );
      strRadio.checked = true;
      strRadio.dispatchEvent(new Event("change"));
      expect(strRadio.checked).toBe(true);
      lockBtn.click();
      expect(strRadio.checked).toBe(false);

      // Clipboard rejection never shows Copied!.
      const copyBtn = req<HTMLButtonElement>(root, "[data-tb-copy-btn]");
      copyBtn.click();
      await flush();
      expect(copyBtn.textContent).toBe("Copy failed");

      const shareBtn = req<HTMLButtonElement>(root, "[data-tb-share-btn]");
      shareBtn.click();
      await flush();
      expect(shareBtn.textContent).toBe("Copy failed");

      // 2-step reset confirmation typestate.
      const resetBtn = req<HTMLButtonElement>(root, "[data-tb-reset-btn]");
      resetBtn.click();
      expect(resetBtn.textContent).toBe("Confirm Reset?");
      expect(somaticCb.checked).toBe(true);
      resetBtn.click();
      expect(resetBtn.textContent).toBe("Reset to Defaults");
      expect(
        req<HTMLInputElement>(root, 'input[data-drawback="somatic-casting"]')
          .checked,
      ).toBe(false);
    } finally {
      Object.defineProperty(crypto, "randomUUID", {
        configurable: true,
        value: origRandomUuid,
      });
    }
  });

  it("imports backup catalogs safely (stripping prototype keys) and recovers from fetch failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({ ok: true, json: async () => makeStore() });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("confirm", vi.fn().mockReturnValue(true));

    const root = mountBuilderMarkup();
    await activateTraditionBuilder({ storeFilter: PASS_THROUGH_FILTER });
    req<HTMLButtonElement>(root, ".builder-load-error button").click();
    await flush(30);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const payload = JSON.stringify({
      schemaVersion: 1,
      traditions: [
        JSON.parse(
          '{"id":"imp-1","name":"Imported","v":1,"ts":1000,"drawbacks":["somatic-casting"],"sphereDrawbacks":[],"boons":[],"choices":{"__proto__":["bad"],"constructor":["bad"],"ok":["val"]}}',
        ),
      ],
    });
    const file = new File([payload], "backup.json", {
      type: "application/json",
    });
    const input = req<HTMLInputElement>(root, "[data-tb-import-file]");
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [file],
    });
    input.dispatchEvent(new Event("change"));
    await flush(30);

    expect(req(root, "[data-tb-save-status]").textContent).toBe("Imported");
    const saved = JSON.parse(
      localStorage.getItem(SAVED_TRADITIONS_STORAGE_KEY) ?? "[]",
    );
    expect(saved).toHaveLength(1);
    expect(Object.hasOwn(saved[0].choices, "__proto__")).toBe(false);
    expect(Object.hasOwn(saved[0].choices, "constructor")).toBe(false);
    expect(saved[0].choices.ok).toEqual(["val"]);
  });
});
