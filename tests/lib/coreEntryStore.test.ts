import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createEntryLinkIndex } from "@spheres-wiki/core/content/entryLinkIndex";
import { buildCoreEntryStore } from "@spheres-wiki/core/content/entryStore";
import {
  composeWikiPlugins,
  inferEntryFromPath,
} from "@spheres-wiki/core/content/pluginRegistry";
import {
  createCoreBaseFields,
  type WikiPlugin,
} from "@spheres-wiki/core/contracts/entryPlugin";
import { createCorePlugin } from "@spheres-wiki/core/plugins/corePlugin";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { buildSpheresEntryStore } from "@/spheres/entryStore";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function createCustomKineticistPlugin(): WikiPlugin {
  return {
    name: "kineticist-demo",
    entryTypes: [
      {
        type: "wild-talent",
        schema: z.object({
          type: z.literal("wild-talent"),
          ...createCoreBaseFields(),
          element: z.string(),
        }),
        pathPriority: 20,
        inferFromPath(parts) {
          if (parts.length === 3 && parts[0] === "elements") {
            return { type: "wild-talent", element: parts[1], id: parts[2] };
          }
          return null;
        },
        urlOf(entry) {
          if (
            typeof entry.system !== "string" ||
            typeof entry.element !== "string" ||
            typeof entry.id !== "string"
          ) {
            return null;
          }
          return `/${entry.system}/${entry.element}/${entry.id}/`;
        },
      },
    ],
  };
}

describe("CoreEntryStore & WikiPlugin engine (Gate 4B)", () => {
  it("composes standalone core + custom plugins with zero Spheres or PF1e coupling", () => {
    const registry = composeWikiPlugins([
      createCorePlugin(),
      createCustomKineticistPlugin(),
    ]);
    const knownSystems = new Set(["kineticist"]);

    expect(
      inferEntryFromPath(
        registry,
        "kineticist/elements/fire/blue-flame.md",
        knownSystems,
      ),
    ).toEqual({
      type: "wild-talent",
      element: "fire",
      id: "blue-flame",
      system: "kineticist",
    });

    const store = buildCoreEntryStore({
      registry,
      knownSystems,
      routableSystems: knownSystems,
      books: [
        {
          slug: "occult-adventures",
          publishedDate: "2015-07-29",
          entries: [
            {
              type: "wild-talent",
              id: "blue-flame",
              name: "Blue Flame Blast",
              system: "kineticist",
              sourceBook: "occult-adventures",
              tags: [],
              element: "fire",
            } as any,
          ],
        },
        {
          slug: "errata-2018",
          publishedDate: "2018-01-01",
          entries: [
            {
              type: "wild-talent",
              id: "blue-flame-errata",
              modifies: "blue-flame",
              name: "Blue Flame Blast (Revised)",
              system: "kineticist",
              sourceBook: "errata-2018",
              tags: ["composite"],
            } as any,
          ],
        },
      ],
    });

    expect(store.hasType("wild-talent")).toBe(true);
    expect(store.types()).toContain("wild-talent");
    const entry = store.get<any>("wild-talent", "kineticist", "blue-flame");
    expect(entry?.name).toBe("Blue Flame Blast (Revised)");
    expect(entry?.sourceBook).toBe("occult-adventures");
    expect(store.sourceBookOf("wild-talent", "kineticist", "blue-flame")).toBe(
      "occult-adventures",
    );
    expect(
      store.patchBooksOf("wild-talent", "kineticist", "blue-flame"),
    ).toEqual(["errata-2018"]);
    expect(store.urlOf(entry)).toBe("/kineticist/fire/blue-flame/");
    expect([...store.values("wild-talent")]).toHaveLength(1);
  });

  it("rejects duplicate entry types across composed plugins", () => {
    expect(() =>
      composeWikiPlugins([createCorePlugin(), createCorePlugin()]),
    ).toThrow(/Duplicate entry type "tag"/);
  });

  it("builds a synchronous link index that skips staged books and staged systems", () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "core-link-index-"));
    tempDirs.push(root);

    mkdirSync(path.join(root, "public-book/kineticist/elements/fire"), {
      recursive: true,
    });
    mkdirSync(path.join(root, "staged-book/kineticist/elements/water"), {
      recursive: true,
    });
    mkdirSync(path.join(root, "public-book/mythic/elements/air"), {
      recursive: true,
    });

    writeFileSync(
      path.join(root, "public-book/_book.yaml"),
      'title: Public Book\npublisher: Paizo\npublishedDate: "2020-01-01"\n',
    );
    writeFileSync(
      path.join(root, "staged-book/_book.yaml"),
      'title: Staged Book\npublisher: Paizo\npublishedDate: "2020-01-01"\nstaged: true\n',
    );
    writeFileSync(
      path.join(root, "public-book/kineticist/elements/fire/fan-of-flames.md"),
      "---\nid: fan-of-flames\nname: Fan of Flames\n---\nBody.\n",
    );
    writeFileSync(
      path.join(root, "staged-book/kineticist/elements/water/tidal-wave.md"),
      "---\nid: tidal-wave\nname: Tidal Wave\n---\nBody.\n",
    );
    writeFileSync(
      path.join(root, "public-book/mythic/elements/air/mythic-gust.md"),
      "---\nid: mythic-gust\nname: Mythic Gust\n---\nBody.\n",
    );

    const registry = composeWikiPlugins([
      createCorePlugin(),
      createCustomKineticistPlugin(),
    ]);
    const index = createEntryLinkIndex({
      contentDir: root,
      registry,
      knownSystems: new Set(["kineticist", "mythic"]),
      routableSystems: new Set(["kineticist"]),
      stagedSystems: new Set(["mythic"]),
    });

    expect(index.getEntryUrl("wild-talent", "fan-of-flames")).toBe(
      "/kineticist/fire/fan-of-flames/",
    );
    expect(index.getEntryUrlByName("wild-talent", "Fan of Flames")).toBe(
      "/kineticist/fire/fan-of-flames/",
    );
    expect(index.getEntryUrl("wild-talent", "tidal-wave")).toBeNull();
    expect(index.getEntryUrl("wild-talent", "mythic-gust")).toBeNull();
  });

  it("supports spheres plugin post-resolve sphere tag injection on buildSpheresEntryStore", () => {
    const store = buildSpheresEntryStore([
      {
        slug: "ultimate-spheres-of-power",
        publishedDate: "2020-02-01",
        edition: "ultimate",
        entries: [
          {
            type: "sphere",
            id: "alteration",
            name: "Alteration",
            system: "power",
            sourceBook: "ultimate-spheres-of-power",
            tags: [],
            icon: "alteration",
          } as any,
        ],
      },
    ]);

    expect(store.tags.get("alteration-sphere")?.label).toBe("Alteration");
    const sphere = store.get("sphere", "power", "alteration");
    expect(sphere ? store.urlOf(sphere) : null).toBe("/power/alteration/");
  });
});
