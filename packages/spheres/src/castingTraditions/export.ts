import { getEntryPlainText } from "./builderCoreHelpers";
import { summarizeTradition, type TraditionRulesConfig } from "./rules";
import type {
  EntryBodyFields,
  EntryRef,
  TraditionRuleStore,
  TraditionSelection,
} from "./types";

type ExportItem = {
  ref: EntryRef;
  entry: EntryBodyFields & { id: string; name: string; sphere?: string };
};

function appendDetailSection(
  lines: string[],
  heading: string,
  items: ExportItem[],
): void {
  if (items.length === 0) return;
  lines.push(`\n## ${heading}`);
  for (const { entry } of items) {
    const body = getEntryPlainText(entry);
    if (!body) continue;
    lines.push(`\n> ### ${entry.name}`);
    lines.push(
      body
        .split("\n")
        .map((l) => `> ${l}`)
        .join("\n"),
    );
  }
}

function formatRefs(refs: ExportItem[]): string {
  if (refs.length === 0) return "None";
  return refs
    .map(({ ref, entry }) => {
      const count = ref.count && ref.count > 1 ? ` x${ref.count}` : "";
      const option = ref.option ? ` (${ref.option})` : "";
      return `${entry.name}${count}${option}`;
    })
    .join(", ");
}

function serializeExportItem({ ref, entry }: ExportItem) {
  return {
    id: entry.id,
    name: entry.name,
    ...(entry.sphere ? { sphere: entry.sphere } : {}),
    count: ref.count ?? 1,
    ...(ref.option ? { option: ref.option } : {}),
    bodyHtml: entry.bodyHtml ?? "",
    bodyPlain: getEntryPlainText(entry),
  };
}

export function exportTraditionMarkdown(
  selection: TraditionSelection,
  data: TraditionRuleStore,
  detailed = false,
  rulesConfig?: TraditionRulesConfig,
): string {
  const summary = summarizeTradition(selection, data, rulesConfig);
  const { state } = summary;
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

  const boonDisplay = state.boons.length > 0 ? formatRefs(state.boons) : null;
  lines.push(
    `**Boons:** ${[boonDisplay, summary.bonusSpellPoints].filter(Boolean).join("; ") || "None"}`,
  );

  if (summary.manualGeneralDrawbackValue > 0) {
    lines.push(
      `**GM Drawback Adjustment:** +${summary.manualGeneralDrawbackValue}`,
    );
  }
  if (summary.manualBoonSlots > 0) {
    lines.push(`**GM Boon Slots Adjustment:** +${summary.manualBoonSlots}`);
  }
  if (summary.camOverride) {
    lines.push("**CAM Override:** Yes (GM)");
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
  data: TraditionRuleStore,
  rulesConfig?: TraditionRulesConfig,
): string {
  const summary = summarizeTradition(selection, data, rulesConfig);
  const { state } = summary;
  const notes = selection.notes?.trim();
  return JSON.stringify(
    {
      name: selection.name ?? "Custom Tradition",
      ...(notes ? { notes } : {}),
      cam: selection.cam,
      camOverride: summary.camOverride,
      manualDrawbackOverride: summary.manualGeneralDrawbackValue,
      manualBoonSlots: summary.manualBoonSlots,
      drawbacks: state.drawbacks.map(serializeExportItem),
      sphereDrawbacks: state.sphereDrawbacks.map(serializeExportItem),
      boons: state.boons.map(serializeExportItem),
      choices: selection.choices,
    },
    null,
    2,
  );
}
