import { sourceSubAbility } from "@/lib/archetypeSwapTable";

/**
 * A feature link for the progression table. It keeps the source table's
 * sub-ability name, which the archetype swapper needs to pick a replacement.
 */
export function specialFeatureLink(
  featureId: string,
  featureName: string,
  sourceText: string | undefined,
): string {
  const sub = sourceSubAbility(sourceText, featureId, featureName);
  const data = sub
    ? ` data-sub-ability="${sub.replaceAll('"', "&quot;")}"`
    : "";
  return `<a href="#${featureId}" class="table-feature-link"${data}>${featureName}</a>`;
}
