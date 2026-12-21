// Server/build-only serialization for `/power/casting-traditions/builder-data.json`.
// Keep client-safe preference filtering in `./builderFilter.ts` to avoid mixed barrels.

import {
  type ClientBoon,
  type ClientDrawback,
  type ClientTradition,
  stripBodyHtml,
} from "@spheres-wiki/spheres/castingTraditions/builderCoreHelpers";
import { canonicalSphereId } from "@spheres-wiki/spheres/lib/canonicalSphereId";
import {
  classifyEntryProvenance,
  compactProvenance,
} from "@/spheres/lib/contentPreferences";
import type {
  BookMeta,
  BoonEntry,
  DrawbackEntry,
  SphereEntry,
  TraditionEntry,
} from "@/spheres/types";

type SphereCanonicalLookup = Map<
  string,
  Pick<SphereEntry, "id" | "canonicalId">
>;

function powerEntryProvenance(
  entry: Pick<
    DrawbackEntry | BoonEntry | TraditionEntry,
    "sourceBook" | "edition"
  >,
  bookMetaMap: Map<string, BookMeta>,
  supersededByPolished = false,
): string | undefined {
  return compactProvenance(
    classifyEntryProvenance(
      bookMetaMap.get(entry.sourceBook),
      entry.edition,
      "power",
      { supersededByPolished },
    ),
  );
}

function resolveCanonicalSphere(
  sphereId: string,
  explicitCanonical: string | undefined,
  sphereById?: SphereCanonicalLookup,
): string {
  const sphere = sphereById?.get(sphereId);
  return canonicalSphereId(
    sphere?.id ?? sphereId,
    explicitCanonical ?? sphere?.canonicalId,
  );
}

function normalizeDrawbackSpheres(
  entry: DrawbackEntry,
  sphereById?: SphereCanonicalLookup,
): {
  sphere?: string;
  spheres?: string[];
} {
  const sphere = entry.sphere
    ? resolveCanonicalSphere(entry.sphere, entry.canonicalSphere, sphereById)
    : undefined;
  const spheres =
    entry.spheres && entry.spheres.length > 0
      ? entry.spheres.map((id) =>
          resolveCanonicalSphere(id, undefined, sphereById),
        )
      : undefined;
  return {
    ...(sphere ? { sphere } : {}),
    ...(spheres ? { spheres } : {}),
  };
}

const BUILDER_SNIPPET_LIMIT = 200;

function toSnippet(bodyHtml: string): string | undefined {
  const plain = stripBodyHtml(bodyHtml);
  return plain ? plain.slice(0, BUILDER_SNIPPET_LIMIT) : undefined;
}

function optionalArray<T>(value: readonly T[] | undefined): T[] | undefined {
  return value && value.length > 0 ? [...value] : undefined;
}

export function serializeDrawback(
  entry: DrawbackEntry,
  bodyHtml: string,
  bookMetaMap: Map<string, BookMeta>,
  sphereById?: SphereCanonicalLookup,
  supersededByPolished?: boolean,
): ClientDrawback {
  const provenance = powerEntryProvenance(
    entry,
    bookMetaMap,
    supersededByPolished,
  );
  const { sphere, spheres } = normalizeDrawbackSpheres(entry, sphereById);
  const snippet = toSnippet(bodyHtml);
  const tags = optionalArray(entry.tags);
  const choices = optionalArray(entry.choices);
  const incompatible = optionalArray(entry.incompatible);
  const rules = optionalArray(entry.rules);
  return {
    id: entry.id,
    name: entry.name,
    drawbackKind: entry.drawbackKind,
    drawbackValue: entry.drawbackValue,
    sourceBookTitle:
      bookMetaMap.get(entry.sourceBook)?.title ?? entry.sourceBook,
    ...(snippet ? { snippet } : {}),
    ...(sphere ? { sphere } : {}),
    ...(spheres ? { spheres } : {}),
    ...(provenance ? { provenance } : {}),
    ...(tags ? { tags } : {}),
    ...(choices ? { choices } : {}),
    ...(entry.requires ? { requires: entry.requires } : {}),
    ...(incompatible ? { incompatible } : {}),
    ...(rules ? { rules } : {}),
    ...(entry.buyoff ? { buyoff: entry.buyoff } : {}),
  };
}

export function serializeBoon(
  entry: BoonEntry,
  bodyHtml: string,
  bookMetaMap: Map<string, BookMeta>,
  supersededByPolished?: boolean,
): ClientBoon {
  const provenance = powerEntryProvenance(
    entry,
    bookMetaMap,
    supersededByPolished,
  );
  const snippet = toSnippet(bodyHtml);
  const tags = optionalArray(entry.tags);
  const choices = optionalArray(entry.choices);
  const incompatible = optionalArray(entry.incompatible);
  const rules = optionalArray(entry.rules);
  return {
    id: entry.id,
    name: entry.name,
    boonCost: entry.boonCost,
    sourceBookTitle:
      bookMetaMap.get(entry.sourceBook)?.title ?? entry.sourceBook,
    ...(snippet ? { snippet } : {}),
    ...(provenance ? { provenance } : {}),
    ...(tags ? { tags } : {}),
    ...(choices ? { choices } : {}),
    ...(entry.requires ? { requires: entry.requires } : {}),
    ...(incompatible ? { incompatible } : {}),
    ...(rules ? { rules } : {}),
  };
}

export function serializeTradition(
  entry: TraditionEntry,
  bookMetaMap: Map<string, BookMeta>,
  supersededByPolished?: boolean,
): ClientTradition {
  const provenance = powerEntryProvenance(
    entry,
    bookMetaMap,
    supersededByPolished,
  );
  const sphereDrawbacks = optionalArray(entry.sphereDrawbacks);
  const choices = optionalArray(entry.choices);
  const choiceSelections =
    entry.choiceSelections && Object.keys(entry.choiceSelections).length > 0
      ? entry.choiceSelections
      : undefined;
  const rules = optionalArray(entry.rules);
  return {
    id: entry.id,
    name: entry.name,
    traditionKind: entry.traditionKind,
    cam: entry.cam,
    drawbacks: entry.drawbacks ?? [],
    boons: entry.boons ?? [],
    ...(sphereDrawbacks ? { sphereDrawbacks } : {}),
    ...(provenance ? { provenance } : {}),
    ...(choices ? { choices } : {}),
    ...(choiceSelections ? { choiceSelections } : {}),
    ...(rules ? { rules } : {}),
  };
}
