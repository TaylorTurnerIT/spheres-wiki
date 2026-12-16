import {
  matchBaseFeature,
  sourceSubAbility,
  splitCellText,
} from "@/pf1e/lib/archetypeSwapTable";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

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
  const data = sub ? ` data-sub-ability="${escapeHtml(sub)}"` : "";
  return `<a href="#${escapeHtml(featureId)}" class="table-feature-link"${data}>${escapeHtml(displayLabel)}</a>`;
}

function isCoveredByIncluded(
  part: string,
  featsAtLevel: ReadonlyArray<{ name: string }>,
): boolean {
  const lower = part.replaceAll("’", "'").toLowerCase();
  if (lower === "spell points") {
    return featsAtLevel.some((f) => f.name.toLowerCase() === "spell pool");
  }
  return featsAtLevel.some((f) => {
    const base = f.name
      .replace(/\s*\((?:ex|su|sp)\)$/i, "")
      .replaceAll("’", "'")
      .toLowerCase();
    return base.endsWith(` ${lower}`) || base.endsWith(` ${lower}s`);
  });
}

function appendSourceParts(
  links: string[],
  includedIds: Set<string>,
  featsAtLevel: ReadonlyArray<{ id: string; name: string }>,
  sourceText: string,
  baseNames: ReadonlyMap<string, string>,
): void {
  for (const part of splitCellText(sourceText)) {
    const matchedId = matchBaseFeature(part, baseNames);
    if (!matchedId) {
      if (!isCoveredByIncluded(part, featsAtLevel)) {
        links.push(escapeHtml(part));
      }
      continue;
    }
    if (includedIds.has(matchedId)) continue;
    includedIds.add(matchedId);
    const baseName = baseNames.get(matchedId) ?? matchedId;
    links.push(specialFeatureLink(matchedId, baseName, part, part));
  }
}

/**
 * Build the HTML for a Special progression-table cell, merging level-tagged
 * features with recurring or unlinked entries named in `specialSource`.
 */
export function buildSpecialCell(
  featsAtLevel: ReadonlyArray<{ id: string; name: string }>,
  sourceText: string | undefined,
  baseNames: ReadonlyMap<string, string>,
): string {
  const includedIds = new Set(featsAtLevel.map((feature) => feature.id));
  const links = featsAtLevel.map((feature) =>
    specialFeatureLink(feature.id, feature.name, sourceText),
  );
  if (sourceText) {
    appendSourceParts(links, includedIds, featsAtLevel, sourceText, baseNames);
  }
  return links.length > 0 ? links.join(", ") : "—";
}
