/**
 * Progression table side of the archetype swapper. The Special column holds
 * either feature links or, at levels that no feature entry lists, plain text
 * such as "Channel energy 2d6".
 */
import {
  boundLevels,
  pickReplacers,
  SHORT_BASE_ALIASES,
  type SwapFeature,
  type SwapPlan,
} from "./archetypeSwap";
import {
  computeBAB,
  computeSave,
  formatBAB,
  formatSave,
} from "./classProgression";

interface CellNames {
  archetype: (id: string) => string;
  base: (id: string) => string;
}

interface CellEntry {
  /** Base feature that the entry names, if any */
  baseId?: string;
  node: Node;
}

const ABILITY_TYPE_RE = /\s*\((?:ex|su|sp)\)$/i;
/** A sub-ability, such as "Dragon bond (wings)" */
const QUALIFIED_RE = /^[^()]+\([^()]+\)/;

/** A feature with its compiled rules text */
type RulesFeature = SwapFeature & { html: string };

/** Split a plain cell on the commas that are not inside parentheses. */
export function splitCellText(text: string): string[] {
  return text
    .split(/,(?![^()]*\))/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function startsWithName(text: string, name: string): boolean {
  if (!text.startsWith(name)) return false;
  return !/^[a-z]/.test(text.slice(name.length));
}

function matchedNameLength(text: string, name: string): number | null {
  if (startsWithName(text, name)) return name.length;
  const singular = name.endsWith("s") ? name.slice(0, -1) : null;
  if (singular && startsWithName(text, singular)) return singular.length;
  const plural = `${name}s`;
  if (startsWithName(text, plural)) return plural.length;
  return null;
}

function normalizeFeatureText(text: string): string {
  return text.replaceAll("’", "'").toLowerCase();
}

function candidateNamesFor(baseName: string): string[] {
  const stripped = normalizeFeatureText(baseName.replace(ABILITY_TYPE_RE, ""));
  const singularKey = stripped.endsWith("s") ? stripped.slice(0, -1) : stripped;
  const aliases = SHORT_BASE_ALIASES[singularKey] ?? [];
  return [stripped, ...aliases];
}

function bestCandidateLength(entry: string, baseName: string): number | null {
  let best: number | null = null;
  for (const name of candidateNamesFor(baseName)) {
    const length = matchedNameLength(entry, name);
    if (length !== null && (best === null || length > best)) best = length;
  }
  return best;
}

/** The base feature that a plain cell entry names; the longest name wins. */
export function matchBaseFeature(
  text: string,
  baseNames: ReadonlyMap<string, string>,
): string | undefined {
  const entry = normalizeFeatureText(text);
  let match: { id: string; length: number } | undefined;
  for (const [id, baseName] of baseNames) {
    const length = bestCandidateLength(entry, baseName);
    if (length === null) continue;
    if (length > (match?.length ?? 0)) match = { id, length };
  }
  return match?.id;
}

/**
 * The source table's name for a feature's sub-ability at one level, such as
 * "Dragon bond (wings)". A rendered link shows only the feature name.
 */
export function sourceSubAbility(
  sourceText: string | undefined,
  featureId: string,
  featureName: string,
): string | undefined {
  const names = new Map([[featureId, featureName]]);
  const entry = splitCellText(sourceText ?? "").find((part) =>
    matchBaseFeature(part, names),
  );
  return QUALIFIED_RE.exec(entry ?? "")?.[0];
}

/** The replacers whose rules text names the entry's sub-ability, if any do. */
function namingReplacers<F extends RulesFeature>(
  replacers: readonly F[],
  node: Node,
): readonly F[] {
  const entry =
    (node instanceof Element && node.getAttribute("data-sub-ability")) ||
    (node.textContent ?? "");
  const name = QUALIFIED_RE.exec(entry)?.[0].toLowerCase();
  if (!name) return replacers;
  const named = replacers.filter((f) => f.html.toLowerCase().includes(name));
  return named.length > 0 ? named : replacers;
}

function textNodeEntries(
  text: string,
  baseNames: ReadonlyMap<string, string>,
): CellEntry[] {
  return splitCellText(text).map((part) => ({
    baseId: matchBaseFeature(part, baseNames),
    node: document.createTextNode(part),
  }));
}

function cellEntries(
  cell: Element,
  baseNames: ReadonlyMap<string, string>,
): CellEntry[] {
  const entries: CellEntry[] = [];
  for (const child of Array.from(cell.childNodes)) {
    if (child instanceof Element && child.matches("a.table-feature-link")) {
      entries.push({
        baseId: child.getAttribute("href")?.slice(1),
        node: child,
      });
    } else if (child.nodeType === Node.TEXT_NODE) {
      entries.push(...textNodeEntries(child.textContent ?? "", baseNames));
    }
  }
  return entries;
}

function replacementLink(feature: SwapFeature, names: CellNames): Node {
  const link = document.createElement("a");
  link.href = `#${feature.featureId}`;
  link.className = "table-feature-link table-archetype-feature";
  const replaced = feature.replaces.map(names.base).join(", ");
  link.title = `${names.archetype(feature.archetypeId)} replaces ${replaced}`;
  link.textContent = feature.name;
  return link;
}

function alteredEntry(
  entry: Node,
  alterers: readonly SwapFeature[],
  names: CellNames,
): Node {
  const fragment = document.createDocumentFragment();
  fragment.append(entry);
  for (const id of new Set(alterers.map((f) => f.archetypeId))) {
    const badge = document.createElement("span");
    badge.className = "table-altered-badge";
    badge.title = `Altered by ${names.archetype(id)}`;
    badge.textContent = ` (${names.archetype(id)} Altered)`;
    fragment.append(badge);
  }
  return fragment;
}

/** The replacers that take this base feature at this level. */
function replacersAt<F extends RulesFeature>(
  replacers: readonly F[],
  level: number,
  baseName: string,
): F[] {
  const tagged = replacers.map((f) => ({
    feature: f,
    bound: boundLevels(f.html, baseName),
  }));
  const exactBound = tagged.filter(({ bound }) => bound.includes(level));
  if (exactBound.length > 0) return exactBound.map(({ feature }) => feature);
  return tagged
    .filter(({ bound }) => bound.length === 0)
    .map(({ feature }) => feature);
}

function pickReplacersByArchetype<F extends RulesFeature>(
  named: readonly F[],
  level: number,
): F[] {
  const byArchetype = new Map<string, F[]>();
  for (const feature of named) {
    const group = byArchetype.get(feature.archetypeId);
    if (group) group.push(feature);
    else byArchetype.set(feature.archetypeId, [feature]);
  }
  return [...byArchetype.values()].flatMap((group) =>
    pickReplacers(group, level),
  );
}

function swapCell<F extends RulesFeature>(
  cell: Element,
  level: number,
  plan: SwapPlan<F>,
  names: CellNames,
  baseNames: ReadonlyMap<string, string>,
): void {
  const entries = cellEntries(cell, baseNames);
  const touched = entries.some(
    ({ baseId = "" }) => plan.replaced.has(baseId) || plan.altered.has(baseId),
  );
  if (!touched) return;

  const listed = new Set<string>();
  const nodes = entries.flatMap(({ baseId = "", node }) => {
    const replacers = replacersAt(
      plan.replaced.get(baseId) ?? [],
      level,
      baseNames.get(baseId) ?? baseId,
    );
    if (replacers.length === 0) {
      const alterers = plan.altered.get(baseId);
      return [alterers ? alteredEntry(node, alterers, names) : node];
    }
    const named = namingReplacers(replacers, node);
    const fresh = pickReplacersByArchetype(named, level).filter(
      (f) => !listed.has(f.featureId),
    );
    for (const feature of fresh) listed.add(feature.featureId);
    return fresh.map((feature) => replacementLink(feature, names));
  });
  cell.replaceChildren(
    ...nodes.flatMap((node, index) => (index > 0 ? [", ", node] : [node])),
  );
}

interface ProgressionTable {
  table: HTMLElement;
  headers: string[];
  rows: Element[];
}

function readProgressionTable(root: ParentNode): ProgressionTable | null {
  const table = root.querySelector<HTMLElement>(".class-progression-table");
  if (!table) return null;
  const headers = Array.from(table.querySelectorAll("thead th"), (th) =>
    (th.textContent ?? "").trim(),
  );
  const rows = Array.from(table.querySelectorAll("tbody tr"));
  return { table, headers, rows };
}

function columnCellsFromIndex(
  rows: readonly Element[],
  colIndex: number,
): { level: number; cell: Element }[] {
  if (colIndex < 0) return [];
  return rows.flatMap((row, index) => {
    const cell = row.children[colIndex];
    return cell ? [{ level: index + 1, cell }] : [];
  });
}

function columnCellsMatching(
  table: ProgressionTable,
  headerPattern: RegExp,
): { level: number; cell: Element }[] {
  const colIndex = table.headers.findIndex((text) => headerPattern.test(text));
  return columnCellsFromIndex(table.rows, colIndex);
}

/** The Special cell of each level; row N of the table body is level N. */
function specialCells(
  table: ProgressionTable,
): { level: number; cell: Element }[] {
  return columnCellsMatching(table, /special/i);
}

const VALID_BAB_PROGRESSIONS = new Set(["full", "3/4", "half"]);
const VALID_SAVE_PROGRESSIONS = new Set(["good", "poor"]);
const SAVE_HEADER_PATTERNS: Record<string, RegExp> = {
  fortSaveProgression: /fort\s*save/i,
  refSaveProgression: /ref\s*save/i,
  willSaveProgression: /will\s*save/i,
};

function setOverrideCellText(
  cell: Element,
  value: string,
  archetypeName: string,
): void {
  const text = document.createElement("span");
  text.className = "override-text";
  text.title = `Overridden by ${archetypeName}`;
  text.textContent = value;
  cell.replaceChildren(text);
}

/** Rewrite the Base Attack Bonus column when an archetype overrides BAB progression. */
export function applyBabOverride(
  root: ParentNode,
  progression: string,
  archetypeName: string,
): void {
  if (!VALID_BAB_PROGRESSIONS.has(progression)) return;
  const table = readProgressionTable(root);
  if (!table) return;
  for (const { level, cell } of columnCellsMatching(
    table,
    /^(?:base attack bonus|bab)$/i,
  )) {
    setOverrideCellText(
      cell,
      formatBAB(computeBAB(level, progression)),
      archetypeName,
    );
  }
}

/** Rewrite a Fort/Ref/Will save column when an archetype overrides that save progression. */
export function applySaveOverride(
  root: ParentNode,
  overrideKey: string,
  progression: string,
  archetypeName: string,
): void {
  const headerPattern = SAVE_HEADER_PATTERNS[overrideKey];
  if (!headerPattern || !VALID_SAVE_PROGRESSIONS.has(progression)) return;
  const table = readProgressionTable(root);
  if (!table) return;
  const isPrestige = table.table.dataset.isPrestige === "true";
  for (const { level, cell } of columnCellsMatching(table, headerPattern)) {
    setOverrideCellText(
      cell,
      formatSave(computeSave(level, progression, isPrestige)),
      archetypeName,
    );
  }
}

function progressionColumnLevels(
  cells: { level: number; cell: Element }[],
): number[] {
  const granted: number[] = [];
  let prev = 0;
  for (const { level, cell } of cells) {
    const text = (cell.textContent ?? "").trim();
    const match = text.match(/(\d+)/);
    if (!match) continue;
    const value = Number(match[1]);
    if (value > prev || (level === 1 && text.includes("+"))) {
      granted.push(level);
    }
    if (value > prev) prev = value;
  }
  return granted;
}

function addDedicatedColumnLevels(
  table: ProgressionTable,
  baseNames: ReadonlyMap<string, string>,
  levels: Map<string, number[]>,
): void {
  const headers = table.headers.map(normalizeFeatureText);
  for (const [id, baseName] of baseNames) {
    if ((levels.get(id)?.length ?? 0) > 1) continue;
    const clean = normalizeFeatureText(baseName.replace(ABILITY_TYPE_RE, ""));
    const colIndex = headers.indexOf(clean);
    if (colIndex < 0) continue;
    const granted = progressionColumnLevels(
      columnCellsFromIndex(table.rows, colIndex),
    );
    if (granted.length > 0) levels.set(id, granted);
  }
}

/** The levels at which the table lists each base feature. */
export function tableLevels(
  root: ParentNode,
  baseNames: ReadonlyMap<string, string>,
): Map<string, number[]> {
  const levels = new Map<string, number[]>();
  const table = readProgressionTable(root);
  if (!table) return levels;
  for (const { level, cell } of specialCells(table)) {
    for (const { baseId = "" } of cellEntries(cell, baseNames)) {
      levels.set(baseId, [...(levels.get(baseId) ?? []), level]);
    }
  }
  addDedicatedColumnLevels(table, baseNames, levels);
  return levels;
}

/** Rewrite the Special column. */
export function applyTableSwap<F extends RulesFeature>(
  root: ParentNode,
  plan: SwapPlan<F>,
  names: CellNames,
  baseNames: ReadonlyMap<string, string>,
): void {
  const table = readProgressionTable(root);
  if (!table) return;
  for (const { level, cell } of specialCells(table)) {
    swapCell(cell, level, plan, names, baseNames);
  }
}
