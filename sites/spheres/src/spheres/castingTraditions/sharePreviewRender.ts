// Pure DOM rendering helpers for the Shared Casting Tradition preview page.

import type { EntryRef } from "@spheres-wiki/spheres/castingTraditions/types";
import {
  boonDetailPath,
  drawbackDetailPath,
  formatBoonCost,
  traditionDetailPath,
} from "@/spheres/castingTraditions/routes";
import type { PreviewModel } from "@/spheres/castingTraditions/sharePreviewModel";

function joinBasePath(basePath: string, routePath: string): string {
  const base = basePath.endsWith("/") ? basePath : `${basePath}/`;
  return `${base}${routePath.replace(/^\/+/, "")}`;
}

function formatEntryDisplayName(name: string, ref: EntryRef): string {
  const count = ref.count && ref.count > 1 ? ` ×${ref.count}` : "";
  const option = ref.option ? ` (${ref.option})` : "";
  return `${name}${count}${option}`;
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

export function renderSummary(
  summaryEl: HTMLElement,
  model: PreviewModel,
  basePath: string,
): void {
  const { summary, selection } = model;
  const camText = selection.cam
    ? `${selection.cam.toUpperCase()}${summary.camOverride ? " (GM Override)" : ""}`
    : "Choose one";
  const gdvText = summary.manualGeneralDrawbackValue
    ? `${summary.totalGeneralDrawbackValue} (base: ${summary.rawGeneralDrawbackValue} + GM: ${summary.manualGeneralDrawbackValue})`
    : String(summary.totalGeneralDrawbackValue);
  const slotText = summary.manualBoonSlots
    ? `${summary.usedBoonSlots} / ${summary.totalBoonSlots} (base: ${summary.boonSlotsFromGdv} + GM: ${summary.manualBoonSlots})`
    : `${summary.usedBoonSlots} / ${summary.totalBoonSlots}`;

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
      model.generalDrawbackItems.map(({ ref, entry }) => ({
        name: formatEntryDisplayName(entry.name, ref),
        href: joinBasePath(
          basePath,
          drawbackDetailPath({ system: "power", id: entry.id }),
        ),
      })),
    ),
  );

  if (model.sphereDrawbackItems.length > 0) {
    nodes.push(
      createSummaryList(
        "Sphere-Specific Drawbacks",
        model.sphereDrawbackItems.map(({ ref, entry }) => ({
          name: formatEntryDisplayName(entry.name, ref),
          href: joinBasePath(
            basePath,
            drawbackDetailPath({ system: "power", id: entry.id }),
          ),
        })),
      ),
    );
  }

  const boonItems: Array<{ name: string; href?: string }> = model.boonItems.map(
    ({ ref, entry }) => ({
      name: formatEntryDisplayName(entry.name, ref),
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

export function renderNotes(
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

export function renderNotices(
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
  ref: EntryRef,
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
  titleLink.textContent = formatEntryDisplayName(entry.name, ref);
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
  // `bodyHtml` comes strictly from the build-time sanitized `builder-data.json` artifact.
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

export function renderBreakdown(
  breakdownEl: HTMLElement | null,
  model: PreviewModel,
  basePath: string,
): void {
  if (!breakdownEl) return;
  const sections: HTMLElement[] = [];

  if (model.generalDrawbackItems.length > 0) {
    sections.push(
      createBreakdownSection(
        "General Drawbacks",
        model.generalDrawbackItems.map(({ ref, entry }) =>
          createEntryCard(
            entry,
            ref,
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

  if (model.sphereDrawbackItems.length > 0) {
    sections.push(
      createBreakdownSection(
        "Sphere-Specific Drawbacks",
        model.sphereDrawbackItems.map(({ ref, entry }) => {
          const sphereLabel = entry.sphere
            ? entry.sphere
            : (entry.spheres ?? []).join(" / ");
          return createEntryCard(
            entry,
            ref,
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

  if (model.boonItems.length > 0) {
    sections.push(
      createBreakdownSection(
        "Boons",
        model.boonItems.map(({ ref, entry }) =>
          createEntryCard(
            entry,
            ref,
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

export function showStatusMessage(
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
