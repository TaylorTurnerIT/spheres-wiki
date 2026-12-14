import {
  matchBaseFeature,
  sourceSubAbility,
  splitCellText,
} from "@/lib/archetypeSwapTable";

/**
 * A feature link for the progression table. It keeps the source table's
 * sub-ability name, which the archetype swapper needs to pick a replacement.
 */
function specialFeatureLink(
  featureId: string,
  featureName: string,
  sourceText: string | undefined,
  displayLabel = featureName,
): string {
  const sub = sourceSubAbility(sourceText, featureId, featureName);
  const data = sub
    ? ` data-sub-ability="${sub.replaceAll('"', "&quot;")}"`
    : "";
  return `<a href="#${featureId}" class="table-feature-link"${data}>${displayLabel}</a>`;
}

/**
 * Build the HTML for a Special progression-table cell, merging level-tagged
 * features with recurring base features named in `specialSource`.
 */
export function buildSpecialCell(
  featsAtLevel: ReadonlyArray<{ id: string; name: string }>,
  sourceText: string | undefined,
  baseNames: ReadonlyMap<string, string>,
): string {
  if (featsAtLevel.length === 0) return sourceText || "—";
  const includedIds = new Set(featsAtLevel.map((feature) => feature.id));
  const links = featsAtLevel.map((feature) =>
    specialFeatureLink(feature.id, feature.name, sourceText),
  );
  for (const part of splitCellText(sourceText ?? "")) {
    const matchedId = matchBaseFeature(part, baseNames);
    if (!matchedId || includedIds.has(matchedId)) continue;
    includedIds.add(matchedId);
    const baseName = baseNames.get(matchedId) ?? matchedId;
    links.push(specialFeatureLink(matchedId, baseName, part, part));
  }
  return links.join(", ");
}
