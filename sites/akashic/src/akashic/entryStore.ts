import { resolveCoreEntryStore } from "@spheres-wiki/core/content/entryStore";
import type {
  CoreBookMeta,
  CoreEntryStore,
  CoreTagEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import {
  AKASHIC_KNOWN_SYSTEMS,
  AKASHIC_PLUGIN_REGISTRY,
  AKASHIC_ROUTABLE_SYSTEMS,
} from "./wikiPlugins";

type AkashicEntryStore = CoreEntryStore<CoreBookMeta, CoreTagEntry, any>;

let cachedStore: AkashicEntryStore | null = null;

export async function resolveEntryStore(): Promise<AkashicEntryStore> {
  if (cachedStore) return cachedStore;
  const { getCollection } = await import("astro:content");

  const bookMetaModules = import.meta.glob<{
    default: Omit<CoreBookMeta, "slug">;
  }>("/src/content/**/_book.yaml", { eager: true });
  const markdownPaths = Object.keys(import.meta.glob("/src/content/**/*.md"));

  cachedStore = await resolveCoreEntryStore<CoreBookMeta, CoreTagEntry, any>({
    registry: AKASHIC_PLUGIN_REGISTRY,
    bookMetaModules,
    markdownPaths,
    getCollection: (slug) => getCollection(slug as any),
    knownSystems: AKASHIC_KNOWN_SYSTEMS,
    routableSystems: AKASHIC_ROUTABLE_SYSTEMS,
    stagedSystems: new Set(),
  });

  return cachedStore;
}
