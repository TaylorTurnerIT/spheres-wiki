// Spheres Wiki instantiation of `createRemarkEntryLinks`.
// Notice explicit extension / package subpath imports so `astro.config.mjs`
// can import this file directly in Node ESM before Vite aliases load.
import {
  autoLinkCorePrerequisites,
  createEntryResolvers,
  createRemarkEntryLinks,
  type EntryResolvers,
  type MdastNode,
  type MdastParagraphNode,
  parseCorePrerequisiteText,
} from "@spheres-wiki/core/lib/remarkEntryLinks.ts";
import type { PowerEdition } from "../types.ts";
import { SPHERES_ENTRY_TYPES as REGISTERED_ENTRY_TYPES } from "../wikiPlugins.js";
import {
  getEntryUrl,
  getEntryUrlByName,
  resolveEditionForFile,
} from "./entryDatabase.js";

export type { EntryResolvers };

const SPHERES_TYPE_ALIASES = { ability: "talent" } as const;
const SPHERES_ENTRY_TYPES = Array.from(
  new Set([...REGISTERED_ENTRY_TYPES, ...Object.keys(SPHERES_TYPE_ALIASES)]),
);

function asPowerEdition(edition?: string): PowerEdition | undefined {
  if (
    edition === "polished" ||
    edition === "ultimate" ||
    edition === "original"
  ) {
    return edition;
  }
  return undefined;
}

const defaultResolvers = createEntryResolvers(
  (type, name, base, system, sphere, edition) =>
    getEntryUrlByName(
      type,
      name,
      base,
      system,
      sphere,
      asPowerEdition(edition),
    ),
);

export function autoLinkPrerequisites(
  paraNode: MdastParagraphNode,
  base: string,
  resolvers: EntryResolvers = defaultResolvers,
): void {
  autoLinkCorePrerequisites(paraNode, base, resolvers);
}

export function parsePrerequisiteText(
  text: string,
  base: string,
  resolvers: EntryResolvers = defaultResolvers,
): MdastNode[] | null {
  return parseCorePrerequisiteText(text, base, resolvers);
}

const remarkEntryLinks = createRemarkEntryLinks({
  entryTypes: SPHERES_ENTRY_TYPES,
  typeAliases: SPHERES_TYPE_ALIASES,
  getEntryUrl: (type, id, base, system, edition) =>
    getEntryUrl(type, id, base, system, asPowerEdition(edition)),
  getEntryUrlByName: (type, name, base, system, sphere, edition) =>
    getEntryUrlByName(
      type,
      name,
      base,
      system,
      sphere,
      asPowerEdition(edition),
    ),
  resolveEditionForFile,
});

export default remarkEntryLinks;
