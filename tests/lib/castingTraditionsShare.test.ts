import {
  type BuilderStore,
  SAVED_TRADITIONS_STORAGE_KEY,
  sanitizeSavedTraditionRecord,
} from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import {
  exportTraditionJson,
  exportTraditionMarkdown,
} from "@spheres-wiki/spheres/castingTraditions/export";
import {
  buildBuilderShareUrl,
  buildTraditionShareUrl,
  decodeLegacyUrlParams,
  decodeTraditionShareToken,
  draftToSharePayload,
  encodeTraditionShareToken,
  extractShareTokenFromLocation,
  isSameSavedTraditionContent,
  type SharedTraditionPayload,
  sharedTraditionToDraft,
  sharedTraditionToSavedRecord,
  sharedTraditionToSelection,
} from "@spheres-wiki/spheres/castingTraditions/shareLink";
import type { TraditionDraft } from "@spheres-wiki/spheres/castingTraditions/types";
import { describe, expect, it, vi } from "vitest";
import {
  buildSharedTraditionModel,
  saveSharedTraditionToStorage,
} from "../../sites/spheres/src/spheres/castingTraditions/sharePreviewClient";
import { buildDefaultPreferences } from "../../sites/spheres/src/spheres/lib/contentPreferences";

function makeMemoryStorage(): Pick<Storage, "getItem" | "setItem"> & {
  data: Map<string, string>;
} {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

function makeTestStore(): BuilderStore {
  return {
    drawbacks: [
      {
        id: "somatic-casting",
        name: "Somatic Casting",
        drawbackKind: "general",
        drawbackValue: 1,
        sourceBookTitle: "Ultimate Spheres of Power",
        tags: [],
        bodyHtml: "<p>You must gesture to cast.</p>",
        bodyPlain: "You must gesture to cast.",
      },
      {
        id: "verbal-casting",
        name: "Verbal Casting",
        drawbackKind: "general",
        drawbackValue: 1,
        sourceBookTitle: "Ultimate Spheres of Power",
        tags: [],
        bodyHtml: "<p>You must speak to cast.</p>",
        bodyPlain: "You must speak to cast.",
      },
      {
        id: "focus-casting-orig",
        name: "Focus Casting (Original)",
        drawbackKind: "general",
        drawbackValue: 1,
        sourceBookTitle: "Spheres of Power",
        provenance: "edition:original",
        tags: [],
        bodyHtml: "<p>Requires a focus.</p>",
        bodyPlain: "Requires a focus.",
      },
      {
        id: "energy-focus",
        name: "Energy Focus",
        drawbackKind: "sphere",
        drawbackValue: 0,
        sphere: "destruction",
        sourceBookTitle: "Ultimate Spheres of Power",
        tags: [],
        bodyHtml: "<p>You are limited to one blast type.</p>",
        bodyPlain: "You are limited to one blast type.",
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
    traditions: [
      {
        id: "traditional-magic",
        name: "Traditional Magic",
        traditionKind: "standard",
        cam: { mode: "choose-one", abilities: ["int", "wis", "cha"] },
        drawbacks: [{ id: "somatic-casting" }, { id: "verbal-casting" }],
        sphereDrawbacks: [],
        boons: [{ id: "easy-focus" }],
      },
    ],
  };
}

describe("casting traditions share link codec", () => {
  it("round-trips a full custom tradition with compact URL-safe compression", async () => {
    const payload: SharedTraditionPayload = {
      name: "Order of the Pale Flame",
      notes:
        "Initiates of the Ash Citadel swear to carry an obsidian brazier.\n\nGM approval required outside the northern wastes.",
      cam: "wis",
      camOverride: true,
      manualGDV: 2,
      manualBoonSlots: 1,
      traditionId: "traditional-magic",
      choices: { "energy-focus": ["fire"] },
      drawbacks: ["somatic-casting", "verbal-casting", "focus-casting"],
      sphereDrawbacks: ["energy-focus"],
      boons: ["easy-focus", "overcharge"],
    };

    const token = await encodeTraditionShareToken(payload);
    expect(token).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    // Compressed token must be meaningfully shorter than plain JSON base64url.
    const rawJsonLength = JSON.stringify(payload).length;
    expect(token.length).toBeLessThan(rawJsonLength);

    const decoded = await decodeTraditionShareToken(token);
    expect(decoded).toEqual(payload);
  });

  it("falls back cleanly to v1u when CompressionStream is unavailable and still decodes", async () => {
    const originalCompressionStream = globalThis.CompressionStream;
    vi.stubGlobal("CompressionStream", undefined);
    try {
      const payload: SharedTraditionPayload = {
        name: "Hedge Mage",
        cam: "int",
        camOverride: false,
        manualGDV: 0,
        manualBoonSlots: 0,
        drawbacks: ["somatic-casting"],
        sphereDrawbacks: [],
        boons: [],
      };
      const token = await encodeTraditionShareToken(payload);
      expect(token).toMatch(/^v1u\.[A-Za-z0-9_-]+$/);

      const decoded = await decodeTraditionShareToken(token);
      expect(decoded).toEqual(payload);
    } finally {
      vi.stubGlobal("CompressionStream", originalCompressionStream);
    }
  });

  it("round-trips an empty tradition cleanly without returning null", async () => {
    const token = await encodeTraditionShareToken({
      camOverride: false,
      manualGDV: 0,
      manualBoonSlots: 0,
      drawbacks: [],
      sphereDrawbacks: [],
      boons: [],
    });
    const decoded = await decodeTraditionShareToken(token);
    expect(decoded).toEqual({
      name: "Unnamed Tradition",
      camOverride: false,
      manualGDV: 0,
      manualBoonSlots: 0,
      drawbacks: [],
      sphereDrawbacks: [],
      boons: [],
    });
  });

  it("rejects invalid, corrupted, unrecognized, and oversized tokens", async () => {
    expect(await decodeTraditionShareToken("")).toBeNull();
    expect(await decodeTraditionShareToken("v2.abc")).toBeNull();
    expect(await decodeTraditionShareToken("v1.not valid base64!!")).toBeNull();
    expect(await decodeTraditionShareToken("v1.AAAA")).toBeNull();
    expect(
      await decodeTraditionShareToken(`v1u.${"a".repeat(9000)}`),
    ).toBeNull();

    // Valid base64url JSON with zero recognized tradition keys must be rejected.
    const unknownJson = btoa(JSON.stringify({ foo: "bar" }))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    expect(await decodeTraditionShareToken(`v1u.${unknownJson}`)).toBeNull();
  });

  it("rejects zip-bomb deflated payloads exceeding the decompressed byte cap", async () => {
    const hugeJson = JSON.stringify({ n: "x".repeat(40000) });
    const stream = new CompressionStream("deflate-raw");
    const writer = stream.writable.getWriter();
    void writer
      .write(new TextEncoder().encode(hugeJson))
      .then(() => writer.close());
    const reader = stream.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
    const deflated = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      deflated.set(chunk, offset);
      offset += chunk.byteLength;
    }
    let binary = "";
    for (const byte of deflated) binary += String.fromCharCode(byte);
    const encoded = btoa(binary)
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    // Compressed size is tiny (~60 bytes), but decompressed size > 32 KB.
    expect(encoded.length).toBeLessThan(500);
    expect(await decodeTraditionShareToken(`v1.${encoded}`)).toBeNull();
  });

  it("sanitizes unsafe fields, prototype keys, invalid CAM, and out-of-range numbers", async () => {
    const malicious = {
      n: `  ${"A".repeat(300)}  `,
      nt: `Line 1\r\n${"B".repeat(1200)}`,
      c: "luck",
      o: 1,
      g: 500,
      s: -5,
      d: ["somatic-casting", "somatic-casting", "", 42],
      ch: {
        __proto__: ["polluted"],
        constructor: ["polluted"],
        valid: ["opt-1", "opt-1"],
      },
    };
    const encoded = btoa(JSON.stringify(malicious))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const decoded = await decodeTraditionShareToken(`v1u.${encoded}`);
    expect(decoded).not.toBeNull();
    expect(decoded?.name?.length).toBe(200);
    expect(decoded?.notes?.length).toBe(1000);
    expect(decoded?.notes).not.toContain("\r");
    expect(decoded?.cam).toBeUndefined();
    expect(decoded?.camOverride).toBe(true);
    expect(decoded?.manualGDV).toBe(99);
    expect(decoded?.manualBoonSlots).toBe(0);
    expect(decoded?.drawbacks).toEqual(["somatic-casting"]);
    expect(decoded?.choices).toEqual({ valid: ["opt-1"] });
    expect(Object.hasOwn(decoded?.choices ?? {}, "__proto__")).toBe(false);
  });

  it("extracts share tokens from hash or query and builds base-safe URLs", () => {
    expect(extractShareTokenFromLocation({ hash: "#v1.abc_123-XYZ" })).toBe(
      "v1.abc_123-XYZ",
    );
    expect(extractShareTokenFromLocation({ hash: "#v1u.abc_123" })).toBe(
      "v1u.abc_123",
    );
    expect(extractShareTokenFromLocation({ hash: "#share=v1.abc_123" })).toBe(
      "v1.abc_123",
    );
    expect(
      extractShareTokenFromLocation({
        search: "?share=v1.fromQuery",
        hash: "#builder",
      }),
    ).toBe("v1.fromQuery");
    expect(extractShareTokenFromLocation({ search: "?t=v1u.short" })).toBe(
      "v1u.short",
    );
    expect(
      extractShareTokenFromLocation({
        hash: "#builder",
        search: "?d=somatic-casting",
      }),
    ).toBeNull();

    expect(buildTraditionShareUrl("v1.tok", "https://spheres.wiki", "/")).toBe(
      "https://spheres.wiki/power/casting-traditions/share/#v1.tok",
    );
    expect(
      buildTraditionShareUrl("v1.tok", "https://example.com/", "/wiki"),
    ).toBe("https://example.com/wiki/power/casting-traditions/share/#v1.tok");
    expect(buildBuilderShareUrl("v1.tok", "/")).toBe(
      "/power/casting-traditions/#share=v1.tok",
    );
    expect(
      extractShareTokenFromLocation({ hash: "#builder&share=v1.combo" }),
    ).toBe("v1.combo");
    expect(decodeLegacyUrlParams("?d=somatic-casting&cam=wis")).toEqual({
      cam: "wis",
      camOverride: false,
      manualGeneralDrawbackValue: 0,
      manualBoonSlots: 0,
      drawbacks: [{ id: "somatic-casting" }],
      sphereDrawbacks: [],
      boons: [],
    });
    expect(decodeLegacyUrlParams("?cam=invalid")).toEqual({
      camOverride: false,
      manualGeneralDrawbackValue: 0,
      manualBoonSlots: 0,
      drawbacks: [],
      sphereDrawbacks: [],
      boons: [],
    });
  });

  it("round-trips full EntryRef metadata, choices, notes, and GM overrides losslessly", async () => {
    const draft: TraditionDraft = {
      traditionId: "traditional-magic",
      name: "Lossless Tradition",
      notes: "Line 1\nLine 2",
      cam: "con",
      camOverride: true,
      manualGeneralDrawbackValue: 3,
      manualBoonSlots: 2,
      drawbacks: [
        { id: "somatic-casting", count: 2 },
        { id: "focus-casting", option: "wand" },
        { id: "focus-casting", option: "amulet" },
      ],
      sphereDrawbacks: [
        { id: "energy-focus", sphere: "destruction", option: "fire" },
      ],
      boons: [{ id: "easy-focus", count: 2 }],
      choices: { "energy-focus": ["fire"] },
    };

    const payload = draftToSharePayload(draft);
    const token = await encodeTraditionShareToken(payload);
    const decoded = await decodeTraditionShareToken(token);
    expect(decoded).not.toBeNull();
    if (!decoded) return;

    const roundTripped = sharedTraditionToDraft(decoded);
    expect(roundTripped).toEqual(draft);

    const selection = sharedTraditionToSelection(decoded);
    expect(selection.drawbacks).toEqual(draft.drawbacks);
    expect(selection.sphereDrawbacks).toEqual(draft.sphereDrawbacks);
    expect(selection.boons).toEqual(draft.boons);

    // Records differing only in EntryRef metadata must not be deduplicated as identical.
    const recA = sharedTraditionToSavedRecord(decoded, "a", 1);
    const recB = sharedTraditionToSavedRecord(
      { ...decoded, drawbackRefs: undefined },
      "b",
      2,
    );
    expect(isSameSavedTraditionContent(recA, recB)).toBe(false);
  });

  it("sanitizes malicious dr/sdr/br wire ref arrays and ignores orphan refs", async () => {
    const malicious = {
      d: ["somatic-casting"],
      dr: [
        { i: "somatic-casting", k: 500, o: "x".repeat(250), sp: "__proto__" },
        { i: "not-in-d", k: 2 },
        { i: "__proto__", k: 2 },
        "bad-item",
      ],
    };
    const encoded = btoa(JSON.stringify(malicious))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const decoded = await decodeTraditionShareToken(`v1u.${encoded}`);
    expect(decoded?.drawbackRefs).toEqual([
      { id: "somatic-casting", count: 99, option: "x".repeat(160) },
    ]);
  });
});

describe("notes support and shared preview helpers", () => {
  it("preserves optional notes in saved records, markdown export, and JSON export", () => {
    const store = makeTestStore();
    const record = sanitizeSavedTraditionRecord({
      id: "rec-1",
      name: "Ash Tradition",
      notes: "  House rule: free obsidian focus.\r\n",
      drawbacks: ["somatic-casting"],
      sphereDrawbacks: [],
      boons: ["easy-focus"],
      cam: "wis",
      camOverride: false,
      manualGDV: 0,
      manualBoonSlots: 0,
    });
    expect(record?.notes).toBe("House rule: free obsidian focus.");

    const selection = sharedTraditionToSelection({
      name: "Ash Tradition",
      notes: "House rule: free obsidian focus.",
      cam: "wis",
      camOverride: false,
      manualGDV: 0,
      manualBoonSlots: 0,
      drawbacks: ["somatic-casting"],
      sphereDrawbacks: [],
      boons: ["easy-focus"],
    });
    const md = exportTraditionMarkdown(selection, store, false);
    expect(md).toContain(
      "# Ash Tradition\n\nHouse rule: free obsidian focus.\n",
    );

    const parsedJson = JSON.parse(exportTraditionJson(selection, store));
    expect(parsedJson.notes).toBe("House rule: free obsidian focus.");

    const withoutNotes = JSON.parse(
      exportTraditionJson({ ...selection, notes: undefined }, store),
    );
    expect("notes" in withoutNotes).toBe(false);
  });

  it("builds a complete preview model against rawStore and reports hidden-preference and missing entries", () => {
    const store = makeTestStore();
    const shared: SharedTraditionPayload = {
      name: "GM Custom",
      notes: "Used in Chapter 3",
      cam: "wis",
      camOverride: false,
      manualGDV: 1,
      manualBoonSlots: 0,
      traditionId: "traditional-magic",
      drawbacks: ["somatic-casting", "focus-casting-orig", "missing-id"],
      sphereDrawbacks: ["energy-focus"],
      boons: ["easy-focus"],
    };

    const model = buildSharedTraditionModel(
      shared,
      store,
      buildDefaultPreferences(),
    );
    expect(model.displayName).toBe("GM Custom");
    expect(model.generalDrawbacks.map((d) => d.id)).toEqual([
      "somatic-casting",
      "focus-casting-orig",
    ]);
    expect(model.sphereDrawbacks.map((d) => d.id)).toEqual(["energy-focus"]);
    expect(model.boons.map((b) => b.id)).toEqual(["easy-focus"]);
    expect(model.missingIds).toEqual(["missing-id"]);
    expect(model.hiddenByPreferencesCount).toBe(1);
    expect(model.rawGdv).toBe(2);
    expect(model.totalGdv).toBe(3);
    expect(model.usedBoonSlots).toBe(1);
    expect(model.baseTradition?.id).toBe("traditional-magic");
  });

  it("saves shared traditions to localStorage and deduplicates identical repeat clicks", () => {
    const storage = makeMemoryStorage();
    const shared: SharedTraditionPayload = {
      name: "Storm Binder",
      notes: "Lightning specialists",
      cam: "cha",
      camOverride: false,
      manualGDV: 0,
      manualBoonSlots: 0,
      drawbacks: ["somatic-casting", "verbal-casting"],
      sphereDrawbacks: ["energy-focus"],
      boons: ["easy-focus"],
    };

    const first = saveSharedTraditionToStorage(shared, storage);
    expect(first.status).toBe("saved");
    expect(first.record?.name).toBe("Storm Binder");
    expect(first.record?.notes).toBe("Lightning specialists");

    const second = saveSharedTraditionToStorage(shared, storage);
    expect(second.status).toBe("already-saved");

    const stored = JSON.parse(
      storage.getItem(SAVED_TRADITIONS_STORAGE_KEY) ?? "[]",
    );
    expect(stored).toHaveLength(1);
    expect(
      isSameSavedTraditionContent(
        stored[0],
        sharedTraditionToSavedRecord(shared, "other-id", 0),
      ),
    ).toBe(true);

    // A modified tradition with the same name saves without overwriting the first.
    const modified = saveSharedTraditionToStorage(
      { ...shared, boons: [] },
      storage,
    );
    expect(modified.status).toBe("saved");
    expect(
      JSON.parse(storage.getItem(SAVED_TRADITIONS_STORAGE_KEY) ?? "[]"),
    ).toHaveLength(2);
  });
});
