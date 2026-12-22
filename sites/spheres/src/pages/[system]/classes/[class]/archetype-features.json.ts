import { url } from "@spheres-wiki/core/lib/url";
import { buildSwapFeaturePayload } from "@spheres-wiki/pf1e/lib/archetypeSwapFeatures";
import {
  buildArchetypeFeatureHrefs,
  type Pf1eClassPageProps,
  type StandardArchetype,
} from "@spheres-wiki/pf1e/lib/classPageRoutes";
import { resolveEntryEdition } from "@spheres-wiki/pf1e/lib/pf1eEntryHelpers";
import type { APIRoute } from "astro";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import { buildSpheresClassStaticPaths } from "@/spheres/lib/classStaticPaths";
import type { EditionInfo } from "@/spheres/lib/editionCounterparts";
import {
  renderMarkdownFragment,
  stripBodySource,
} from "@/spheres/lib/renderBody";
import type {
  ArchetypeEntry,
  ArchetypeFeatureEntry,
  BookMeta,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  TagEntry,
} from "@/spheres/types";

type Props = Pf1eClassPageProps<
  EditionInfo,
  ClassEntry,
  ClassFeatureEntry,
  ClassTraitEntry,
  ArchetypeEntry,
  ArchetypeFeatureEntry,
  BookMeta,
  TagEntry
>;

export async function getStaticPaths() {
  const paths = await buildSpheresClassStaticPaths();
  return paths.filter((entry) => entry.props.archetypeFeatures.length > 0);
}

export const GET: APIRoute = async ({ props }) => {
  const {
    cls,
    bookMetaMap,
    archetypes = [],
    archetypeFeatures = [],
    archetypeFeatureCollEntries = new Map(),
  } = props as Props;

  const classEdition = resolveEntryEdition(
    cls,
    bookMetaMap,
    spheresEntryPolicy,
  );

  const renderedEntries = await Promise.all(
    archetypeFeatures.map(async (feature): Promise<[string, string]> => {
      const collEntry = archetypeFeatureCollEntries.get(feature.id);
      const cleanBody = collEntry?.body ? stripBodySource(collEntry.body) : "";
      if (!cleanBody) return [feature.id, ""];
      const featureBook = bookMetaMap.get(feature.sourceBook);
      const edition = feature.edition ?? featureBook?.edition ?? classEdition;
      const html = await renderMarkdownFragment(cleanBody, {
        edition,
        system: feature.system,
        minHeadingDepth: 3,
        headingIdPrefix: feature.id,
      });
      return [feature.id, html];
    }),
  );

  const standardArchetypes = archetypes
    .filter(
      (opt): opt is StandardArchetype<ArchetypeEntry> =>
        opt.kind === "archetype",
    )
    .map((opt) => opt.entry);

  const renderedHtmlById = new Map(renderedEntries);
  const hrefs = buildArchetypeFeatureHrefs(
    cls,
    standardArchetypes,
    archetypeFeatures,
    url,
  );
  const payload = buildSwapFeaturePayload(
    archetypeFeatures,
    standardArchetypes,
    hrefs,
    renderedHtmlById,
  );

  return new Response(JSON.stringify(payload), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
