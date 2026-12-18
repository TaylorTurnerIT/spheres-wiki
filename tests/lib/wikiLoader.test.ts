import { pathToFileURL } from "node:url";
import { createWikiLoader } from "@spheres-wiki/core/content/wikiLoader";
import { describe, expect, it, vi } from "vitest";

function createFakeStore(initial: Array<Record<string, any>> = []) {
  const map = new Map<string, Record<string, any>>();
  for (const item of initial) {
    map.set(String(item.id), item);
  }
  return {
    values: () => [...map.values()],
    get: (id: string) => map.get(id),
    set: (entry: Record<string, any>) => map.set(String(entry.id), entry),
  };
}

describe("createWikiLoader", () => {
  it("skips duplicate renderMarkdown calls for entries freshly rendered by baseLoader", async () => {
    const store = createFakeStore();
    const renderMarkdown = vi.fn(async (body: string) => ({
      html: `<p>${body}</p>`,
      metadata: {},
    }));
    const normalize = vi.fn((raw, relPath) => ({ ...raw, relPath }));

    const loader = createWikiLoader({
      slug: "my-book",
      normalize,
      baseLoader: {
        name: "fake-glob",
        load: async (ctx) => {
          const data = await ctx.parseData({
            id: "power/spheres/fire/talents/spark",
            data: { name: "Spark" },
            filePath:
              "/repo/src/content/my-book/power/spheres/fire/talents/spark.md",
          });
          ctx.store.set({
            id: "power/spheres/fire/talents/spark",
            data,
            body: "Spark text",
            filePath: "src/content/my-book/power/spheres/fire/talents/spark.md",
            rendered: { html: "<p>Already rendered</p>", metadata: {} },
          });
        },
      },
    });

    await loader.load({
      config: { root: pathToFileURL("/repo/") },
      store,
      parseData: async ({ data }: { data: Record<string, unknown> }) => data,
      renderMarkdown,
    });

    expect(normalize).toHaveBeenCalledWith(
      { name: "Spark" },
      "power/spheres/fire/talents/spark.md",
    );
    expect(renderMarkdown).not.toHaveBeenCalled();
    expect(store.get("power/spheres/fire/talents/spark")?.rendered?.html).toBe(
      "<p>Already rendered</p>",
    );
  });

  it("re-renders warm-cache entries skipped by baseLoader and passes fileURL", async () => {
    const store = createFakeStore([
      {
        id: "cached-entry",
        data: { name: "Cached" },
        body: "Cached markdown",
        filePath: "src/content/my-book/articles/cached.md",
        rendered: { html: "<p>Stale</p>", metadata: {} },
      },
    ]);
    const renderMarkdown = vi.fn(async (body: string) => ({
      html: `<p>Fresh: ${body}</p>`,
      metadata: { imagePaths: ["a.webp"] },
    }));

    const loader = createWikiLoader({
      slug: "my-book",
      normalize: (raw) => raw,
      baseLoader: {
        name: "fake-glob",
        load: async (ctx) => {
          await ctx.parseData({
            id: "new-entry",
            data: { name: "New" },
            filePath: "/repo/src/content/my-book/articles/new.md",
          });
          ctx.store.set({
            id: "new-entry",
            data: { name: "New" },
            body: "New markdown",
            filePath: "src/content/my-book/articles/new.md",
            rendered: { html: "<p>New rendered</p>", metadata: {} },
          });
        },
      },
    });

    await loader.load({
      config: { root: pathToFileURL("/repo/") },
      store,
      parseData: async ({ data }: { data: Record<string, unknown> }) => data,
      renderMarkdown,
    });

    expect(renderMarkdown).toHaveBeenCalledTimes(1);
    expect(renderMarkdown).toHaveBeenCalledWith("Cached markdown", {
      fileURL: pathToFileURL("/repo/src/content/my-book/articles/cached.md"),
    });
    expect(store.get("cached-entry")?.rendered?.html).toBe(
      "<p>Fresh: Cached markdown</p>",
    );
    expect(store.get("cached-entry")?.assetImports).toEqual(["a.webp"]);
  });

  it("renders freshly parsed entries that were stored without rendered output", async () => {
    const store = createFakeStore();
    const renderMarkdown = vi.fn(async (body: string) => ({
      html: `<p>${body}</p>`,
      metadata: {},
    }));

    const loader = createWikiLoader({
      slug: "my-book",
      normalize: (raw) => raw,
      baseLoader: {
        name: "fake-glob",
        load: async (ctx) => {
          await ctx.parseData({
            id: "unrendered-entry",
            data: { name: "Unrendered" },
            filePath: "/repo/src/content/my-book/entry.md",
          });
          ctx.store.set({
            id: "unrendered-entry",
            data: { name: "Unrendered" },
            body: "Deferred body",
            filePath: "src/content/my-book/entry.md",
          });
        },
      },
    });

    await loader.load({
      config: { root: pathToFileURL("/repo/") },
      store,
      parseData: async ({ data }: { data: Record<string, unknown> }) => data,
      renderMarkdown,
    });

    expect(renderMarkdown).toHaveBeenCalledTimes(1);
    expect(store.get("unrendered-entry")?.rendered?.html).toBe(
      "<p>Deferred body</p>",
    );
  });
});
