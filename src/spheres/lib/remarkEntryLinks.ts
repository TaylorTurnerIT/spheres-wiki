// Spheres Wiki instantiation of `createRemarkEntryLinks`.
// Notice relative imports (`./entryDatabase.js`, `../../core/lib/remarkEntryLinks.js`)
// so `astro.config.mjs` can import this file directly in Node ESM before Vite aliases load.
import {
  autoLinkCorePrerequisites,
  createEntryResolvers,
  createRemarkEntryLinks,
  type EntryResolvers,
  parseCorePrerequisiteText,
} from "../../core/lib/remarkEntryLinks.js";
import {
  getEntryUrl,
  getEntryUrlByName,
  resolveEditionForFile,
} from "./entryDatabase.js";

export type { EntryResolvers };

const SPHERES_ENTRY_TYPES = [
  "talent",
  "feat",
  "sphere",
  "class",
  "class-feature",
  "ability",
  "article",
  "archetype",
  "archetype-feature",
  "class-trait",
  "tag",
  "magic-item",
  "drawback",
  "boon",
  "tradition",
] as const;

const defaultResolvers = createEntryResolvers(
  (type, name, base, system, sphere, edition) =>
    getEntryUrlByName(type, name, base, system, sphere, edition as any),
);

export function autoLinkPrerequisites(
  paraNode: any,
  base: string,
  resolvers: EntryResolvers = defaultResolvers,
) {
  return autoLinkCorePrerequisites(paraNode, base, resolvers);
}

export function parsePrerequisiteText(
  text: string,
  base: string,
  resolvers: EntryResolvers = defaultResolvers,
): any[] | null {
  return parseCorePrerequisiteText(text, base, resolvers);
}

const remarkEntryLinks = createRemarkEntryLinks({
  entryTypes: SPHERES_ENTRY_TYPES,
  typeAliases: { ability: "talent" },
  getEntryUrl: (type, id, base, system, edition) =>
    getEntryUrl(type, id, base, system, edition as any),
  getEntryUrlByName: (type, name, base, system, sphere, edition) =>
    getEntryUrlByName(type, name, base, system, sphere, edition as any),
  resolveEditionForFile,
});

export default remarkEntryLinks;
