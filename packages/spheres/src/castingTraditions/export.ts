import { stripHtml } from "./builderCoreHelpers";
import {
  bonusSpellPointFormula,
  buildTraditionState,
  calculateUnspentDrawbackValue,
  type TraditionRulesConfig,
} from "./rules";
import type { TraditionData, TraditionSelection } from "./types";

type EntryWithBody = {
  entry: { name: string };
  ref: { count?: number; option?: string };
};

function resolveEntryPlainText(entry: {
  bodyPlain?: string;
  bodyHtml?: string;
}): string {
  if (entry.bodyPlain) return entry.bodyPlain;
  if (entry.bodyHtml) return stripHtml(entry.bodyHtml);
  return "";
}

function appendDetailSection(
  lines: string[],
  heading: string,
  items: Array<EntryWithBody>,
): void {
  if (items.length === 0) return;
  lines.push(`\n## ${heading}`);
  for (const { entry } of items) {
    const body = resolveEntryPlainText(entry as any);
    if (!body) continue;
    lines.push(`\n> ### ${entry.name}`);
    lines.push(
      body
        .split("\n")
        .map((l: string) => `> ${l}`)
        .join("\n"),
    );
  }
}

function formatRefs(
  refs: Array<{
    ref: { count?: number; option?: string };
    entry: { name: string; bodyPlain?: string };
  }>,
): string {
  if (refs.length === 0) return "None";
  return refs
    .map(({ ref, entry }) => {
      const count = ref.count && ref.count > 1 ? ` x${ref.count}` : "";
      const option = ref.option ? ` (${ref.option})` : "";
      return `${entry.name}${count}${option}`;
    })
    .join(", ");
}

export function exportTraditionMarkdown(
  selection: TraditionSelection,
  data: TraditionData,
  detailed = false,
  rulesConfig?: TraditionRulesConfig,
): string {
  const state = buildTraditionState(selection, data);
  const notes = selection.notes?.trim();
  const lines = [
    `# ${selection.name || "Custom Tradition"}`,
    ...(notes ? ["", notes, ""] : []),
    `**Casting Ability Modifier:** ${selection.cam?.toUpperCase() ?? "Choose one"}`,
    `**Drawbacks:** ${formatRefs(state.drawbacks)}`,
  ];

  if (state.sphereDrawbacks.length > 0) {
    lines.push(
      `**Sphere-Specific Drawbacks:** ${formatRefs(state.sphereDrawbacks)}`,
    );
  }

  const unspent = calculateUnspentDrawbackValue(state);
  const spellPointBoon = bonusSpellPointFormula(unspent, rulesConfig);
  const boonDisplay = state.boons.length > 0 ? formatRefs(state.boons) : null;
  lines.push(
    `**Boons:** ${[boonDisplay, spellPointBoon].filter(Boolean).join("; ") || "None"}`,
  );

  if (selection.camOverride) {
    lines.push(`**CAM Override:** Yes (GM)`);
  }

  if (detailed) {
    appendDetailSection(lines, "Drawbacks", state.drawbacks);
    appendDetailSection(
      lines,
      "Sphere-Specific Drawbacks",
      state.sphereDrawbacks,
    );
    appendDetailSection(lines, "Boons", state.boons);
  }

  return `${lines.join("\n")}\n`;
}

export function exportTraditionJson(
  selection: TraditionSelection,
  data: TraditionData,
): string {
  const state = buildTraditionState(selection, data);
  const notes = selection.notes?.trim();
  return JSON.stringify(
    {
      name: selection.name ?? "Custom Tradition",
      ...(notes ? { notes } : {}),
      cam: selection.cam,
      camOverride: selection.camOverride ?? false,
      manualDrawbackOverride: selection.manualGeneralDrawbackValue ?? 0,
      manualBoonSlots: selection.manualBoonSlots ?? 0,
      drawbacks: state.drawbacks.map(({ ref, entry }) => ({
        id: entry.id,
        name: entry.name,
        count: ref.count ?? 1,
        option: ref.option,
        bodyHtml: (entry as any).bodyHtml ?? "",
        bodyPlain: resolveEntryPlainText(entry as any),
      })),
      sphereDrawbacks: state.sphereDrawbacks.map(({ ref, entry }) => ({
        id: entry.id,
        name: entry.name,
        sphere: entry.sphere,
        count: ref.count ?? 1,
        option: ref.option,
        bodyHtml: (entry as any).bodyHtml ?? "",
        bodyPlain: resolveEntryPlainText(entry as any),
      })),
      boons: state.boons.map(({ ref, entry }) => ({
        id: entry.id,
        name: entry.name,
        count: ref.count ?? 1,
        option: ref.option,
        bodyHtml: (entry as any).bodyHtml ?? "",
        bodyPlain: resolveEntryPlainText(entry as any),
      })),
      choices: selection.choices,
    },
    null,
    2,
  );
}
