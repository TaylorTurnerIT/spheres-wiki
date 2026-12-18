import {
  type BuilderBodiesPayload,
  hydrateBuilderStoreBodies,
} from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import {
  exportTraditionJson,
  exportTraditionMarkdown,
} from "@spheres-wiki/spheres/castingTraditions/export";
import {
  bonusSpellPointFormula,
  buildTraditionState,
  calculateAvailableBoonSlots,
  calculateGeneralDrawbackValue,
  calculateUnspentDrawbackValue,
  validateTradition,
} from "@spheres-wiki/spheres/castingTraditions/rules";
import {
  buildBuilderShareUrl,
  buildTraditionShareUrl,
  decodeTraditionShareToken,
  extractShareTokenFromLocation,
  isSameSavedTraditionContent,
  type SharedTraditionPayload,
  sharedTraditionToSavedRecord,
  sharedTraditionToSelection,
} from "@spheres-wiki/spheres/castingTraditions/shareLink";
import type {
  TraditionData,
  TraditionDiagnostic,
  TraditionSelection,
} from "@spheres-wiki/spheres/castingTraditions/types";
import {
  type BuilderStore,
  type ClientBoon,
  type ClientDrawback,
  type ClientTradition,
  formatIncompatibleName,
  loadSavedTraditionsFromStorage,
  prerequisiteExcerpt,
  type SavedTraditionRecord,
  saveSavedTraditionsToStorage,
} from "@/spheres/castingTraditions/builderHelpers";
import {
  boonDetailPath,
  drawbackDetailPath,
  formatBoonCost,
  traditionDetailPath,
} from "@/spheres/castingTraditions/routes";
import {
  type ContentPreferences,
  isEntryVisibleForPreferences,
  readPreferences,
} from "@/spheres/lib/contentPreferences";
import type { TraditionPredicate } from "@/spheres/types";

type PreviewModel = {
  displayName: string;
  selection: TraditionSelection;
  traditionData: TraditionData;
  baseTradition?: ClientTradition;
  generalDrawbacks: ClientDrawback[];
  sphereDrawbacks: ClientDrawback[];
  boons: ClientBoon[];
  missingIds: string[];
  hiddenByPreferencesCount: number;
  rawGdv: number;
  totalGdv: number;
  rawBoonSlots: number;
  totalBoonSlots: number;
  usedBoonSlots: number;
  unspentGdv: number;
  bonusSpellPoints: string | null;
  diagnostics: Array<{ severity: string; message: string }>;
};

type SaveResult = {
  status: "saved" | "already-saved" | "error";
  record?: SavedTraditionRecord;
};

function joinBasePath(basePath: string, routePath: string): string {
  const base = basePath.endsWith("/") ? basePath : `${basePath}/`;
  return `${base}${routePath.replace(/^\/+/, "")}`;
}

function formatDiagnostic(
  diag: TraditionDiagnostic,
  store: BuilderStore,
): string {
  if (diag.code === "incompatible-selection" && diag.sourceIds[1]) {
    const first =
      store.drawbacks.find((d) => d.id === diag.sourceIds[0])?.name ??
      store.boons.find((b) => b.id === diag.sourceIds[0])?.name ??
      diag.sourceIds[0];
    const second = formatIncompatibleName(diag.sourceIds[1], store);
    return `${first} is incompatible with ${second}.`;
  }
  if (diag.code === "missing-prerequisite" && diag.sourceIds[0]) {
    const entry =
      store.drawbacks.find((d) => d.id === diag.sourceIds[0]) ??
      store.boons.find((b) => b.id === diag.sourceIds[0]);
    if (entry) {
      return `${entry.name} requires ${prerequisiteExcerpt(entry as { requires?: TraditionPredicate }, store)}.`;
    }
  }
  return diag.message;
}

function resolveItemsById<T extends { id: string }>(
  ids: string[],
  byId: Map<string, T>,
  missing: string[],
): T[] {
  const found: T[] = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (item) {
      found.push(item);
    } else if (!missing.includes(id)) {
      missing.push(id);
    }
  }
  return found;
}

export function buildSharedTraditionModel(
  shared: SharedTraditionPayload,
  rawStore: BuilderStore,
  prefs: ContentPreferences,
): PreviewModel {
  const drawbackById = new Map(rawStore.drawbacks.map((d) => [d.id, d]));
  const boonById = new Map(rawStore.boons.map((b) => [b.id, b]));
  const missingIds: string[] = [];

  const generalDrawbacks = resolveItemsById(
    shared.drawbacks,
    drawbackById,
    missingIds,
  );
  const sphereDrawbacks = resolveItemsById(
    shared.sphereDrawbacks,
    drawbackById,
    missingIds,
  );
  const boons = resolveItemsById(shared.boons, boonById, missingIds);
  const baseTradition = shared.traditionId
    ? rawStore.traditions.find((t) => t.id === shared.traditionId)
    : undefined;

  const hiddenByPreferencesCount = [
    ...generalDrawbacks,
    ...sphereDrawbacks,
    ...boons,
  ].filter(
    (entry) => !isEntryVisibleForPreferences("power", entry.provenance, prefs),
  ).length;

  const selection = sharedTraditionToSelection(shared);
  const traditionData: TraditionData = {
    drawbacks: rawStore.drawbacks as unknown as TraditionData["drawbacks"],
    boons: rawStore.boons as unknown as TraditionData["boons"],
    traditions: rawStore.traditions as unknown as TraditionData["traditions"],
  };
  const state = buildTraditionState(selection, traditionData);
  const rawGdv = calculateGeneralDrawbackValue(state);
  const totalGdv = rawGdv + shared.manualGDV;
  const rawBoonSlots = calculateAvailableBoonSlots(state);
  const totalBoonSlots = Math.max(0, rawBoonSlots + shared.manualBoonSlots);
  const usedBoonSlots = boons.reduce((sum, boon) => sum + boon.boonCost, 0);
  const unspentGdv = calculateUnspentDrawbackValue(state);
  const bonusSpellPoints =
    unspentGdv > 0 ? bonusSpellPointFormula(unspentGdv) : null;

  const diagnostics = validateTradition(selection, traditionData).map((d) => ({
    severity: d.severity,
    message: formatDiagnostic(d, rawStore),
  }));

  return {
    displayName: shared.name?.trim() || "Unnamed Tradition",
    selection,
    traditionData,
    baseTradition,
    generalDrawbacks,
    sphereDrawbacks,
    boons,
    missingIds,
    hiddenByPreferencesCount,
    rawGdv,
    totalGdv,
    rawBoonSlots,
    totalBoonSlots,
    usedBoonSlots,
    unspentGdv,
    bonusSpellPoints,
    diagnostics,
  };
}

function generateRecordId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `shared-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function saveSharedTraditionToStorage(
  shared: SharedTraditionPayload,
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
): SaveResult {
  const existing = loadSavedTraditionsFromStorage(storage);
  const candidate = sharedTraditionToSavedRecord(shared, generateRecordId());
  const duplicate = existing.find((rec) =>
    isSameSavedTraditionContent(rec, candidate),
  );
  if (duplicate) {
    return { status: "already-saved", record: duplicate };
  }
  const ok = saveSavedTraditionsToStorage([...existing, candidate], storage);
  return ok ? { status: "saved", record: candidate } : { status: "error" };
}

function createSummaryFact(
  label: string,
  value: string,
  href?: string,
): HTMLDivElement {
  const row = document.createElement("div");
  row.className = "detail-summary-fact";
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  if (href) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = value;
    dd.append(link);
  } else {
    dd.textContent = value;
  }
  row.append(dt, dd);
  return row;
}

function createSummaryList(
  label: string,
  items: Array<{ name: string; href?: string }>,
): HTMLDivElement {
  const row = document.createElement("div");
  row.className = "detail-summary-list";
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  if (items.length === 0) {
    dd.textContent = "None";
  } else {
    for (const item of items) {
      const span = document.createElement("span");
      span.className = "detail-meta-item";
      if (item.href) {
        const link = document.createElement("a");
        link.href = item.href;
        link.textContent = item.name;
        span.append(link);
      } else {
        span.textContent = item.name;
      }
      dd.append(span);
    }
  }
  row.append(dt, dd);
  return row;
}

function renderSummary(
  summaryEl: HTMLElement,
  shared: SharedTraditionPayload,
  model: PreviewModel,
  basePath: string,
): void {
  const camText = shared.cam
    ? `${shared.cam.toUpperCase()}${shared.camOverride ? " (GM Override)" : ""}`
    : "Choose one";
  const gdvText = shared.manualGDV
    ? `${model.totalGdv} (base: ${model.rawGdv} + GM: ${shared.manualGDV})`
    : String(model.totalGdv);
  const slotText = shared.manualBoonSlots
    ? `${model.usedBoonSlots} / ${model.totalBoonSlots} (base: ${model.rawBoonSlots} + GM: ${shared.manualBoonSlots})`
    : `${model.usedBoonSlots} / ${model.totalBoonSlots}`;

  const nodes: HTMLElement[] = [
    createSummaryFact("Casting Ability Modifier", camText),
    createSummaryFact("General Drawback Value", gdvText),
    createSummaryFact("Boon Slots", slotText),
  ];

  if (model.bonusSpellPoints) {
    nodes.push(createSummaryFact("Bonus Spell Points", model.bonusSpellPoints));
  }
  if (model.baseTradition) {
    nodes.push(
      createSummaryFact(
        "Base Tradition",
        model.baseTradition.name,
        joinBasePath(
          basePath,
          traditionDetailPath({ system: "power", id: model.baseTradition.id }),
        ),
      ),
    );
  }

  nodes.push(
    createSummaryList(
      "General Drawbacks",
      model.generalDrawbacks.map((entry) => ({
        name: entry.name,
        href: joinBasePath(
          basePath,
          drawbackDetailPath({ system: "power", id: entry.id }),
        ),
      })),
    ),
  );

  if (model.sphereDrawbacks.length > 0) {
    nodes.push(
      createSummaryList(
        "Sphere-Specific Drawbacks",
        model.sphereDrawbacks.map((entry) => ({
          name: entry.name,
          href: joinBasePath(
            basePath,
            drawbackDetailPath({ system: "power", id: entry.id }),
          ),
        })),
      ),
    );
  }

  const boonItems: Array<{ name: string; href?: string }> = model.boons.map(
    (entry) => ({
      name: entry.name,
      href: joinBasePath(
        basePath,
        boonDetailPath({ system: "power", id: entry.id }),
      ),
    }),
  );
  if (model.bonusSpellPoints) {
    boonItems.push({ name: model.bonusSpellPoints });
  }
  nodes.push(createSummaryList("Boons", boonItems));

  summaryEl.replaceChildren(...nodes);
}

function renderNotes(
  section: HTMLElement | null,
  body: HTMLElement | null,
  notes: string | undefined,
): void {
  if (!section || !body) return;
  const paragraphs = (notes ?? "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length === 0) {
    section.hidden = true;
    body.replaceChildren();
    return;
  }
  section.hidden = false;
  body.replaceChildren(
    ...paragraphs.map((text) => {
      const p = document.createElement("p");
      p.textContent = text;
      return p;
    }),
  );
}

function createNoticeElement(
  tone: "error" | "warning" | "info",
  text: string,
  link?: { label: string; href: string },
): HTMLDivElement {
  const box = document.createElement("div");
  box.className = `st-notice st-notice--${tone}`;
  const span = document.createElement("span");
  span.textContent = text;
  box.append(span);
  if (link) {
    const anchor = document.createElement("a");
    anchor.href = link.href;
    anchor.className = "st-notice-link";
    anchor.textContent = link.label;
    box.append(" ", anchor);
  }
  return box;
}

function renderNotices(
  noticesEl: HTMLElement | null,
  model: PreviewModel,
  basePath: string,
): void {
  if (!noticesEl) return;
  const nodes: HTMLElement[] = [];

  for (const diag of model.diagnostics) {
    const tone =
      diag.severity === "error"
        ? "error"
        : diag.severity === "warning"
          ? "warning"
          : "info";
    nodes.push(createNoticeElement(tone, diag.message));
  }

  if (model.missingIds.length > 0) {
    nodes.push(
      createNoticeElement(
        "warning",
        `Unrecognized entry IDs in this link: ${model.missingIds.join(", ")}.`,
      ),
    );
  }

  if (model.hiddenByPreferencesCount > 0) {
    const plural =
      model.hiddenByPreferencesCount === 1 ? "entry is" : "entries are";
    nodes.push(
      createNoticeElement(
        "info",
        `${model.hiddenByPreferencesCount} ${plural} hidden by your current Content Preferences, but shown in full here so you can review the GM's tradition.`,
        {
          label: "Content Preferences",
          href: joinBasePath(basePath, "/preferences/"),
        },
      ),
    );
  }

  noticesEl.hidden = nodes.length === 0;
  noticesEl.replaceChildren(...nodes);
}

function createEntryCard(
  entry: {
    name: string;
    sourceBookTitle: string;
    bodyHtml?: string;
  },
  detailHref: string,
  metaBadge: string,
): HTMLElement {
  const card = document.createElement("article");
  card.className = "st-entry-card";

  const head = document.createElement("div");
  head.className = "st-entry-head";

  const titleWrap = document.createElement("div");
  titleWrap.className = "st-entry-title-wrap";

  const titleLink = document.createElement("a");
  titleLink.className = "st-entry-title";
  titleLink.href = detailHref;
  titleLink.textContent = entry.name;
  titleWrap.append(titleLink);

  if (metaBadge) {
    const badge = document.createElement("span");
    badge.className = "st-entry-badge";
    badge.textContent = metaBadge;
    titleWrap.append(badge);
  }

  const source = document.createElement("span");
  source.className = "st-entry-source";
  source.textContent = entry.sourceBookTitle;

  head.append(titleWrap, source);

  const body = document.createElement("div");
  body.className = "st-entry-body prose";
  // `bodyHtml` comes strictly from the build-time sanitized `builder-bodies.json` artifact.
  body.innerHTML = entry.bodyHtml ?? "";

  card.append(head, body);
  return card;
}

function createBreakdownSection(
  headingText: string,
  cards: HTMLElement[],
): HTMLElement {
  const section = document.createElement("section");
  section.className = "st-breakdown-section";
  const heading = document.createElement("h2");
  heading.className = "st-section-title";
  heading.textContent = headingText;
  const list = document.createElement("div");
  list.className = "st-entry-list";
  list.append(...cards);
  section.append(heading, list);
  return section;
}

function renderBreakdown(
  breakdownEl: HTMLElement | null,
  model: PreviewModel,
  basePath: string,
): void {
  if (!breakdownEl) return;
  const sections: HTMLElement[] = [];

  if (model.generalDrawbacks.length > 0) {
    sections.push(
      createBreakdownSection(
        "General Drawbacks",
        model.generalDrawbacks.map((entry) =>
          createEntryCard(
            entry,
            joinBasePath(
              basePath,
              drawbackDetailPath({ system: "power", id: entry.id }),
            ),
            `${entry.drawbackValue} Drawback${entry.drawbackValue === 1 ? "" : "s"}`,
          ),
        ),
      ),
    );
  }

  if (model.sphereDrawbacks.length > 0) {
    sections.push(
      createBreakdownSection(
        "Sphere-Specific Drawbacks",
        model.sphereDrawbacks.map((entry) => {
          const sphereLabel = entry.sphere
            ? entry.sphere
            : (entry.spheres ?? []).join(" / ");
          return createEntryCard(
            entry,
            joinBasePath(
              basePath,
              drawbackDetailPath({ system: "power", id: entry.id }),
            ),
            sphereLabel,
          );
        }),
      ),
    );
  }

  if (model.boons.length > 0) {
    sections.push(
      createBreakdownSection(
        "Boons",
        model.boons.map((entry) =>
          createEntryCard(
            entry,
            joinBasePath(
              basePath,
              boonDetailPath({ system: "power", id: entry.id }),
            ),
            formatBoonCost(entry.boonCost),
          ),
        ),
      ),
    );
  }

  breakdownEl.replaceChildren(...sections);
}

function slugifyFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || "casting-tradition";
}

function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(blobUrl);
}

function showStatusMessage(
  statusEl: HTMLElement | null,
  message: string,
  link?: { label: string; href: string },
): void {
  if (!statusEl) return;
  statusEl.hidden = false;
  statusEl.replaceChildren(document.createTextNode(message));
  if (link) {
    const anchor = document.createElement("a");
    anchor.href = link.href;
    anchor.className = "st-status-link";
    anchor.textContent = link.label;
    statusEl.append(" ", anchor);
  }
}

export function initSharedTraditionPage(
  root: HTMLElement | null = document.querySelector<HTMLElement>(
    "[data-shared-tradition-page]",
  ),
): () => void {
  if (!root) return () => {};

  const controller = new AbortController();
  const { signal } = controller;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const schedule = (fn: () => void, ms: number) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!signal.aborted) fn();
    }, ms);
    timers.add(timer);
  };

  const dataUrl = root.dataset.builderDataSrc ?? "";
  const bodiesUrl = root.dataset.builderBodiesSrc ?? "";
  const basePath = root.dataset.baseUrl ?? "/";
  const builderUrl =
    root.dataset.builderUrl ?? "/power/casting-traditions/#builder";

  const loadingEl = root.querySelector<HTMLElement>("[data-st-loading]");
  const errorEl = root.querySelector<HTMLElement>("[data-st-error]");
  const errorTitleEl = root.querySelector<HTMLElement>("[data-st-error-title]");
  const errorDescEl = root.querySelector<HTMLElement>("[data-st-error-desc]");
  const fetchErrorEl = root.querySelector<HTMLElement>("[data-st-fetch-error]");
  const retryBtn = root.querySelector<HTMLButtonElement>("[data-st-retry-btn]");
  const previewEl = root.querySelector<HTMLElement>("[data-st-preview]");
  const titleEl = root.querySelector<HTMLElement>("[data-st-title]");
  const statusEl = root.querySelector<HTMLElement>("[data-st-status]");
  const summaryEl = root.querySelector<HTMLElement>("[data-st-summary]");
  const notesSection = root.querySelector<HTMLElement>(
    "[data-st-notes-section]",
  );
  const notesBody = root.querySelector<HTMLElement>("[data-st-notes-body]");
  const noticesEl = root.querySelector<HTMLElement>("[data-st-notices]");
  const breakdownEl = root.querySelector<HTMLElement>("[data-st-breakdown]");
  const saveBtn = root.querySelector<HTMLButtonElement>("[data-st-save-btn]");
  const openBuilderLink = root.querySelector<HTMLAnchorElement>(
    "[data-st-open-builder]",
  );
  const copyLinkBtn = root.querySelector<HTMLButtonElement>(
    "[data-st-copy-link-btn]",
  );
  const exportOutput = root.querySelector<HTMLTextAreaElement>(
    "[data-st-export-output]",
  );
  const detailedCheck = root.querySelector<HTMLInputElement>(
    "[data-st-detailed-export]",
  );
  const exportTabs = root.querySelectorAll<HTMLButtonElement>(
    "[data-st-export-tab]",
  );
  const copyExportBtn = root.querySelector<HTMLButtonElement>(
    "[data-st-copy-export-btn]",
  );
  const downloadMdBtn = root.querySelector<HTMLButtonElement>(
    "[data-st-download-md-btn]",
  );
  const downloadJsonBtn = root.querySelector<HTMLButtonElement>(
    "[data-st-download-json-btn]",
  );

  let rawStorePromise: Promise<BuilderStore> | null = null;
  let activeToken = "";
  let activeShared: SharedTraditionPayload | null = null;
  let activeModel: PreviewModel | null = null;
  let exportMode: "md" | "json" = "md";
  let detailedExport = false;

  const setViewState = (
    state: "loading" | "error" | "fetch-error" | "preview",
  ) => {
    if (loadingEl) loadingEl.hidden = state !== "loading";
    if (errorEl) errorEl.hidden = state !== "error";
    if (fetchErrorEl) fetchErrorEl.hidden = state !== "fetch-error";
    if (previewEl) previewEl.hidden = state !== "preview";
  };

  const showDecodeError = (title: string, desc: string) => {
    if (errorTitleEl) errorTitleEl.textContent = title;
    if (errorDescEl) errorDescEl.textContent = desc;
    setViewState("error");
  };

  const getRawStore = (): Promise<BuilderStore> => {
    if (rawStorePromise) return rawStorePromise;
    if (!dataUrl) {
      rawStorePromise = Promise.resolve({
        drawbacks: [],
        boons: [],
        traditions: [],
      });
      return rawStorePromise;
    }
    rawStorePromise = Promise.all([
      fetch(dataUrl).then(async (response) => {
        if (!response.ok) {
          throw new Error(`Builder data request failed: ${response.status}`);
        }
        return (await response.json()) as BuilderStore;
      }),
      bodiesUrl
        ? fetch(bodiesUrl).then(async (response) => {
            if (!response.ok) {
              throw new Error(
                `Builder bodies request failed: ${response.status}`,
              );
            }
            return (await response.json()) as BuilderBodiesPayload;
          })
        : Promise.resolve(null),
    ])
      .then(([store, bodies]) => {
        if (bodies) hydrateBuilderStoreBodies(store, bodies);
        return store;
      })
      .catch((error) => {
        rawStorePromise = null;
        throw error;
      });
    return rawStorePromise;
  };

  const updateExportOutput = () => {
    if (!exportOutput || !activeModel) return;
    exportOutput.value =
      exportMode === "md"
        ? exportTraditionMarkdown(
            activeModel.selection,
            activeModel.traditionData,
            detailedExport,
          )
        : exportTraditionJson(activeModel.selection, activeModel.traditionData);
  };

  const renderCurrentLocation = async () => {
    if (signal.aborted) return;
    if (statusEl) {
      statusEl.hidden = true;
      statusEl.replaceChildren();
    }
    if (saveBtn) saveBtn.textContent = "Save to My Traditions";

    const token = extractShareTokenFromLocation(window.location);
    if (!token) {
      activeToken = "";
      activeShared = null;
      activeModel = null;
      showDecodeError(
        "No Shared Tradition Found",
        "This link does not include an encoded custom casting tradition. Build a custom tradition in the Builder to generate a shareable link.",
      );
      return;
    }

    setViewState("loading");
    const decoded = await decodeTraditionShareToken(token);
    if (signal.aborted) return;
    if (!decoded) {
      activeToken = "";
      activeShared = null;
      activeModel = null;
      showDecodeError(
        "Invalid or Truncated Share Link",
        "This shared casting tradition link could not be decoded. Ask the sender to copy the full share link again, or create a new tradition in the Builder.",
      );
      return;
    }

    let rawStore: BuilderStore;
    try {
      rawStore = await getRawStore();
    } catch {
      if (!signal.aborted) setViewState("fetch-error");
      return;
    }
    if (signal.aborted) return;

    activeToken = token;
    activeShared = decoded;
    activeModel = buildSharedTraditionModel(
      decoded,
      rawStore,
      readPreferences(),
    );

    if (titleEl) titleEl.textContent = activeModel.displayName;
    document.title = `${activeModel.displayName} — Shared Casting Tradition — Spheres Wiki`;
    if (openBuilderLink) {
      openBuilderLink.href = buildBuilderShareUrl(token, basePath);
    }
    if (summaryEl) {
      renderSummary(summaryEl, decoded, activeModel, basePath);
    }
    renderNotes(notesSection, notesBody, decoded.notes);
    renderNotices(noticesEl, activeModel, basePath);
    renderBreakdown(breakdownEl, activeModel, basePath);
    updateExportOutput();
    setViewState("preview");
  };

  saveBtn?.addEventListener(
    "click",
    () => {
      if (!activeShared) return;
      const result = saveSharedTraditionToStorage(activeShared);
      if (result.status === "saved") {
        saveBtn.textContent = "Saved!";
        showStatusMessage(
          statusEl,
          `"${activeModel?.displayName ?? "Tradition"}" was saved to My Traditions in this browser.`,
          { label: "Open Builder", href: builderUrl },
        );
      } else if (result.status === "already-saved") {
        saveBtn.textContent = "Already Saved";
        showStatusMessage(
          statusEl,
          `"${activeModel?.displayName ?? "Tradition"}" is already saved in My Traditions.`,
          { label: "Open Builder", href: builderUrl },
        );
      } else {
        showStatusMessage(
          statusEl,
          "Unable to save to browser storage. Check storage permissions or space and try again.",
        );
      }
    },
    { signal },
  );

  copyLinkBtn?.addEventListener(
    "click",
    async () => {
      if (!activeToken) return;
      const shareUrl = buildTraditionShareUrl(
        activeToken,
        window.location.origin,
        basePath,
      );
      const copied = await navigator.clipboard
        ?.writeText(shareUrl)
        .then(() => true)
        .catch(() => false);
      if (signal.aborted) return;
      if (copied) {
        copyLinkBtn.textContent = "Link Copied!";
        showStatusMessage(statusEl, "Share link copied to clipboard.");
        schedule(() => {
          copyLinkBtn.textContent = "Copy Share Link";
        }, 1800);
      } else {
        showStatusMessage(
          statusEl,
          "Could not copy automatically. Copy the URL from your browser address bar.",
        );
      }
    },
    { signal },
  );

  exportTabs.forEach((tab) => {
    tab.addEventListener(
      "click",
      () => {
        exportTabs.forEach((btn) => {
          btn.classList.remove("active");
          btn.setAttribute("aria-selected", "false");
        });
        tab.classList.add("active");
        tab.setAttribute("aria-selected", "true");
        exportMode = tab.dataset.stExportTab === "json" ? "json" : "md";
        updateExportOutput();
      },
      { signal },
    );
  });

  detailedCheck?.addEventListener(
    "change",
    () => {
      detailedExport = detailedCheck.checked;
      updateExportOutput();
    },
    { signal },
  );

  copyExportBtn?.addEventListener(
    "click",
    async () => {
      if (!exportOutput) return;
      const copied = await navigator.clipboard
        ?.writeText(exportOutput.value)
        .then(() => true)
        .catch(() => false);
      if (signal.aborted || !copied) return;
      const original = copyExportBtn.textContent;
      copyExportBtn.textContent = "Copied!";
      schedule(() => {
        copyExportBtn.textContent = original;
      }, 1500);
    },
    { signal },
  );

  downloadMdBtn?.addEventListener(
    "click",
    () => {
      if (!activeModel) return;
      const content = exportTraditionMarkdown(
        activeModel.selection,
        activeModel.traditionData,
        detailedExport,
      );
      downloadTextFile(
        `${slugifyFilename(activeModel.displayName)}.md`,
        content,
        "text/markdown;charset=utf-8",
      );
    },
    { signal },
  );

  downloadJsonBtn?.addEventListener(
    "click",
    () => {
      if (!activeModel) return;
      const content = exportTraditionJson(
        activeModel.selection,
        activeModel.traditionData,
      );
      downloadTextFile(
        `${slugifyFilename(activeModel.displayName)}.json`,
        content,
        "application/json;charset=utf-8",
      );
    },
    { signal },
  );

  retryBtn?.addEventListener(
    "click",
    () => {
      void renderCurrentLocation();
    },
    { signal },
  );

  window.addEventListener(
    "hashchange",
    () => {
      void renderCurrentLocation();
    },
    { signal },
  );

  document.addEventListener(
    "spheres:preferences-applied",
    () => {
      if (activeShared && rawStorePromise) {
        void renderCurrentLocation();
      }
    },
    { signal },
  );

  void renderCurrentLocation();

  return () => {
    controller.abort();
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  };
}
