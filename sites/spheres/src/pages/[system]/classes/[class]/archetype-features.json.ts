import { url } from "@spheres-wiki/core/lib/url";
import { buildSwapFeaturePayload } from "@spheres-wiki/pf1e/lib/archetypeSwapFeatures";
import {
  buildArchetypeFeatureHrefs,
  type Pf1eClassPageProps,
} from "@spheres-wiki/pf1e/lib/classPageRoutes";
import type { APIRoute } from "astro";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import { buildSpheresClassStaticPaths } from "@/spheres/lib/classStaticPaths";
import type { EditionInfo } from "@/spheres/lib/editionCounterparts";
import { renderMarkdownFragment } from "@/spheres/lib/renderBody";

type Props = Pf1eClassPageProps<EditionInfo>;

export async function getStaticPaths() {
  const paths = await buildSpheresClassStaticPaths();
  return paths.filter((entry) => entry.props.archetypeFeatures.length > 0);
}

export const GET: APIRoute = async ({ props }) => {
  const {
    cls,
    sourceBook,
    bookMetaMap,
    archetypes = [],
    archetypeFeatures = [],
    archetypeFeatureCollEntries = new Map(),
  } = props as Props;

  const classEdition = spheresEntryPolicy.resolveEntryEdition?.({
    sourceBook,
    entryEdition: cls.edition,
    system: cls.system,
  });

  const renderedEntries = await Promise.all(
    archetypeFeatures.map(async (feature): Promise<[string, string]> => {
      const collEntry = archetypeFeatureCollEntries.get(feature.id);
      if (!collEntry?.body) return [feature.id, ""];
      const featureBook = bookMetaMap.get(feature.sourceBook);
      const edition = feature.edition ?? featureBook?.edition ?? classEdition;
      const html = await renderMarkdownFragment(collEntry.body, { edition });
      return [feature.id, html];
    }),
  );

  const renderedHtmlById = new Map(renderedEntries);
  const hrefs = buildArchetypeFeatureHrefs(
    cls,
    archetypes,
    archetypeFeatures,
    url,
  );
  const payload = buildSwapFeaturePayload(
    archetypeFeatures,
    archetypes,
    hrefs,
    renderedHtmlById,
  );

  return new Response(JSON.stringify(payload), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
