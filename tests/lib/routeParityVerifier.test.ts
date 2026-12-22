import type {
  CoreBaseEntry,
  EntryResolveContext,
} from "@spheres-wiki/core/contracts/entryPlugin";
import { buildCoreSearchManifest } from "@spheres-wiki/core/lib/searchManifest";
import { describe, expect, it } from "vitest";
import { SPHERES_ENTRY_KINDS } from "@/spheres/entryKinds";
import { spheresEntryPolicy } from "@/spheres/entryPolicy";
import { supersededByPolishedChecker } from "@/spheres/lib/editionCounterparts";
import {
  getEntryUrl,
  resolveEditionForFile,
} from "@/spheres/lib/entryDatabase";
import { SPHERES_EDITION_POLICY } from "@/spheres/plugins/spheresPlugin";
import type { AnyEntry, PowerEdition, TagEntry } from "@/spheres/types";
import {
  SPHERES_KNOWN_SYSTEMS,
  SPHERES_PLUGIN_REGISTRY,
  SPHERES_ROUTABLE_SYSTEMS,
} from "@/spheres/wikiPlugins";
import { loadLiveSpheresStore } from "./_liveCorpusStore";

function normalizeRootPath(href: string): string {
  return href.startsWith("/") ? href : `/${href}`;
}

function isSyntheticSphereTag(
  type: string,
  entry: AnyEntry | TagEntry,
): boolean {
  if (
    type !== "tag" ||
    !entry.id.endsWith("-sphere") ||
    entry.sourceBook !== "__built-in__"
  ) {
    return false;
  }
  const desc = (entry as { description?: string }).description;
  return typeof desc === "string" && desc.startsWith("Associated with the ");
}

function checkSingleEntryParity(
  type: string,
  entry: AnyEntry | TagEntry,
  pluginUrl: string,
  kind: (typeof SPHERES_ENTRY_KINDS)[number] | undefined,
  store: ReturnType<typeof loadLiveSpheresStore>,
  mismatches: string[],
): void {
  const system = "system" in entry ? entry.system : undefined;
  const label = `${type}:${system ?? ""}:${entry.id}`;
  if (!pluginUrl.startsWith("/") || !pluginUrl.endsWith("/")) {
    mismatches.push(`Non-canonical plugin URL for ${label} -> ${pluginUrl}`);
  }
  if (kind) {
    const kindHref = normalizeRootPath(kind.getHref(entry as never, store));
    if (kindHref !== pluginUrl) {
      mismatches.push(
        `EntryKind mismatch for ${label}: plugin=${pluginUrl} vs kind=${kindHref}`,
      );
    }
  }
  if (isSyntheticSphereTag(type, entry)) return;

  const edition = SPHERES_EDITION_POLICY.effectiveEdition(
    entry as unknown as Record<string, unknown>,
    store.books.get(entry.sourceBook),
  ) as PowerEdition | undefined;
  const dbUrl = getEntryUrl(
    type,
    entry.id,
    "/",
    type === "tag" ? undefined : system,
    edition,
  );
  if (dbUrl !== pluginUrl) {
    mismatches.push(
      `entryDatabase mismatch for ${label} (edition=${edition ?? "none"}): plugin=${pluginUrl} vs db=${String(dbUrl)}`,
    );
  }
}

describe("Single-source route & URL parity verifier (#277)", () => {
  const store = loadLiveSpheresStore();
  const resolveCtx: EntryResolveContext = {
    books: store.books,
    tags: store.tags,
    knownSystems: SPHERES_KNOWN_SYSTEMS,
    routableSystems: SPHERES_ROUTABLE_SYSTEMS,
    of<T extends CoreBaseEntry = CoreBaseEntry>(type: string) {
      return store.of<T>(type);
    },
    get<T extends CoreBaseEntry = CoreBaseEntry>(
      type: string,
      system: string | undefined,
      id: string,
    ) {
      return store.get<T>(type, system, id);
    },
  };

  it("proves 100% URL parity between WikiPlugin urlOf, SPHERES_ENTRY_KINDS getHref, and entryDatabase getEntryUrl across the live corpus", () => {
    const kindByType = new Map(SPHERES_ENTRY_KINDS.map((k) => [k.id, k]));
    const mismatches: string[] = [];
    let checkedEntries = 0;

    for (const typeDef of SPHERES_PLUGIN_REGISTRY.entryTypesByType.values()) {
      const kind = kindByType.get(typeDef.type);
      const entries =
        typeDef.type === "tag"
          ? [...store.tags.values()]
          : [...store.values<AnyEntry>(typeDef.type)];

      for (const entry of entries) {
        const pluginUrl = typeDef.urlOf?.(entry, resolveCtx);
        if (!pluginUrl) continue;
        checkedEntries++;
        checkSingleEntryParity(
          typeDef.type,
          entry,
          pluginUrl,
          kind,
          store,
          mismatches,
        );
      }
    }

    expect(checkedEntries).toBeGreaterThan(15_000);
    expect(mismatches).toEqual([]);
  });

  it("proves every search manifest URL matches the plugin urlOf for its entry", () => {
    const manifest = buildCoreSearchManifest(
      store,
      SPHERES_ENTRY_KINDS,
      spheresEntryPolicy,
      supersededByPolishedChecker as never,
    );

    const validUrls = new Set<string>();
    for (const typeDef of SPHERES_PLUGIN_REGISTRY.entryTypesByType.values()) {
      const entries =
        typeDef.type === "tag"
          ? [...store.tags.values()]
          : [...store.values<AnyEntry>(typeDef.type)];
      for (const entry of entries) {
        const href = typeDef.urlOf?.(entry, resolveCtx);
        if (href) validUrls.add(href);
      }
    }

    const unknownManifestUrls = manifest
      .map((item) => item.url)
      .filter((href) => !validUrls.has(href));

    expect(manifest.length).toBeGreaterThan(10_000);
    expect(unknownManifestUrls).toEqual([]);
  });

  it("resolves book editions deterministically from content file paths", () => {
    expect(
      resolveEditionForFile(
        "sites/spheres/src/content/ultimate-spheres-of-power/power/spheres/alteration/alteration.md",
      ),
    ).toBe("ultimate");
    expect(
      resolveEditionForFile(
        "sites/spheres/src/content/spheres-of-power/power/spheres/alteration/alteration.md",
      ),
    ).toBe("original");
    expect(
      resolveEditionForFile(
        "sites/spheres/src/content/diamond-polished-spheres-dark-sphere/power/spheres/dark/dark.md",
      ),
    ).toBe("polished");
    expect(
      resolveEditionForFile(
        "sites/spheres/src/content/spheres-of-might/might/spheres/alchemy/alchemy.md",
      ),
    ).toBeUndefined();
  });
});
