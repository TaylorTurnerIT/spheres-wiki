import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { CoreStoreBookInput } from "@spheres-wiki/core/content/entryStore";
import { parse as parseYaml } from "yaml";
import {
  buildSpheresEntryStore,
  type SpheresEntryStore,
} from "@/spheres/entryStore";
import { normalizeEntryData } from "@/spheres/lib/entryNormalization";
import type { AnyEntry, BookMeta, TagEntry } from "@/spheres/types";

const CONTENT_DIR = path.resolve(process.cwd(), "sites/spheres/src/content");

let cachedStore: SpheresEntryStore | null = null;

function listMarkdownFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listMarkdownFiles(full));
    } else if (entry.name.endsWith(".md")) {
      out.push(full);
    }
  }
  return out.sort();
}

function parseFrontmatter(filePath: string): Record<string, unknown> {
  const raw = readFileSync(filePath, "utf8");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  return (parseYaml(match[1]) as Record<string, unknown>) ?? {};
}

function loadBookMetaMap(): Map<string, BookMeta> {
  const bookMetaMap = new Map<string, BookMeta>();
  for (const dirent of readdirSync(CONTENT_DIR, { withFileTypes: true })) {
    if (!dirent.isDirectory()) continue;
    const yamlPath = path.join(CONTENT_DIR, dirent.name, "_book.yaml");
    if (!existsSync(yamlPath)) continue;
    const raw = (parseYaml(readFileSync(yamlPath, "utf8")) ?? {}) as Record<
      string,
      unknown
    >;
    bookMetaMap.set(dirent.name, {
      slug: dirent.name,
      ...(raw as Omit<BookMeta, "slug">),
    });
  }
  return bookMetaMap;
}

/**
 * Load the entire live `src/content/` corpus through `normalizeEntryData` and
 * `buildSpheresEntryStore` without requiring Astro's Vite runtime.
 */
export function loadLiveSpheresStore(): SpheresEntryStore {
  if (cachedStore) return cachedStore;

  const bookMetaMap = loadBookMetaMap();
  const tagMap = new Map<string, TagEntry>();
  const entriesByBook = new Map<string, AnyEntry[]>();

  for (const filePath of listMarkdownFiles(CONTENT_DIR)) {
    const rel = path.relative(CONTENT_DIR, filePath).replaceAll("\\", "/");
    const [bookSlug, ...rest] = rel.split("/");
    const fileId = rest.join("/").replace(/\.md$/, "");
    const bookMeta = bookMetaMap.get(bookSlug);
    if (bookMeta?.staged === true) continue;
    const raw = parseFrontmatter(filePath);
    const normalized = normalizeEntryData(raw, fileId, bookMeta?.system);
    if (!normalized.type || !normalized.id) continue;

    if (normalized.type === "tag") {
      const tag = {
        ...normalized,
        sourceBook: bookSlug,
      } as unknown as TagEntry;
      tagMap.set(tag.id, tag);
      continue;
    }

    const entry = {
      ...normalized,
      sourceBook: bookSlug,
    } as unknown as AnyEntry;

    const list = entriesByBook.get(bookSlug) ?? [];
    list.push(entry);
    entriesByBook.set(bookSlug, list);
  }

  const books: CoreStoreBookInput<AnyEntry>[] = [...entriesByBook.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([slug, entries]) => {
      const meta = bookMetaMap.get(slug);
      return {
        slug,
        publishedDate: meta?.publishedDate ?? "1970-01-01",
        sourceBookTitle: meta?.title,
        edition: meta?.edition,
        entries,
      };
    });

  cachedStore = buildSpheresEntryStore(books, { bookMetaMap, tagMap });
  return cachedStore;
}
