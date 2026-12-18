import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  addToEditionBucket,
  createEntryLinkIndex,
  type EditionBucket,
  pickEditionFromBucket,
} from "@spheres-wiki/core/content/entryLinkIndex";
import { canonicalSphereId } from "@/spheres/lib/entryIdentity";
import { SPHERES_EDITION_POLICY } from "@/spheres/plugins/spheresPlugin";
import type { PowerEdition } from "@/spheres/types";
import {
  SPHERES_KNOWN_SYSTEMS,
  SPHERES_PLUGIN_REGISTRY,
  SPHERES_ROUTABLE_SYSTEMS,
  STAGED_SYSTEMS,
} from "@/spheres/wikiPlugins";

export { addToEditionBucket };

// Prefer the source tree so bundled Astro prerender chunks can resolve content.
const _moduleDir = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_CONTENT_DIR = path.resolve(process.cwd(), "src/content");
const DEFAULT_CONTENT_DIR = fs.existsSync(SOURCE_CONTENT_DIR)
  ? SOURCE_CONTENT_DIR
  : path.resolve(_moduleDir, "../../content");

const defaultIndex = createEntryLinkIndex({
  contentDir: DEFAULT_CONTENT_DIR,
  registry: SPHERES_PLUGIN_REGISTRY,
  knownSystems: SPHERES_KNOWN_SYSTEMS,
  routableSystems: SPHERES_ROUTABLE_SYSTEMS,
  stagedSystems: STAGED_SYSTEMS,
  canonicalSphereId,
});

export function pickFromBucket(
  bucket: EditionBucket | undefined,
  edition?: PowerEdition,
): any {
  return pickEditionFromBucket(
    bucket,
    edition,
    SPHERES_EDITION_POLICY.bucketFallbackOrder,
    SPHERES_EDITION_POLICY.defaultBucketFallbackOrder,
  );
}

export function resolveEditionForFile(
  filePath?: string,
): PowerEdition | undefined {
  return defaultIndex.resolveEditionForFile(filePath) as
    | PowerEdition
    | undefined;
}

export function getEntryUrl(
  type: string,
  id: string,
  base: string = "/",
  system?: string,
  edition?: PowerEdition,
): string | null {
  return defaultIndex.getEntryUrl(type, id, base, system, edition);
}

export function getEntryUrlByName(
  type: string,
  name: string,
  base: string = "/",
  system?: string,
  sphere?: string,
  edition?: PowerEdition,
): string | null {
  return defaultIndex.getEntryUrlByName(
    type,
    name,
    base,
    system,
    sphere,
    edition,
  );
}
