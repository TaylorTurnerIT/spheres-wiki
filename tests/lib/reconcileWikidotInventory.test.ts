import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildContentIndex,
  reconcileInventoryData,
  renderInventoryMarkdown,
} from "../../scripts/reconcile-wikidot-inventory.mjs";

function writeTempFiles(dir: string, entries: ReadonlyArray<[string, string]>) {
  for (const [rel, content] of entries) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
}

function makeTempContentTree() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-test-"));
  writeTempFiles(dir, [
    [
      "spheres-of-power-wiki/power/articles/the-classic-mage.md",
      "---\nid: the-classic-mage\nname: The Classic Mage\ntags: []\n---\n\nBody.\n",
    ],
    [
      "mythic-rules-archive/mythic/articles/mythic-sample.md",
      "---\nid: mythic-sample\nname: Mythic Sample\ntags: []\n---\n\nStaged.\n",
    ],
    // Same-system ("might") sibling class so Aeronaut Captain tests genuine
    // parent disambiguation within the same system, not a system difference.
    [
      "spheres-of-might/might/classes/conscript.md",
      "---\nid: conscript\nname: Conscript\ntags: []\n---\n\nConscript class.\n",
    ],
    [
      "spheres-of-might/might/class-features/conscript/weapon-and-armor-proficiency.md",
      "---\nid: weapon-and-armor-proficiency\nname: Weapon and Armor Proficiency\nclassName: conscript\ntags: []\n---\n\nConscript proficiency.\n",
    ],
    [
      "woodfaring-adventures/might/classes/aeronaut-captain.md",
      "---\nid: aeronaut-captain\nname: Aeronaut Captain\ntags: []\n---\n\nAeronaut Captain class.\n",
    ],
    [
      "woodfaring-adventures/might/class-features/aeronaut-captain/aeronaut-captain-weapon-and-armor-proficiency.md",
      "---\nid: aeronaut-captain-weapon-and-armor-proficiency\nname: Weapon and Armor Proficiency\nclassName: aeronaut-captain\ntags: []\n---\n\nAeronaut proficiency.\n",
    ],
    [
      "barons-uncanny-gateway/guile/feats/reliance/arcane-ambition.md",
      "---\nid: arcane-ambition\nname: Arcane Ambition\ntags: [reliance]\ntier: feat\n---\n\nReliance feat.\n",
    ],
    [
      "ultimate-engineering/might/articles/ai-and-mechanoids.md",
      "---\nid: ai-and-mechanoids\nname: AI and Mechanoids\ntags: []\n---\n\n## Bestial AI\n\n## Guardian AI\n",
    ],
    [
      "spheres-of-power/power/spheres/conjuration/talents/bestial.md",
      "---\nid: bestial\nname: Bestial\ntier: basic\ntags: []\n---\n\nPower conjuration talent.\n",
    ],
    [
      "spheres-of-power/power/spheres/protection/talents/guardian-ai.md",
      "---\nid: guardian-ai\nname: Guardian AI\ntier: basic\ntags: []\n---\n\nUnrelated Power talent.\n",
    ],
    // Cross-system owned archetypes: champions -> might (bladewalker), pf1e -> power (fracture).
    [
      "champions-of-the-spheres/might/archetypes/bladewalker.md",
      "---\nid: bladewalker\nname: Bladewalker\nclassName: armiger\ntags: []\n---\n\nBladewalker.\n",
    ],
    [
      "champions-of-the-spheres/might/archetype-features/bladewalker/bladewalker-warp-specialist.md",
      "---\nid: bladewalker-warp-specialist\nname: Warp Specialist\narchetypeId: bladewalker\ntags: []\n---\n\nWarp Specialist.\n",
    ],
    [
      "chronomancers-handbook/power/archetypes/fracture.md",
      "---\nid: fracture\nname: Fracture\nclassName: fighter\ntags: []\n---\n\nFracture.\n",
    ],
    [
      "chronomancers-handbook/power/archetype-features/fracture/fracture-time-fracture.md",
      "---\nid: fracture-time-fracture\nname: Time Fracture\narchetypeId: fracture\ntags: []\n---\n\nTime Fracture.\n",
    ],
    // Standalone talent whose slug collides with a template item name ("Chronicler").
    [
      "arcforge-players-compendium/guile/spheres/vocation/talents/chronicler.md",
      "---\nid: chronicler\nname: Chronicler\ntier: basic\ntags: []\n---\n\nVocation talent.\n",
    ],
    [
      "spheres-of-guile/guile/classes/courser.md",
      "---\nid: courser\nname: Courser\ntags: []\n---\n\nCourser class.\n",
    ],
    [
      "spheres-of-guile/guile/class-features/courser/weapon-and-armor-proficiency.md",
      "---\nid: weapon-and-armor-proficiency\nname: Weapon and Armor Proficiency\nclassName: courser\ntags: []\n---\n\nCourser proficiency.\n",
    ],
  ]);
  return dir;
}

function makeBasePages() {
  return [
    {
      slug: "the-classic-mage",
      title: "The Classic Mage",
      system: "power",
      category: "example-build",
      status: "missing",
      shard: "10_example_builds",
      repo_paths: [],
      items: [],
    },
    {
      slug: "mythic-sample",
      title: "Mythic Sample",
      system: "out-of-scope",
      category: "out-of-scope",
      status: "out-of-scope",
      shard: "out_of_scope_prescan",
      repo_paths: [],
      items: [],
    },
    {
      slug: "aeronaut-captain",
      title: "Aeronaut Captain",
      system: "might",
      category: "prestige-class",
      status: "missing",
      shard: "09_might_guile_champions_classes",
      repo_paths: [],
      items: [
        {
          id: "aeronaut-captain",
          name: "Aeronaut Captain",
          kind: "prestige-class",
          status: "missing",
          repo_path: null,
        },
        {
          id: "weapon-and-armor-proficiency",
          name: "Weapon and Armor Proficiency",
          kind: "class-feature",
          status: "missing",
          repo_path: null,
        },
      ],
    },
    {
      slug: "reliance",
      title: "Reliance",
      system: "guile",
      category: "feats",
      status: "missing",
      shard: "07_feats_all_systems",
      repo_paths: [],
      items: [
        {
          id: "assigning-reliance",
          name: "Assigning Reliance",
          kind: "other",
          status: "missing",
          repo_path: null,
        },
        {
          id: "arcane-ambition-reliance",
          name: "Arcane Ambition (Reliance)",
          kind: "other",
          status: "missing",
          repo_path: null,
        },
      ],
    },
    {
      slug: "ai-and-mechanoids",
      title: "AI and Mechanoids",
      system: "might",
      category: "rules",
      status: "missing",
      shard: "15_rules_guides_variants",
      repo_paths: [],
      items: [
        {
          id: "bestial-ai",
          name: "Bestial AI",
          kind: "option",
          status: "missing",
          repo_path: null,
        },
        {
          id: "guardian-ai",
          name: "Guardian AI",
          kind: "option",
          status: "missing",
          repo_path: null,
        },
      ],
    },
    {
      slug: "courser",
      title: "Courser",
      system: "guile",
      category: "class",
      status: "ported",
      shard: "09_might_guile_champions_classes",
      repo_paths: ["src/content/spheres-of-guile/guile/classes/courser.md"],
      items: [
        {
          id: "weapon-and-armor-proficiency",
          name: "Weapon and Armor Proficiency",
          kind: "class-feature",
          status: "ported",
          repo_path:
            "src/content/spheres-of-guile/guile/class-features/courser/weapon-and-armor-proficiency.md",
        },
        {
          id: "stale-removed-feature",
          name: "Stale Removed Feature",
          kind: "class-feature",
          status: "ported",
          repo_path:
            "src/content/spheres-of-guile/guile/class-features/courser/does-not-exist.md",
        },
      ],
    },
  ];
}

function makeCrossSystemAndKindPages() {
  return [
    {
      slug: "bladewalker",
      title: "Bladewalker",
      system: "champions",
      category: "archetype",
      status: "missing",
      shard: "11_might_guile_champions_archetypes",
      repo_paths: [],
      items: [
        {
          id: "bladewalker",
          name: "Bladewalker",
          kind: "archetype",
          status: "missing",
          repo_path: null,
        },
        {
          id: "warp-specialist",
          name: "Warp Specialist",
          kind: "archetype-feature",
          status: "missing",
          repo_path: null,
        },
      ],
    },
    {
      slug: "fracture",
      title: "Fracture",
      system: "pf1e",
      category: "archetype",
      status: "missing",
      shard: "12_pf1e_archetypes_power",
      repo_paths: [],
      items: [
        {
          id: "fracture",
          name: "Fracture",
          kind: "archetype",
          status: "missing",
          repo_path: null,
        },
        {
          id: "time-fracture",
          name: "Time Fracture",
          kind: "archetype-feature",
          status: "missing",
          repo_path: null,
        },
      ],
    },
    {
      slug: "sphere-templates",
      title: "Sphere Templates",
      system: "multi",
      category: "templates",
      status: "missing",
      shard: "15_rules_guides_variants",
      repo_paths: [],
      items: [
        {
          id: "chronicler-cr-2",
          name: "Chronicler (CR +2)",
          kind: "template",
          status: "missing",
          repo_path: null,
        },
      ],
    },
  ];
}

function buildSampleInventory() {
  const pages = [...makeBasePages(), ...makeCrossSystemAndKindPages()];
  return {
    meta: { archive_pages_total: pages.length, merged_prs_included: [] },
    summary: {
      out_of_scope_sibling_systems: {
        "mythic-rules": { label: "Mythic Rules", pages: 1 },
      },
      out_of_scope_discovered_in_audited_shards: [],
    },
    actionable_queues: {
      p1_might_guile_champions_classes_and_traits: [],
      p1_feats_partial_and_missing: [{ slug: "reliance" }],
      p2_prestige_classes: [{ slug: "aeronaut-captain" }],
      p4_example_builds: [{ slug: "the-classic-mage" }],
    },
    pages,
  };
}

describe("reconcile-wikidot-inventory", () => {
  it("disambiguates same-system parents, scopes article items, and excludes out_of_scope_prescan", () => {
    const tempDir = makeTempContentTree();
    try {
      const index = buildContentIndex(tempDir);
      expect(index.totalFiles).toBe(17);
      expect(index.stagedBySystem).toEqual({ mythic: 1 });

      const reconciled = reconcileInventoryData(
        buildSampleInventory(),
        tempDir,
      );
      const bySlug = new Map<string, any>(
        reconciled.pages.map((p: any) => [p.slug, p]),
      );

      // 8 audited pages out of 9 total (excludes 1 out_of_scope_prescan record).
      const auditedTotal = Object.values(
        reconciled.summary.audited_pages_by_status as Record<string, number>,
      ).reduce((sum: number, n: number) => sum + n, 0);
      expect(auditedTotal).toBe(8);

      // Same-system ("might") parent disambiguation: Aeronaut Captain picks its own
      // proficiency rather than Conscript's bare might weapon-and-armor-proficiency.md.
      const aeronaut = bySlug.get("aeronaut-captain");
      expect(aeronaut?.status).toBe("ported");
      expect(aeronaut?.items[1]?.repo_path).toBe(
        "src/content/woodfaring-adventures/might/class-features/aeronaut-captain/aeronaut-captain-weapon-and-armor-proficiency.md",
      );

      // Reliance matches its feat while rules remain missing -> partial.
      const reliance = bySlug.get("reliance");
      expect(reliance?.status).toBe("partial");
      expect(reliance?.items[1]?.repo_path).toBe(
        "src/content/barons-uncanny-gateway/guile/feats/reliance/arcane-ambition.md",
      );
      expect(reliance?.items[0]?.status).toBe("missing");

      // Might AI article items map to Might article, never unrelated Power talents.
      const ai = bySlug.get("ai-and-mechanoids");
      expect(ai?.status).toBe("ported");
      expect(ai?.items[0]?.repo_path).toBe(
        "src/content/ultimate-engineering/might/articles/ai-and-mechanoids.md",
      );
      expect(ai?.items[1]?.repo_path).toBe(
        "src/content/ultimate-engineering/might/articles/ai-and-mechanoids.md",
      );
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("matches pf1e and cross-system owned archetype entries", () => {
    const tempDir = makeTempContentTree();
    try {
      const reconciled = reconcileInventoryData(
        buildSampleInventory(),
        tempDir,
      );
      const bySlug = new Map<string, any>(
        reconciled.pages.map((p: any) => [p.slug, p]),
      );

      const bladewalker = bySlug.get("bladewalker");
      expect(bladewalker.status).toBe("ported");
      expect(bladewalker.items[0].repo_path).toBe(
        "src/content/champions-of-the-spheres/might/archetypes/bladewalker.md",
      );
      expect(bladewalker.items[1].repo_path).toBe(
        "src/content/champions-of-the-spheres/might/archetype-features/bladewalker/bladewalker-warp-specialist.md",
      );

      const fracture = bySlug.get("fracture");
      expect(fracture.status).toBe("ported");
      expect(fracture.items[0].repo_path).toBe(
        "src/content/chronomancers-handbook/power/archetypes/fracture.md",
      );
      expect(fracture.items[1].repo_path).toBe(
        "src/content/chronomancers-handbook/power/archetype-features/fracture/fracture-time-fracture.md",
      );
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("refuses matching kind: template items to standalone talent entries", () => {
    const tempDir = makeTempContentTree();
    try {
      const reconciled = reconcileInventoryData(
        buildSampleInventory(),
        tempDir,
      );
      const templates = reconciled.pages.find(
        (p: any) => p.slug === "sphere-templates",
      );
      expect(templates.status).toBe("missing");
      expect(templates.items[0].status).toBe("missing");
      expect(templates.items[0].repo_path).toBeNull();
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("clears absent inherited repo_paths, queues partial pages, and renders markdown", () => {
    const tempDir = makeTempContentTree();
    try {
      const reconciled = reconcileInventoryData(
        buildSampleInventory(),
        tempDir,
      );
      const courser = reconciled.pages.find((p: any) => p.slug === "courser");

      expect(courser?.status).toBe("partial");
      expect(courser?.items[1]?.status).toBe("missing");
      expect(courser?.items[1]?.repo_path).toBeNull();
      expect(
        reconciled.actionable_queues.p1_might_guile_champions_classes_and_traits.some(
          (row: any) => row.slug === "courser",
        ),
      ).toBe(true);
      expect(reconciled.actionable_queues.p4_example_builds).toEqual([]);

      const md = renderInventoryMarkdown(reconciled);
      expect(md).toContain("Audited shard pages (8)");
      expect(md).toContain("#169");
      expect(md).toContain("#170");
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
