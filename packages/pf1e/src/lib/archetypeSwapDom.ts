/**
 * DOM side of the archetype swapper: rewrites the class feature cards, the
 * progression table and both page outlines from a `SwapPlan`, in place (SPEC
 * V52), and restores the server markup before the next selection.
 */

import { levelLabel, ordinal } from "@spheres-wiki/core/lib/levelLabel";
import {
  minLevel,
  orderUniqueSwapFeatures,
  partlyReplaced,
  planArchetypeSwap,
  type SwapAlteration,
  type SwapCard,
  type SwapFeature,
  type SwapPlan,
} from "./archetypeSwap";
import {
  applyBabOverride,
  applySaveOverride,
  applyTableSwap,
  tableLevels,
} from "./archetypeSwapTable";

export interface RenderedSwapFeature extends SwapFeature {
  /** Compiled markdown body */
  html: string;
}

interface SwapNames {
  archetype: (id: string) => string;
  base: (id: string) => string;
}

type Plan = SwapPlan<RenderedSwapFeature>;

const BASE_CARDS = ".class-feature:not(.dynamic-archetype-feature)";

function queryAll(root: ParentNode, selector: string): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(selector));
}

function element(tag: string, className: string, text = ""): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function featureLink(feature: SwapFeature): HTMLAnchorElement {
  const link = document.createElement("a");
  link.href = `#${feature.featureId}`;
  link.textContent = feature.name;
  return link;
}

function escapeSelectorId(id: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(id);
  }
  return id.replace(/([ #;?%&,.+*~':"!^$[\]()=>|/@\\])/g, "\\$1");
}

function parseLevels(raw: string | undefined): number[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (typeof parsed === "number") {
    return Number.isFinite(parsed) ? [parsed] : [];
  }
  if (Array.isArray(parsed)) {
    return parsed.filter(
      (value): value is number =>
        typeof value === "number" && Number.isFinite(value),
    );
  }
  return [];
}

// ── Snapshot ────────────────────────────────────────────────────────────────

function restorer(node: HTMLElement): () => void {
  const { className, id, hidden } = node;
  const level = node.getAttribute("data-level");
  const styleAttr = node.getAttribute("style");
  const html = node.innerHTML;
  return () => {
    node.innerHTML = html;
    if (node.className !== className) node.className = className;
    if (node.id !== id) node.id = id;
    if (level === null) node.removeAttribute("data-level");
    else node.setAttribute("data-level", level);
    node.hidden = hidden;
    if (styleAttr === null) node.removeAttribute("style");
    else node.setAttribute("style", styleAttr);
  };
}

/** Remember the server markup; the returned function puts it back. */
export function snapshotClassPage(root: ParentNode): () => void {
  const restorers = queryAll(
    root,
    `${BASE_CARDS}, [id^="class-val-"], .class-progression-table, .toc-list, .sphere-mobile-toc-body`,
  ).map(restorer);
  return () => {
    for (const card of queryAll(root, ".dynamic-archetype-feature")) {
      card.remove();
    }
    for (const restore of restorers) restore();
  };
}

// ── Cards ───────────────────────────────────────────────────────────────────

function annotation(
  kind: "replaces" | "alters",
  archetype: string,
  ...content: Array<Node | string>
): HTMLElement {
  const node = element(
    "p",
    `archetype-annotation archetype-annotation--${kind}`,
  );
  node.append(
    element("span", "archetype-tag-word", archetype),
    " ",
    ...content,
  );
  return node;
}

function description(html: string): HTMLElement {
  const node = element("div", "entry-description");
  node.innerHTML = html;
  return node;
}

function replacesNote(
  feature: SwapFeature,
  names: SwapNames,
): HTMLElement | null {
  if (feature.replaces.length === 0) return null;
  const replaced = feature.replaces.map(names.base).join(", ");
  return annotation(
    "replaces",
    names.archetype(feature.archetypeId),
    `Replaces: ${replaced}`,
  );
}

/** The annotation and body that a feature's own card shows. */
function cardBody(
  feature: RenderedSwapFeature,
  names: SwapNames,
): HTMLElement[] {
  const note = replacesNote(feature, names);
  const body = description(feature.html);
  return note ? [note, body] : [body];
}

/** Write a feature's name, link target, and level into a class feature heading. */
function setHeading(heading: HTMLElement, feature: SwapFeature): void {
  const title = heading.querySelector(":scope > span:not(.talent-source)");
  const nameLink = title?.querySelector<HTMLAnchorElement>(
    ".class-feature-name-link",
  );
  if (nameLink) {
    if (feature.href) {
      nameLink.textContent = feature.name;
      nameLink.setAttribute("href", feature.href);
    } else {
      nameLink.replaceWith(document.createTextNode(feature.name));
    }
  } else {
    const name = Array.from(title?.childNodes ?? []).find(
      (node) => node.nodeType === Node.TEXT_NODE,
    );
    if (name) name.textContent = `${feature.name} `;
  }
  const level = heading.querySelector(".class-feature-level");
  if (level) level.textContent = ` ${levelLabel(feature.level)}`;
}

/** Turn a base feature card into the card of the feature that replaces it. */
function takeSlot(
  card: HTMLElement,
  feature: RenderedSwapFeature,
  names: SwapNames,
): void {
  card.id = feature.featureId;
  card.className = "class-feature class-feature--archetype";
  card.dataset.level = JSON.stringify(feature.level);
  for (const own of queryAll(card, ":scope > :not(.class-feature-heading)")) {
    own.remove();
  }
  const heading = card.querySelector<HTMLElement>(".class-feature-heading");
  if (!heading) return;
  setHeading(heading, feature);
  heading.querySelector(".talent-source")?.remove();
  heading.append(
    element(
      "span",
      "badge badge--archetype",
      names.archetype(feature.archetypeId),
    ),
  );
  heading.after(...cardBody(feature, names));
}

/** A new card with the markup (and scoped-style attributes) of a base card. */
function newCard(
  model: HTMLElement,
  feature: RenderedSwapFeature,
  names: SwapNames,
): HTMLElement {
  const card = model.cloneNode(false) as HTMLElement;
  card.id = feature.featureId;
  card.className =
    "class-feature dynamic-archetype-feature class-feature--archetype";
  card.dataset.level = JSON.stringify(feature.level);
  card.removeAttribute("data-name");
  card.removeAttribute("style");
  const heading = model
    .querySelector(".class-feature-heading")
    ?.cloneNode(true) as HTMLElement;
  setHeading(heading, feature);
  heading.querySelector(".talent-source")?.remove();
  heading.append(
    element(
      "span",
      "badge badge--archetype",
      names.archetype(feature.archetypeId),
    ),
  );
  card.append(heading, ...cardBody(feature, names));
  return card;
}

function cardLevel(card: HTMLElement): number {
  const levels = parseLevels(card.dataset.level);
  return levels.length > 0 ? Math.min(...levels) : 0;
}

interface PlacedCardEntry {
  card: HTMLElement;
  level: number;
}

/** Insert a card before the first card of a higher level and keep the tracked list sorted in DOM order. */
function insertByLevel(
  placed: PlacedCardEntry[],
  card: HTMLElement,
  level: number,
): void {
  const nextIndex = placed.findIndex((other) => other.level > level);
  if (nextIndex >= 0) {
    placed[nextIndex].card.before(card);
    placed.splice(nextIndex, 0, { card, level });
  } else {
    placed[placed.length - 1]?.card.after(card);
    placed.push({ card, level });
  }
}

function placeCards(
  root: ParentNode,
  cards: SwapCard<RenderedSwapFeature>[],
  baseCards: Map<string, HTMLElement>,
  names: SwapNames,
): void {
  const [first] = baseCards.values();
  if (!first) return;
  const model = first.cloneNode(true) as HTMLElement;
  const placed: PlacedCardEntry[] = queryAll(root, ".class-feature").map(
    (card) => ({ card, level: cardLevel(card) }),
  );
  const placedByCard = new Map(placed.map((entry) => [entry.card, entry]));
  for (const { feature, slot } of cards) {
    const card = slot ? baseCards.get(slot) : undefined;
    if (card) {
      takeSlot(card, feature, names);
      const entry = placedByCard.get(card);
      if (entry) entry.level = minLevel(feature.level);
    } else {
      const created = newCard(model, feature, names);
      insertByLevel(placed, created, minLevel(feature.level));
    }
  }
}

function alterationBody(
  alteration: SwapAlteration<RenderedSwapFeature>,
): HTMLElement {
  const body = element("div", "archetype-mod-body");
  if (alteration.reference) {
    body.append("See ", featureLink(alteration.feature), ".");
  } else {
    body.innerHTML = alteration.feature.html;
  }
  return body;
}

/**
 * Append one alteration to its card. The note under the heading says that the
 * base rules below are altered; the label on the block marks the new text.
 */
function addAlteration(
  root: ParentNode,
  host: HTMLElement,
  alteration: SwapAlteration<RenderedSwapFeature>,
  names: SwapNames,
): void {
  const { feature, hostId, targetId } = alteration;
  const archetype = names.archetype(feature.archetypeId);
  const target = hostId === targetId ? "this feature" : names.base(targetId);
  const block = element("div", "archetype-modification-block");
  const link = featureLink(feature);
  // A feature that only alters has no card, so its block takes the anchor.
  if (!alteration.reference) {
    block.id = root.querySelector(`#${escapeSelectorId(feature.featureId)}`)
      ? `${feature.featureId}--${targetId}`
      : feature.featureId;
    link.href = `#${block.id}`;
  }
  const note = annotation(
    "alters",
    archetype,
    `Alters ${target}. See `,
    link,
    " below.",
  );
  const notes = queryAll(host, ":scope > .archetype-annotation");
  const anchor =
    notes[notes.length - 1] ?? host.querySelector(".class-feature-heading");
  anchor?.after(note);

  block.append(
    annotation("alters", archetype, `Modification: ${feature.name}`),
    alterationBody(alteration),
  );
  host.classList.add("is-altered");
  host.append(block);
}

function applyCards(root: ParentNode, plan: Plan, names: SwapNames): void {
  const baseCards = new Map(
    queryAll(root, BASE_CARDS).map((card) => [card.id, card]),
  );
  placeCards(root, plan.cards, baseCards, names);
  for (const id of plan.hidden) {
    const card = baseCards.get(id);
    if (card) card.style.display = "none";
  }
  for (const alteration of plan.alterations) {
    const host = root.querySelector<HTMLElement>(
      `#${escapeSelectorId(alteration.hostId)}`,
    );
    if (host) addAlteration(root, host, alteration, names);
  }
}

// ── Page outlines ───────────────────────────────────────────────────────────

interface Outline {
  item: (id: string) => HTMLElement | null;
  /** Point an entry at a feature */
  retarget: (item: HTMLElement, feature: SwapFeature, title: string) => void;
  markAltered: (item: HTMLElement) => void;
}

function railOutline(list: HTMLElement): Outline {
  const label = (item: HTMLElement) =>
    item.querySelector<HTMLElement>(".toc-cat-link > span");
  return {
    item: (id) => {
      try {
        return list.querySelector<HTMLElement>(
          `.toc-category[data-toc-section="${escapeSelectorId(id)}"]`,
        );
      } catch {
        // Fallback for environments whose CSS selector parser rejects `\"` inside quoted attributes.
        return (
          queryAll(list, ".toc-category[data-toc-section]").find(
            (el) => el.getAttribute("data-toc-section") === id,
          ) ?? null
        );
      }
    },
    retarget: (item, feature, title) => {
      item.dataset.tocSection = feature.featureId;
      item.querySelector(".toc-sub-list")?.remove();
      item
        .querySelector(".toc-cat-link")
        ?.setAttribute("href", `#${feature.featureId}`);
      const text = element("span", "toc-archetype-text", feature.name);
      text.title = title;
      label(item)?.replaceChildren(text);
      const level = item.querySelector(".toc-cat-level");
      const first = minLevel(feature.level);
      if (level) level.textContent = `${first}${ordinal(first)}`;
    },
    markAltered: (item) => {
      label(item)?.append(
        " ",
        element("span", "toc-altered-badge", "(Altered)"),
      );
    },
  };
}

function mobileOutline(body: HTMLElement): Outline {
  return {
    item: (id) =>
      body.querySelector(
        `.sphere-mobile-toc-link[href="#${escapeSelectorId(id)}"]`,
      )?.parentElement ?? null,
    retarget: (item, feature) => {
      item.querySelector(".sphere-mobile-toc-sub")?.remove();
      const link = item.querySelector(".sphere-mobile-toc-link");
      link?.setAttribute("href", `#${feature.featureId}`);
      if (link) link.textContent = feature.name;
    },
    markAltered: () => {},
  };
}

/** An outline entry without sub-entries, copied from an existing one. */
function blankEntry(model: HTMLElement): HTMLElement {
  const entry = model.cloneNode(true) as HTMLElement;
  entry.classList.remove("is-active");
  entry.querySelector(".toc-sub-list, .sphere-mobile-toc-sub")?.remove();
  return entry;
}

/** Add entries for the new cards, in page order. */
function addOutlineEntries(
  root: ParentNode,
  outline: Outline,
  itemCache: Map<string, HTMLElement | null>,
  model: HTMLElement,
  cards: SwapCard<RenderedSwapFeature>[],
): void {
  const lookupItem = (id: string): HTMLElement | null => {
    if (itemCache.has(id)) return itemCache.get(id) ?? null;
    const found = outline.item(id);
    itemCache.set(id, found);
    return found;
  };
  const added = new Map(
    cards.map((card) => [card.feature.featureId, card.feature]),
  );
  const ids = queryAll(root, ".class-feature").map((card) => card.id);
  // Last card first, so each one finds the entry that must follow it.
  for (let index = ids.length - 1; index >= 0; index--) {
    const feature = added.get(ids[index]);
    if (!feature || lookupItem(feature.featureId)) continue;
    const entry = blankEntry(model);
    outline.retarget(entry, feature, "Archetype feature");
    let anchor: HTMLElement | null = null;
    for (let nextIdx = index + 1; nextIdx < ids.length; nextIdx++) {
      anchor = lookupItem(ids[nextIdx]);
      if (anchor) {
        anchor.before(entry);
        break;
      }
    }
    if (!anchor) {
      for (let prevIdx = index - 1; prevIdx >= 0; prevIdx--) {
        anchor = lookupItem(ids[prevIdx]);
        if (anchor) {
          anchor.after(entry);
          break;
        }
      }
    }
    itemCache.set(feature.featureId, entry);
  }
}

function applyOutline(
  root: ParentNode,
  outline: Outline,
  plan: Plan,
  names: SwapNames,
  baseIds: string[],
): void {
  const itemCache = new Map<string, HTMLElement | null>();
  const lookupItem = (id: string): HTMLElement | null => {
    if (itemCache.has(id)) return itemCache.get(id) ?? null;
    const found = outline.item(id);
    itemCache.set(id, found);
    return found;
  };
  const model = baseIds.map(lookupItem).find(Boolean);
  if (!model) return;
  const blank = blankEntry(model);
  for (const { feature, slot } of plan.cards) {
    const item = slot ? lookupItem(slot) : null;
    if (!item) continue;
    const replaced = feature.replaces.map(names.base).join(", ");
    outline.retarget(item, feature, `Replaces ${replaced}`);
    if (slot) itemCache.set(slot, null);
    itemCache.set(feature.featureId, item);
  }
  for (const id of plan.hidden) {
    lookupItem(id)?.remove();
    itemCache.set(id, null);
  }
  addOutlineEntries(root, outline, itemCache, blank, plan.cards);
  markAlteredItems(outline, lookupItem, plan);
}

/** A replaced entry gets no mark. It is still on the page if only some levels are replaced. */
function markAlteredItems(
  outline: Outline,
  lookupItem: (id: string) => HTMLElement | null,
  plan: Plan,
): void {
  for (const id of plan.altered.keys()) {
    const gone = plan.replaced.has(id) && !plan.kept.has(id);
    const item = gone ? null : lookupItem(id);
    if (item) outline.markAltered(item);
  }
}

// ── Whole page ──────────────────────────────────────────────────────────────

function isClassSkillsDelta(value: string): boolean {
  return (
    /\b(?:loses|gains|removes|adds|does not gain)\b/i.test(value) ||
    /\bclass skills?\b/i.test(value)
  );
}

const SAVE_OVERRIDE_KEYS = new Set([
  "fortSaveProgression",
  "refSaveProgression",
  "willSaveProgression",
]);

function formatOverrideValue(key: string, value: string): string {
  if (key === "hitDie") return value.replace(/^d/i, "");
  if (key === "skillRanks") {
    return value.replace(/\s*\+\s*Int(?:elligence)?\s+modifier$/i, "");
  }
  return value;
}

function applyClassOverrideEntry(
  root: ParentNode,
  key: string,
  value: string,
  archetype: string,
): void {
  if (key === "babProgression") {
    applyBabOverride(root, value, archetype);
    return;
  }
  if (SAVE_OVERRIDE_KEYS.has(key)) {
    applySaveOverride(root, key, value, archetype);
    return;
  }
  const target = root.querySelector(`#class-val-${escapeSelectorId(key)}`);
  if (!target) return;
  if (key === "classSkills" && isClassSkillsDelta(value)) {
    const note = element("span", "class-override-note");
    note.title = `Modified by ${archetype}`;
    note.textContent = value;
    target.append(note);
    return;
  }
  const text = element("span", "override-text");
  text.title = `Overridden by ${archetype}`;
  text.textContent = formatOverrideValue(key, value);
  target.replaceChildren(text);
}

function applyClassOverrides(
  root: ParentNode,
  features: readonly RenderedSwapFeature[],
  names: SwapNames,
): void {
  for (const feature of orderUniqueSwapFeatures(features)) {
    const archetype = names.archetype(feature.archetypeId);
    for (const [key, value] of Object.entries(feature.classOverrides)) {
      applyClassOverrideEntry(root, key, value, archetype);
    }
  }
}

/**
 * Apply a conflict-free set of archetype features to a class page that shows
 * its server markup.
 */
export function applyArchetypeSwap(
  root: ParentNode,
  features: readonly RenderedSwapFeature[],
  archetypeName: (id: string) => string,
): void {
  const baseCards = queryAll(root, BASE_CARDS);
  const baseNames = new Map(
    baseCards.map((card) => [card.id, card.dataset.name ?? card.id]),
  );
  const names: SwapNames = {
    archetype: archetypeName,
    base: (id) => baseNames.get(id) ?? id,
  };
  const listed = tableLevels(root, baseNames);
  const cardLevelsById = new Map<string, number[]>();
  for (const card of baseCards) {
    const levels = parseLevels(card.dataset.level);
    const prev = cardLevelsById.get(card.id);
    if (prev) prev.push(...levels);
    else cardLevelsById.set(card.id, levels);
  }
  // The card shows only the first level, so it counts if the table has none.
  const grantLevels = (id: string) =>
    listed.get(id) ?? cardLevelsById.get(id) ?? [];
  const baseLevels = new Map(
    baseCards.map((card) => {
      const levels = cardLevelsById.get(card.id) ?? [];
      return [card.id, levels.length > 0 ? Math.min(...levels) : 99];
    }),
  );
  const plan = planArchetypeSwap(
    new Set(baseNames.keys()),
    features,
    partlyReplaced(features, baseNames, grantLevels),
    baseLevels,
  );
  const list = root.querySelector<HTMLElement>(".toc-list");
  const body = root.querySelector<HTMLElement>(".sphere-mobile-toc-body");
  const outlines = [
    list && railOutline(list),
    body && mobileOutline(body),
  ].filter((outline): outline is Outline => Boolean(outline));

  applyClassOverrides(root, features, names);
  applyCards(root, plan, names);
  applyTableSwap(root, plan, names, baseNames);
  for (const outline of outlines) {
    applyOutline(root, outline, plan, names, [...baseNames.keys()]);
  }
}
