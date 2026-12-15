import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractTabSlices } from "../../scripts/lib/inventory-siblings.mjs";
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

  it("matches cross-system feat category ownership for damnation-feats", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-fix1-"));
    try {
      writeTempFiles(dir, [
        [
          "barons-hallowed-archive/champions/feats/damnation/eldritch-exultation.md",
          "---\nid: eldritch-exultation\nname: Eldritch Exultation\ntags: [damnation]\ntier: feat\n---\n\nFeat.\n",
        ],
      ]);
      const inv = {
        meta: { archive_pages_total: 1, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: { p1_feats_partial_and_missing: [] },
        pages: [
          {
            slug: "damnation-feats",
            title: "Damnation Feats",
            system: "power",
            category: "feats",
            status: "missing",
            shard: "07_feats_all_systems",
            notes: "2 items: 0 ported, 2 missing.",
            repo_paths: [],
            items: [
              {
                id: "optional-rules-for-obedience-feats",
                name: "Optional Rules",
                kind: "rule",
                status: "missing",
                repo_path: null,
              },
              {
                id: "eldritch-exultation",
                name: "Eldritch Exultation",
                kind: "feat",
                status: "missing",
                repo_path: null,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      const page = res.pages[0];
      expect(page.status).toBe("partial");
      expect(page.items[1].repo_path).toBe(
        "src/content/barons-hallowed-archive/champions/feats/damnation/eldritch-exultation.md",
      );
      expect(page.notes).toContain("1/2 extracted item(s) ported");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("scopes PF1e class-options archetypes by owner and blocks article-backed fallback", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-fix2-"));
    try {
      writeTempFiles(dir, [
        [
          "ultimate-spheres-of-power/power/archetypes/sphere-oracle.md",
          "---\nid: sphere-oracle\nname: Sphere Oracle\nclassName: oracle\ntags: []\n---\n\nOracle.\n",
        ],
        [
          "ultimate-spheres-of-power/power/archetype-features/sphere-oracle/sphere-oracle-casting.md",
          "---\nid: sphere-oracle-casting\nname: Casting\narchetypeId: sphere-oracle\ntags: []\n---\n\nOracle casting.\n",
        ],
        [
          "other-book/power/archetype-features/kung-fu-exemplar/casting.md",
          "---\nid: casting\nname: Casting\narchetypeId: kung-fu-exemplar\ntags: []\n---\n\nOther casting.\n",
        ],
        [
          "barons-hallowed-archive/champions/archetypes/sphere-mystery-cultist.md",
          "---\nid: sphere-mystery-cultist\nname: Sphere Mystery Cultist\nclassName: mystery-cultist\ntags: []\n---\n\nCultist.\n",
        ],
        [
          "barons-hallowed-archive/champions/archetype-features/sphere-mystery-cultist/sphere-mystery-cultist-blended-talents.md",
          "---\nid: sphere-mystery-cultist-blended-talents\nname: Blended Talents\narchetypeId: sphere-mystery-cultist\ntags: []\n---\n\nCultist blended.\n",
        ],
        [
          "other-book/champions/archetype-features/sphere-feysworn/blended-talents.md",
          "---\nid: blended-talents\nname: Blended Talents\narchetypeId: sphere-feysworn\ntags: []\n---\n\nFeysworn blended.\n",
        ],
        [
          "spheres-of-power/power/articles/a-competing-article.md",
          "---\nid: a-competing-article\nname: Competing Article\ntags: []\n---\n\n##### Adrenal Reaction (Ex)\n",
        ],
        [
          "spheres-of-power/power/articles/slayer-talents.md",
          "---\nid: slayer-talents\nname: Slayer Talents\ntags: []\n---\n\n##### Adrenal Reaction (Ex)\n",
        ],
        [
          "spheres-of-might/might/spheres/scout/talents/unrelated-talent.md",
          "---\nid: unrelated-talent\nname: Unrelated Talent\ntier: basic\ntags: []\n---\n\nScout talent.\n",
        ],
      ]);

      const inv = {
        meta: { archive_pages_total: 3, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "sphere-oracle",
            title: "Sphere Oracle",
            system: "pf1e",
            category: "class-options",
            status: "missing",
            shard: "16_items_races_fcb_options",
            repo_paths: [],
            items: [
              {
                id: "casting",
                name: "Casting",
                kind: "option",
                status: "missing",
                repo_path: null,
              },
            ],
          },
          {
            slug: "sphere-mystery-cultist",
            title: "Sphere Mystery Cultist",
            system: "pf1e",
            category: "class-options",
            status: "missing",
            shard: "16_items_races_fcb_options",
            repo_paths: [],
            items: [
              {
                id: "blended-talents",
                name: "Blended Talents",
                kind: "option",
                status: "missing",
                repo_path: null,
              },
            ],
          },
          {
            slug: "slayer-talents",
            title: "Slayer Talents",
            system: "pf1e",
            category: "class-options",
            status: "missing",
            shard: "16_items_races_fcb_options",
            repo_paths: [],
            items: [
              {
                id: "adrenal-reaction",
                name: "Adrenal Reaction (Ex)",
                kind: "option",
                status: "missing",
                repo_path: null,
              },
              {
                id: "unrelated-talent",
                name: "Unrelated Talent",
                kind: "option",
                status: "missing",
                repo_path: null,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      const bySlug = new Map<string, any>(
        res.pages.map((p: any) => [p.slug, p]),
      );
      expect(bySlug.get("sphere-oracle").items[0].repo_path).toBe(
        "src/content/ultimate-spheres-of-power/power/archetype-features/sphere-oracle/sphere-oracle-casting.md",
      );
      expect(bySlug.get("sphere-mystery-cultist").items[0].repo_path).toBe(
        "src/content/barons-hallowed-archive/champions/archetype-features/sphere-mystery-cultist/sphere-mystery-cultist-blended-talents.md",
      );
      expect(bySlug.get("slayer-talents").items[0].repo_path).toBe(
        "src/content/spheres-of-power/power/articles/slayer-talents.md",
      );
      expect(bySlug.get("slayer-talents").items[1].repo_path).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("sorts base rules stem before -part-2 and matches headings across multipart articles", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-fix3-"));
    try {
      writeTempFiles(dir, [
        [
          "players-guide-to-skybourne/power/articles/airship-rules.md",
          "---\nid: airship-rules\nname: Airship Rules\ntags: []\n---\n\n### The Overland Round\n",
        ],
        [
          "players-guide-to-skybourne/power/articles/airship-rules-part-2.md",
          "---\nid: airship-rules-part-2\nname: Airship Rules (Part 2)\ntags: []\n---\n\n### Hiring Crew\n",
        ],
      ]);
      const inv = {
        meta: { archive_pages_total: 1, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "airship-rules",
            title: "Airship Rules",
            system: "power",
            category: "rules",
            status: "missing",
            shard: "15_rules_guides_variants",
            repo_paths: [],
            items: [
              {
                id: "the-overland-round",
                name: "The Overland Round",
                kind: "rule",
                status: "missing",
                repo_path: null,
              },
              {
                id: "hiring-crew",
                name: "Hiring Crew",
                kind: "rule",
                status: "missing",
                repo_path: null,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      const air = res.pages[0];
      expect(air.repo_paths).toEqual([
        "src/content/players-guide-to-skybourne/power/articles/airship-rules.md",
        "src/content/players-guide-to-skybourne/power/articles/airship-rules-part-2.md",
      ]);
      expect(air.items[0].repo_path).toBe(
        "src/content/players-guide-to-skybourne/power/articles/airship-rules.md",
      );
      expect(air.items[1].repo_path).toBe(
        "src/content/players-guide-to-skybourne/power/articles/airship-rules-part-2.md",
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rejects inherited cross-sphere paths, resolves sphere talent headings, and refreshes stale partial notes", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-fix4-"));
    try {
      writeTempFiles(dir, [
        [
          "ultimate-spheres-of-power/power/spheres/conjuration/conjuration.md",
          "---\nid: conjuration\nname: Conjuration\nicon: conjuration\ntags: []\n---\n\nConjuration.\n",
        ],
        [
          "ultimate-spheres-of-power/power/spheres/conjuration/talents/summon.md",
          "---\nid: summon\nname: Summon\ntier: base\ntags: []\n---\n\n#### Puppet\n",
        ],
        [
          "ultimate-spheres-of-power/power/spheres/telekinesis/talents/puppet.md",
          "---\nid: puppet\nname: Puppet\ntier: basic\ntags: []\n---\n\nTelekinesis puppet.\n",
        ],
      ]);
      const inv = {
        meta: { archive_pages_total: 1, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "conjuration",
            title: "Conjuration",
            system: "power",
            category: "sphere",
            status: "partial",
            shard: "01_power_spheres_a_f",
            notes: "100% ported: Conjuration sphere.",
            repo_paths: [
              "src/content/ultimate-spheres-of-power/power/spheres/telekinesis/talents/puppet.md",
            ],
            items: [
              {
                id: "puppet",
                name: "Puppet",
                kind: "rule",
                source_book: "Ultimate Spheres of Power",
                status: "ported",
                repo_path:
                  "src/content/ultimate-spheres-of-power/power/spheres/telekinesis/talents/puppet.md",
              },
              {
                id: "missing-rule",
                name: "Missing Rule",
                kind: "talent",
                status: "missing",
                repo_path: null,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      const conj = res.pages[0];
      expect(conj.items[0].repo_path).toBe(
        "src/content/ultimate-spheres-of-power/power/spheres/conjuration/talents/summon.md",
      );
      expect(conj.repo_paths).not.toContain(
        "src/content/ultimate-spheres-of-power/power/spheres/telekinesis/talents/puppet.md",
      );
      expect(conj.status).toBe("partial");
      expect(conj.notes).toBe(
        "Reconciled against src/content/: 1/2 extracted item(s) ported (1 missing).",
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("routes multipart sections to the matching part and strips [3PP] bracket citations", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-mp-"));
    try {
      writeTempFiles(dir, [
        [
          "players-guide-to-skybourne/power/articles/airship-rules.md",
          "---\nid: airship-rules\nname: Airship Rules\ntags: []\n---\n\n### The Overland Round\n",
        ],
        [
          "players-guide-to-skybourne/power/articles/airship-rules-part-2.md",
          "---\nid: airship-rules-part-2\nname: Airship Rules (Part 2)\ntags: []\n---\n\n### Officers\n\n### Hiring Help\n",
        ],
        [
          "spheres-of-origin/champions/articles/origins.md",
          "---\nid: origins\nname: Origins\ntags: []\n---\n\n## Variations\n\n**Drawbacks:** General.\n",
        ],
        [
          "spheres-of-origin/champions/articles/origins-part-2.md",
          "---\nid: origins-part-2\nname: Origins (Part 2)\ntags: []\n---\n\n### Mascot Variants\n",
        ],
        [
          "mythic-spheres-of-power/champions/articles/mythic-spheres-2.md",
          "---\nid: mythic-spheres-2\nname: Mythic Spheres 2\ntags: []\n---\n\n## Mythic Hedgewitch Abilities\n",
        ],
        [
          "mythic-spheres-of-power/champions/articles/mythic-spheres-2-part-2.md",
          "---\nid: mythic-spheres-2-part-2\nname: Mythic Spheres 2 (Part 2)\ntags: []\n---\n\n## Mythic Hedgewitch Abilities\n\n##### Mythic Fortuneteller Path\n",
        ],
      ]);
      const inv = {
        meta: { archive_pages_total: 3, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "airship-rules",
            title: "Airship Rules",
            system: "power",
            category: "rules",
            status: "missing",
            shard: "15_rules_guides_variants",
            repo_paths: [],
            items: [
              {
                id: "the-overland-round",
                name: "The Overland Round",
                section: "Optional Rules",
                kind: "rule",
                status: "missing",
                repo_path: null,
              },
              {
                id: "officers-hiring-help",
                name: "Officers & Hiring Help",
                section: "Officers & Hiring Help",
                kind: "rule",
                status: "ported",
                repo_path:
                  "src/content/players-guide-to-skybourne/power/articles/airship-rules.md",
              },
            ],
          },
          {
            slug: "origins",
            title: "Origins",
            system: "multi",
            category: "rules",
            status: "missing",
            shard: "15_rules_guides_variants",
            repo_paths: [],
            items: [
              {
                id: "drawbacks",
                name: "Drawbacks",
                section: "Mascot Variants",
                kind: "option",
                status: "missing",
                repo_path: null,
              },
            ],
          },
          {
            slug: "mythic-spheres-2",
            title: "Mythic Spheres 2",
            system: "multi",
            category: "rules",
            status: "missing",
            shard: "15_rules_guides_variants",
            repo_paths: [],
            items: [
              {
                id: "mythic-fortuneteller-path-3pp",
                name: "Mythic Fortuneteller Path [3PP]",
                section: "Mythic Hedgewitch Abilities",
                kind: "option",
                status: "missing",
                repo_path: null,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      const bySlug = new Map<string, any>(
        res.pages.map((p: any) => [p.slug, p]),
      );
      expect(bySlug.get("airship-rules").items[0].repo_path).toBe(
        "src/content/players-guide-to-skybourne/power/articles/airship-rules.md",
      );
      expect(bySlug.get("airship-rules").items[1].repo_path).toBe(
        "src/content/players-guide-to-skybourne/power/articles/airship-rules-part-2.md",
      );
      expect(bySlug.get("origins").items[0].repo_path).toBe(
        "src/content/spheres-of-origin/champions/articles/origins-part-2.md",
      );
      expect(bySlug.get("mythic-spheres-2").items[0].repo_path).toBe(
        "src/content/mythic-spheres-of-power/champions/articles/mythic-spheres-2-part-2.md",
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("normalizes canonical sphere aliases (old-divination) and rejects cross-sphere talents", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-canon-"));
    try {
      writeTempFiles(dir, [
        [
          "spheres-of-power/power/spheres/divination/talents/divine.md",
          "---\nid: divine\nname: Divine\ntier: base\ntags: []\n---\n\n**Divine Force:** Detect force.\n",
        ],
        [
          "spheres-of-power/power/spheres/fate/talents/divine-force.md",
          "---\nid: divine-force\nname: Divine Force\ntier: basic\ntags: []\n---\n\nFate talent.\n",
        ],
      ]);
      const inv = {
        meta: { archive_pages_total: 1, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "old-divination",
            title: "Old Divination",
            system: "power",
            category: "sphere",
            status: "partial",
            shard: "01_power_spheres_a_f",
            repo_paths: [
              "src/content/spheres-of-power/power/spheres/fate/talents/divine-force.md",
            ],
            items: [
              {
                id: "divine-force",
                name: "Divine Force",
                kind: "option",
                status: "ported",
                repo_path:
                  "src/content/spheres-of-power/power/spheres/fate/talents/divine-force.md",
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      const oldDiv = res.pages[0];
      expect(oldDiv.items[0].repo_path).toBe(
        "src/content/spheres-of-power/power/spheres/divination/talents/divine.md",
      );
      expect(oldDiv.repo_paths).not.toContain(
        "src/content/spheres-of-power/power/spheres/fate/talents/divine-force.md",
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("matches bold lead-in labels and dedicated single-feature article-backed class-options", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-co-"));
    try {
      writeTempFiles(dir, [
        [
          "spheres-of-power/power/articles/shadow-familiar.md",
          "---\nid: shadow-familiar\nname: Shadow Familiar\ntags: []\n---\n\n**Class Skills:** Stealth.\n\n**Adumbral:** Shadow.\n\n**Shadow Rider:** Merge.\n",
        ],
        [
          "diamond-polished-spheres-dark-sphere/power/articles/drs-incanter-class-features.md",
          "---\nid: drs-incanter-class-features\nname: DRS Incanter Class Features\ntags: []\n---\n\n##### Dark\n\nBody.\n",
        ],
        [
          "spheres-of-power/power/articles/empty-class-option.md",
          "---\nid: empty-class-option\nname: Empty Class Option\ntags: []\n---\n\n## Overview\n\nNo feature headings yet.\n",
        ],
      ]);
      const inv = {
        meta: { archive_pages_total: 3, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "shadow-familiar",
            title: "Shadow Familiar",
            system: "power",
            category: "class-options",
            status: "partial",
            shard: "16_items_races_fcb_options",
            repo_paths: [],
            items: [
              {
                id: "shadow-familiar",
                name: "Shadow Familiar",
                kind: "archetype",
                status: "missing",
                repo_path: null,
              },
              {
                id: "class-skills",
                name: "Class Skills",
                kind: "archetype-feature",
                status: "missing",
                repo_path: null,
              },
              {
                id: "adumbral",
                name: "Adumbral",
                kind: "archetype-feature",
                status: "missing",
                repo_path: null,
              },
              {
                id: "shadow-rider",
                name: "Shadow Rider",
                kind: "archetype-feature",
                status: "missing",
                repo_path: null,
              },
            ],
          },
          {
            slug: "drs-incanter-class-features",
            title: "DRS Incanter Class Features",
            system: "power",
            category: "class-options",
            status: "partial",
            shard: "16_items_races_fcb_options",
            repo_paths: [],
            items: [
              {
                id: "incanter-sphere-specialization-dark-drs",
                name: "Dark Sphere Specialization (DRS)",
                kind: "class-trait",
                status: "missing",
                repo_path: null,
              },
            ],
          },
          {
            slug: "empty-class-option",
            title: "Empty Class Option",
            system: "power",
            category: "class-options",
            status: "partial",
            shard: "16_items_races_fcb_options",
            repo_paths: [],
            items: [
              {
                id: "unported-mystery-feature",
                name: "Unported Mystery Feature",
                kind: "class-trait",
                status: "missing",
                repo_path: null,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      const bySlug = new Map<string, any>(
        res.pages.map((p: any) => [p.slug, p]),
      );
      const sf = bySlug.get("shadow-familiar");
      expect(sf.status).toBe("ported");
      expect(sf.items.every((it: any) => it.status === "ported")).toBe(true);
      expect(sf.items[0].repo_path).toBe(
        "src/content/spheres-of-power/power/articles/shadow-familiar.md",
      );

      const drsInc = bySlug.get("drs-incanter-class-features");
      expect(drsInc.status).toBe("ported");
      expect(drsInc.items[0].repo_path).toBe(
        "src/content/diamond-polished-spheres-dark-sphere/power/articles/drs-incanter-class-features.md",
      );

      const emptyOpt = bySlug.get("empty-class-option");
      expect(emptyOpt.status).toBe("partial");
      expect(emptyOpt.items[0].status).toBe("missing");
      expect(emptyOpt.items[0].repo_path).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("preserves inherited Ultimate repo_path on dual-edition single-stem guides", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-guide-"));
    try {
      writeTempFiles(dir, [
        [
          "spheres-of-power/power/articles/using-spheres-of-power.md",
          "---\nid: using-spheres-of-power\nname: Using Spheres of Power\ntags: []\n---\n\n## Spell Points\n",
        ],
        [
          "ultimate-spheres-of-power/power/articles/using-spheres-of-power.md",
          "---\nid: using-spheres-of-power\nname: Using Spheres of Power\ntags: []\n---\n\n## Spell Points\n",
        ],
      ]);
      const ultimatePath =
        "src/content/ultimate-spheres-of-power/power/articles/using-spheres-of-power.md";
      const inv = {
        meta: { archive_pages_total: 1, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "using-spheres-of-power",
            title: "Using Spheres of Power",
            system: "power",
            category: "guide",
            status: "ported",
            shard: "15_rules_guides_variants",
            repo_paths: [ultimatePath],
            items: [
              {
                id: "spell-points",
                name: "Spell Points",
                kind: "rule",
                status: "ported",
                repo_path: ultimatePath,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      expect(res.pages[0].items[0].repo_path).toBe(ultimatePath);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("prefers Ultimate over Original on standard pages, Original on old-* pages, and upgrades stale edition paths", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-ed-"));
    try {
      writeTempFiles(dir, [
        [
          "spheres-of-power/power/magic-items/apparatus/animate-wand-bracers.md",
          "---\nid: animate-wand-bracers\nname: Animate Wand Bracers\ncategory: apparatus\ntags: []\n---\n\nOriginal text.\n",
        ],
        [
          "ultimate-spheres-of-power/power/magic-items/apparatus/animate-wand-bracers.md",
          "---\nid: animate-wand-bracers\nname: Animate Wand Bracers\ncategory: apparatus\ntags: []\n---\n\nUltimate text.\n",
        ],
        [
          "spheres-of-power/power/spheres/divination/talents/blindfolded-oracle.md",
          "---\nid: blindfolded-oracle\nname: Blindfolded Oracle\ntier: basic\ntags: []\n---\n\nOriginal divination.\n",
        ],
        [
          "ultimate-spheres-of-power/power/spheres/divination/talents/blindfolded-oracle.md",
          "---\nid: blindfolded-oracle\nname: Blindfolded Oracle\ntier: basic\ntags: []\n---\n\nUltimate divination.\n",
        ],
        [
          "diamond-polished-spheres-dark-sphere/power/spheres/dark/talents/shadow-cloak.md",
          "---\nid: shadow-cloak\nname: Shadow Cloak\ntier: basic\ntags: []\n---\n\nPolished dark.\n",
        ],
        [
          "ultimate-spheres-of-power/power/spheres/dark/talents/shadow-cloak.md",
          "---\nid: shadow-cloak\nname: Shadow Cloak\ntier: basic\ntags: []\n---\n\nUltimate dark.\n",
        ],
        [
          "spheres-of-power/power/magic-items/apparatus/original-only-rod.md",
          "---\nid: original-only-rod\nname: Original Only Rod\ncategory: apparatus\ntags: []\n---\n\nOnly in Original.\n",
        ],
      ]);

      const origBracers =
        "src/content/spheres-of-power/power/magic-items/apparatus/animate-wand-bracers.md";
      const ultBracers =
        "src/content/ultimate-spheres-of-power/power/magic-items/apparatus/animate-wand-bracers.md";
      const origOnly =
        "src/content/spheres-of-power/power/magic-items/apparatus/original-only-rod.md";
      const origOracle =
        "src/content/spheres-of-power/power/spheres/divination/talents/blindfolded-oracle.md";
      const ultOracle =
        "src/content/ultimate-spheres-of-power/power/spheres/divination/talents/blindfolded-oracle.md";
      const ultShadow =
        "src/content/ultimate-spheres-of-power/power/spheres/dark/talents/shadow-cloak.md";

      const inv = {
        meta: { archive_pages_total: 3, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "apparatuses",
            title: "Apparatuses",
            system: "power",
            category: "items",
            status: "ported",
            shard: "16_items",
            repo_paths: [origBracers, origOnly],
            items: [
              {
                id: "animate-wand-bracers",
                name: "Animate Wand Bracers",
                kind: "item",
                status: "ported",
                repo_path: origBracers,
              },
              {
                id: "original-only-rod",
                name: "Original Only Rod",
                kind: "item",
                status: "ported",
                repo_path: origOnly,
              },
            ],
          },
          {
            slug: "old-divination",
            title: "Divination (Original)",
            system: "power",
            category: "sphere",
            status: "ported",
            shard: "01_power_spheres",
            repo_paths: [ultOracle],
            items: [
              {
                id: "blindfolded-oracle",
                name: "Blindfolded Oracle",
                kind: "talent",
                status: "ported",
                repo_path: ultOracle,
              },
            ],
          },
          {
            slug: "dark",
            title: "Dark",
            system: "power",
            category: "sphere",
            status: "missing",
            shard: "01_power_spheres",
            repo_paths: [],
            items: [
              {
                id: "shadow-cloak",
                name: "Shadow Cloak",
                kind: "talent",
                status: "missing",
                repo_path: null,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      const bySlug = new Map<string, any>(
        res.pages.map((p: any) => [p.slug, p]),
      );
      expect(bySlug.get("apparatuses").items[0].repo_path).toBe(ultBracers);
      expect(bySlug.get("apparatuses").items[1].repo_path).toBe(origOnly);
      expect(bySlug.get("old-divination").items[0].repo_path).toBe(origOracle);
      expect(bySlug.get("dark").items[0].repo_path).toBe(ultShadow);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("closes empty structural container headings as out-of-scope before matching", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-empty-"));
    try {
      const loveRel =
        "src/content/ultimate-spheres-of-power/power/class-traits/eliciter/eliciter-love.md";
      writeTempFiles(dir, [
        [
          "ultimate-spheres-of-power/power/class-traits/eliciter/eliciter-love.md",
          "---\nid: eliciter-love\nname: Love\nfeatureId: eliciter-emotions\ntags: []\n---\n\nCharming touch.\n",
        ],
      ]);
      const inv = {
        meta: { archive_pages_total: 1, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "eliciter",
            title: "Eliciter",
            system: "power",
            category: "class",
            status: "ported",
            shard: "04_power_classes",
            repo_paths: [loveRel],
            items: [
              {
                id: "list-of-emotions",
                name: "List of Emotions",
                kind: "class-feature",
                status: "ported",
                repo_path: loveRel,
                evidence: "source-text",
              },
              {
                id: "eliciter-emotion-love",
                name: "Love",
                kind: "class-trait",
                status: "ported",
                repo_path: loveRel,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      const eliciter = res.pages[0];
      expect(eliciter.items[0].status).toBe("out-of-scope");
      expect(eliciter.items[0].repo_path).toBeNull();
      expect(eliciter.items[0].evidence).toBeUndefined();
      expect(eliciter.items[1].status).toBe("ported");
      expect(eliciter.status).toBe("ported");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("upgrades inherited the-wraith paths to ultimate-spheres-of-power and closes wraith:list-of-haunt-paths", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-wraith-"));
    try {
      const twCasting =
        "src/content/the-wraith/power/class-features/wraith/wraith-casting.md";
      const usopCasting =
        "src/content/ultimate-spheres-of-power/power/class-features/wraith/wraith-casting.md";
      const usopAncestor =
        "src/content/ultimate-spheres-of-power/power/class-traits/wraith/wraith-path-of-the-ancestor.md";
      writeTempFiles(dir, [
        [
          "the-wraith/power/class-features/wraith/wraith-casting.md",
          "---\nid: wraith-casting\nname: Casting\nlevel: 1\ntags: []\n---\n\nOriginal casting.\n",
        ],
        [
          "ultimate-spheres-of-power/power/class-features/wraith/wraith-casting.md",
          "---\nid: wraith-casting\nname: Casting\nlevel: 1\ntags: []\n---\n\nUltimate casting.\n",
        ],
        [
          "ultimate-spheres-of-power/power/class-traits/wraith/wraith-path-of-the-ancestor.md",
          "---\nid: wraith-path-of-the-ancestor\nname: Path of the Ancestor\nfeatureId: wraith-list-of-haunt-paths\ntags: []\n---\n\nAncestor path.\n",
        ],
      ]);
      const inv = {
        meta: { archive_pages_total: 1, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "wraith",
            title: "Wraith",
            system: "power",
            category: "class",
            source_books: ["Ultimate Spheres of Power"],
            status: "ported",
            shard: "08_power_classes",
            repo_paths: [twCasting, usopAncestor],
            items: [
              {
                id: "casting",
                name: "Casting",
                kind: "class-feature",
                status: "ported",
                repo_path: twCasting,
              },
              {
                id: "list-of-haunt-paths",
                name: "List of Haunt Paths",
                kind: "class-feature",
                status: "ported",
                repo_path: usopAncestor,
                evidence: "source-text",
              },
              {
                id: "wraith-path-of-the-ancestor",
                name: "Path of the Ancestor",
                kind: "class-trait",
                status: "ported",
                repo_path: usopAncestor,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      const wraith = res.pages[0];
      expect(wraith.items[0].repo_path).toBe(usopCasting);
      expect(wraith.items[1].status).toBe("out-of-scope");
      expect(wraith.items[1].repo_path).toBeNull();
      expect(wraith.items[2].status).toBe("ported");
      expect(wraith.items[2].repo_path).toBe(usopAncestor);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("upgrades Ultimate-tab archetype siblings, blocks wrong cross-class traits, and fixes technician/theorist/container cases", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-pr1a-"));
    try {
      const origAspect =
        "src/content/champions-of-the-spheres/power/archetype-features/sphere-summoner/sphere-summoner-aspect.md";
      const usopAspect =
        "src/content/ultimate-spheres-of-power/power/archetype-features/sphere-summoner/sphere-summoner-aspect.md";
      const techSuitFlight =
        "src/content/spheres-of-might/might/class-traits/technician/technician-suit-aided-flight.md";
      const techBackpackFlight =
        "src/content/spheres-of-might/might/class-traits/technician/technician-backpack-aided-flight.md";
      const techTransmitter =
        "src/content/spheres-of-might/might/class-traits/technician/technician-backpack-transmitter.md";
      const gizmoArticle =
        "src/content/ultimate-engineering/might/articles/mastering-gizmos.md";
      const bioModel =
        "src/content/legends-of-the-spheres/guile/class-traits/theorist/theorist-biological-model.md";
      const theoryBonusFeat =
        "src/content/legends-of-the-spheres/guile/class-features/theorist/theorist-theory-bonus.md";
      const nocturnusWhispers =
        "src/content/gravecallers-handbook/power/archetype-features/nocturnus/nocturnus-whispers-of-night.md";
      const unrelatedTalent =
        "src/content/spheres-of-power/power/spheres/dark/talents/cripple.md";

      writeTempFiles(dir, [
        [
          "champions-of-the-spheres/power/archetype-features/sphere-summoner/sphere-summoner-aspect.md",
          "---\nid: sphere-summoner-aspect\nname: Aspect\narchetypeId: sphere-summoner\ntags: []\n---\n\nOriginal aspect.\n",
        ],
        [
          "ultimate-spheres-of-power/power/archetype-features/sphere-summoner/sphere-summoner-aspect.md",
          "---\nid: sphere-summoner-aspect\nname: Aspect\narchetypeId: sphere-summoner\ntags: []\n---\n\nUltimate aspect.\n",
        ],
        [
          "spheres-of-might/might/class-traits/technician/technician-suit-aided-flight.md",
          "---\nid: technician-suit-aided-flight\nname: Aided Flight\nfeatureId: technician-improved-suit\ntags: []\n---\n\nSuit flight.\n",
        ],
        [
          "spheres-of-might/might/class-traits/technician/technician-backpack-aided-flight.md",
          "---\nid: technician-backpack-aided-flight\nname: Aided Flight\nfeatureId: technician-improved-backpack\ntags: []\n---\n\nBackpack flight.\n",
        ],
        [
          "spheres-of-might/might/class-traits/technician/technician-backpack-transmitter.md",
          "---\nid: technician-backpack-transmitter\nname: Transmitter\nfeatureId: technician-improved-backpack\ntags: []\n---\n\nTechnician backpack transmitter.\n",
        ],
        [
          "ultimate-engineering/might/articles/mastering-gizmos.md",
          "---\nid: mastering-gizmos\nname: Mastering Gizmos\ntags: []\n---\n\n## Transmitter\n\nGizmo transmitter.\n",
        ],
        [
          "legends-of-the-spheres/guile/class-traits/theorist/theorist-biological-model.md",
          "---\nid: theorist-biological-model\nname: Biological Model\nclassName: theorist\nfeatureId: theorist-theoretical-models\ntags: []\n---\n\n**Theory Bonus:** Fortitude save.\n",
        ],
        [
          "legends-of-the-spheres/guile/class-features/theorist/theorist-theory-bonus.md",
          "---\nid: theorist-theory-bonus\nname: Theory Bonus\nclassName: theorist\ntags: []\n---\n\nTop-level theory bonus.\n",
        ],
        [
          "gravecallers-handbook/power/archetype-features/nocturnus/nocturnus-whispers-of-night.md",
          "---\nid: nocturnus-whispers-of-night\nname: Whispers of Night\narchetypeId: nocturnus\ntags: []\n---\n\n### Whisper of Night: Cripple\n\nDebuff target.\n",
        ],
        [
          "spheres-of-power/power/spheres/dark/talents/cripple.md",
          "---\nid: cripple\nname: Cripple\ntier: basic\ntags: []\n---\n\nUnrelated Dark talent.\n",
        ],
      ]);

      const inv = {
        meta: { archive_pages_total: 6, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "sphere-summoner",
            title: "Sphere Summoner",
            system: "power",
            category: "archetype",
            source_books: ["Ultimate Spheres of Power"],
            status: "ported",
            shard: "06_archetypes",
            repo_paths: [origAspect],
            items: [
              {
                id: "aspect",
                name: "Aspect",
                kind: "archetype-feature",
                status: "ported",
                repo_path: origAspect,
              },
            ],
          },
          {
            slug: "technician",
            title: "Technician",
            system: "might",
            category: "class",
            status: "ported",
            shard: "10_might_classes",
            repo_paths: [techSuitFlight],
            items: [
              {
                id: "technician-improved-backpack-aided-flight",
                name: "Aided Flight",
                section: "Inventions > Improved Backpack > Improvements",
                kind: "class-trait",
                status: "ported",
                repo_path: techSuitFlight,
              },
            ],
          },
          {
            slug: "mastering-gizmos",
            title: "Mastering Gizmos",
            system: "might",
            category: "rules",
            status: "partial",
            shard: "15_rules_guides_variants",
            repo_paths: [techTransmitter],
            items: [
              {
                id: "transmitter",
                name: "Transmitter",
                kind: "other",
                status: "ported",
                repo_path: techTransmitter,
              },
            ],
          },
          {
            slug: "theorist",
            title: "Theorist",
            system: "guile",
            category: "class",
            status: "ported",
            shard: "12_guile_classes",
            repo_paths: [theoryBonusFeat, bioModel],
            items: [
              {
                id: "theory-bonus",
                name: "Theory Bonus",
                section: "Class Features",
                kind: "class-feature",
                status: "ported",
                repo_path: theoryBonusFeat,
              },
              {
                id: "biological-model",
                name: "Biological Model",
                section: "Theoretical Models",
                kind: "class-trait",
                status: "ported",
                repo_path: bioModel,
              },
              {
                id: "theory-bonus-nested",
                name: "Theory Bonus",
                section: "Theoretical Models / Biological Model",
                kind: "class-feature",
                status: "ported",
                repo_path: theoryBonusFeat,
              },
            ],
          },
          {
            slug: "nocturnus",
            title: "Nocturnus",
            system: "power",
            category: "archetype",
            status: "ported",
            shard: "06_archetypes",
            repo_paths: [unrelatedTalent, nocturnusWhispers],
            items: [
              {
                id: "whispers-of-night",
                name: "Whispers of Night",
                kind: "archetype-feature",
                status: "ported",
                repo_path: nocturnusWhispers,
              },
              {
                id: "whisper-of-night-cripple",
                name: "Whisper of Night: Cripple",
                section: "Whispers of Night",
                kind: "option",
                status: "ported",
                repo_path: unrelatedTalent,
              },
            ],
          },
          {
            slug: "martial-beast",
            title: "Martial Beast",
            system: "might",
            category: "archetype",
            status: "ported",
            shard: "11_might_archetypes",
            repo_paths: [],
            items: [
              {
                id: "martial-beast-combat-training",
                name: "Combat Training",
                kind: "archetype-feature",
                status: "ported",
                repo_path: origAspect,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      const bySlug = new Map<string, any>(
        res.pages.map((p: any) => [p.slug, p]),
      );
      expect(bySlug.get("sphere-summoner").items[0].repo_path).toBe(usopAspect);
      expect(bySlug.get("technician").items[0].repo_path).toBe(
        techBackpackFlight,
      );
      expect(bySlug.get("mastering-gizmos").items[0].repo_path).toBe(
        gizmoArticle,
      );
      expect(bySlug.get("theorist").items[2].repo_path).toBeNull();
      expect(bySlug.get("nocturnus").items[1].repo_path).toBeNull();
      expect(bySlug.get("martial-beast").items[0].status).toBe("out-of-scope");
      expect(bySlug.get("martial-beast").items[0].repo_path).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("preserves Ultimate edition rank over pageScopedId, blocks cross-sphere swaps, and allows source-book cross-system feats", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-rev-"));
    try {
      const usopRes =
        "src/content/ultimate-spheres-of-power/power/spheres/protection/talents/resistance.md";
      const origRes =
        "src/content/spheres-of-power/power/spheres/protection/talents/resistance-protection.md";
      const usopAlterTime =
        "src/content/ultimate-spheres-of-power/power/spheres/time/talents/alter-time.md";
      const hbSlowTime =
        "src/content/chronomancers-handbook/power/spheres/time/talents/slow-time.md";
      const usopConjHeal =
        "src/content/ultimate-spheres-of-power/power/spheres/conjuration/talents/greater-healing.md";
      const origLifeHeal =
        "src/content/spheres-of-power/power/spheres/life/talents/greater-healing.md";
      const originFeat =
        "src/content/spheres-of-origin/might/feats/practitioner/versed-student.md";
      const cotsFeat =
        "src/content/champions-of-the-spheres-study-and-practice/power/feats/general/versed-student.md";
      writeTempFiles(dir, [
        [
          usopRes.slice(12),
          "---\nid: resistance\nname: Resistance\ntier: basic\ntags: []\n---\n\nUltimate.\n",
        ],
        [
          origRes.slice(12),
          "---\nid: resistance-protection\nname: Resistance\ntier: basic\ntags: []\n---\n\nOriginal.\n",
        ],
        [
          usopAlterTime.slice(12),
          "---\nid: alter-time\nname: Alter Time\ntier: base\ntags: []\n---\n\n#### Slow\n\nTarget is slowed.\n",
        ],
        [
          hbSlowTime.slice(12),
          "---\nid: slow-time\nname: Slow Time\ntier: basic\ntags: []\n---\n\nDecelerate burst.\n",
        ],
        [
          usopConjHeal.slice(12),
          "---\nid: greater-healing\nname: Greater Healing\ntier: advanced\ntags: []\n---\n\nConjuration.\n",
        ],
        [
          origLifeHeal.slice(12),
          "---\nid: greater-healing\nname: Greater Healing\ntier: basic\ntags: []\n---\n\nLife.\n",
        ],
        [
          originFeat.slice(12),
          "---\nid: versed-student\nname: Versed Student\ntags: []\n---\n\nOrigin.\n",
        ],
        [
          cotsFeat.slice(12),
          "---\nid: versed-student\nname: Versed Student\ntags: []\n---\n\nCotS.\n",
        ],
      ]);

      const inv = {
        meta: { archive_pages_total: 4, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "protection",
            title: "Protection",
            system: "power",
            category: "sphere",
            status: "ported",
            shard: "02_power_spheres",
            source_books: ["Ultimate Spheres of Power"],
            repo_paths: [origRes],
            items: [
              {
                id: "resistance",
                name: "Resistance",
                kind: "talent",
                source_book: "Ultimate Spheres of Power",
                status: "ported",
                repo_path: origRes,
              },
              {
                id: "resistance",
                name: "Resistance",
                kind: "talent",
                source_book: "Ultimate Spheres of Power",
                status: "missing",
                repo_path: null,
              },
            ],
          },
          {
            slug: "time",
            title: "Time",
            system: "power",
            category: "sphere",
            status: "ported",
            shard: "02_power_spheres",
            source_books: ["Ultimate Spheres of Power"],
            repo_paths: [hbSlowTime],
            items: [
              {
                id: "slow",
                name: "Slow",
                section: "Alter Time",
                kind: "talent",
                source_book: "Ultimate Spheres of Power",
                status: "ported",
                repo_path: hbSlowTime,
              },
            ],
          },
          {
            slug: "advanced-talents",
            title: "Advanced Talents",
            system: "power",
            category: "rules",
            status: "ported",
            shard: "15_rules",
            repo_paths: [usopConjHeal],
            items: [
              {
                id: "greater-healing",
                name: "Greater Healing",
                section: "Advanced Conjuration Talents",
                kind: "talent",
                source_book: "Spheres of Power",
                status: "ported",
                repo_path: usopConjHeal,
              },
            ],
          },
          {
            slug: "general-feats",
            title: "General Feats",
            system: "power",
            category: "feats",
            status: "ported",
            shard: "07_feats",
            repo_paths: [originFeat],
            items: [
              {
                id: "versed-student",
                name: "Versed Student",
                kind: "feat",
                source_book: "Spheres of Origin",
                status: "ported",
                repo_path: originFeat,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, dir);
      const bySlug = new Map<string, any>(
        res.pages.map((p: any) => [p.slug, p]),
      );
      expect(bySlug.get("protection").items[0].repo_path).toBe(usopRes);
      expect(bySlug.get("protection").items[1].repo_path).toBe(usopRes);
      expect(bySlug.get("time").items[0].repo_path).toBe(usopAlterTime);
      expect(bySlug.get("advanced-talents").items[0].repo_path).toBe(
        usopConjHeal,
      );
      expect(bySlug.get("general-feats").items[0].repo_path).toBe(originFeat);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("seeds old-*.txt pages, populates multi-edition/Gleam sibling_paths, and discovers missing troubadour/Gleam sub-items", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-pr1b-"));
    const contentDir = path.join(dir, "src/content");
    const archiveDir = path.join(dir, "_archive");
    try {
      const usopGrow =
        "src/content/ultimate-spheres-of-power/power/spheres/alteration/talents/grow.md";
      const origGrow =
        "src/content/spheres-of-power/power/spheres/alteration/talents/grow.md";
      const movClass =
        "src/content/city-of-seven-seraphs/power/classes/master-of-vagueries.md";
      const movDim =
        "src/content/city-of-seven-seraphs/power/class-features/master-of-vagueries/master-of-vagueries-diminish-su.md";
      const bladeArch =
        "src/content/arcforge-players-compendium/champions/archetypes/bladeshaper.md";
      const bladeGleam =
        "src/content/arcforge-campaign-setting-gleam-of-eternity/champions/archetypes/bladeshaper-gleam-of-eternity.md";
      const bladePool =
        "src/content/arcforge-players-compendium/champions/archetype-features/bladeshaper/bladeshaper-spell-pool.md";
      const bladeGleamPool =
        "src/content/arcforge-campaign-setting-gleam-of-eternity/champions/archetype-features/bladeshaper-gleam-of-eternity/bladeshaper-gleam-of-eternity-spell-pool.md";
      const bladeGleamProf =
        "src/content/arcforge-campaign-setting-gleam-of-eternity/champions/archetype-features/bladeshaper-gleam-of-eternity/bladeshaper-gleam-of-eternity-weapon-and-armor-proficiencies.md";
      const troubClass =
        "src/content/champions-of-the-spheres/champions/classes/troubadour.md";
      const troubQuirk =
        "src/content/champions-of-the-spheres/champions/class-traits/troubadour/troubadour-quirk-group-aid.md";

      writeTempFiles(contentDir, [
        [
          usopGrow.slice(12),
          "---\nid: grow\nname: Grow\ntier: basic\ntags: []\n---\n\nUltimate grow.\n",
        ],
        [
          origGrow.slice(12),
          "---\nid: grow\nname: Grow\ntier: basic\ntags: []\n---\n\nOriginal grow.\n",
        ],
        [
          movClass.slice(12),
          "---\nid: master-of-vagueries\nname: Master of Vagueries\nisPrestige: true\ntags: []\n---\n\nPrestige overview.\n",
        ],
        [
          movDim.slice(12),
          "---\nid: master-of-vagueries-diminish-su\nname: Diminish (Su)\nclassName: master-of-vagueries\ntags: []\n---\n\nDiminish foe.\n",
        ],
        [
          bladeArch.slice(12),
          "---\nid: bladeshaper\nname: Bladeshaper\ntags: []\n---\n\nPlayers Compendium bladeshaper.\n",
        ],
        [
          bladeGleam.slice(12),
          "---\nid: bladeshaper-gleam-of-eternity\nname: Bladeshaper (Gleam of Eternity)\ntags: []\n---\n\nGleam bladeshaper.\n",
        ],
        [
          bladePool.slice(12),
          "---\nid: bladeshaper-spell-pool\nname: Spell Pool\narchetypeId: bladeshaper\ntags: []\n---\n\nPC pool.\n",
        ],
        [
          bladeGleamPool.slice(12),
          "---\nid: bladeshaper-gleam-of-eternity-spell-pool\nname: Spell Pool\narchetypeId: bladeshaper-gleam-of-eternity\ntags: []\n---\n\nGleam pool.\n",
        ],
        [
          bladeGleamProf.slice(12),
          "---\nid: bladeshaper-gleam-of-eternity-weapon-and-armor-proficiencies\nname: Weapon and Armor Proficiencies\narchetypeId: bladeshaper-gleam-of-eternity\ntags: []\n---\n\nSimple weapons.\n",
        ],
        [
          troubClass.slice(12),
          "---\nid: troubadour\nname: Troubadour\ntags: []\n---\n\nTroubadour class.\n",
        ],
        [
          troubQuirk.slice(12),
          "---\nid: troubadour-quirk-group-aid\nname: Group Aid\nclassName: troubadour\ntags: []\n---\n\nAid allies.\n",
        ],
      ]);

      fs.mkdirSync(archiveDir, { recursive: true });
      fs.writeFileSync(
        path.join(archiveDir, "alteration.txt"),
        "title:Alteration\n[[tabview]]\n[[tab Ultimate]]\n++++ Grow\nUltimate grow.\n[[/tab]]\n[[tab Original]]\n[[include old-alteration]]\n[[/tab]]\n[[/tabview]]\n",
      );
      fs.writeFileSync(
        path.join(archiveDir, "old-alteration.txt"),
        "title:Old Alteration\n++++ Grow\nOriginal grow.\n",
      );
      fs.writeFileSync(
        path.join(archiveDir, "old-master-of-vagueries.txt"),
        "title:Old Master of Vagueries\n++ Diminish (Su)\nDiminish foe.\n",
      );
      fs.writeFileSync(
        path.join(archiveDir, "bladeshaper.txt"),
        [
          "title:Bladeshaper",
          "[[tabview]]",
          "[[tab Players Compendium]]",
          "Players Compendium bladeshaper.",
          "++ Spell Pool",
          "PC pool.",
          "++ Blade Skills",
          "Extra skill.",
          "[[/tab]]",
          "[[tab Gleam of Eternity]]",
          "Gleam bladeshaper.",
          "++ Proficiencies",
          "Simple weapons.",
          "++ Spell Pool",
          "Gleam pool.",
          "[[/tab]]",
          "[[/tabview]]",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(archiveDir, "troubadour.txt"),
        "title:Troubadour\n++++ Persona Quirks\n**Group Aid (Ex):** Aid allies.\n",
      );

      const inv = {
        meta: { archive_pages_total: 3, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "alteration",
            title: "Alteration",
            file: "alteration.txt",
            system: "power",
            category: "sphere",
            status: "ported",
            shard: "01_power_spheres",
            source_books: ["Ultimate Spheres of Power"],
            repo_paths: [],
            items: [
              {
                id: "grow",
                name: "Grow",
                kind: "talent",
                source_book: "Ultimate Spheres of Power",
                status: "ported",
                repo_path: usopGrow,
              },
            ],
          },
          {
            slug: "bladeshaper",
            title: "Bladeshaper",
            file: "bladeshaper.txt",
            system: "champions",
            category: "archetype",
            status: "ported",
            shard: "08_archetypes",
            repo_paths: [],
            items: [
              {
                id: "bladeshaper",
                name: "Bladeshaper",
                kind: "archetype",
                status: "ported",
                repo_path: bladeArch,
              },
              {
                id: "spell-pool",
                name: "Spell Pool",
                kind: "archetype-feature",
                status: "ported",
                repo_path: bladePool,
              },
              {
                id: "blade-skills",
                name: "Blade Skills",
                kind: "option",
                status: "ported",
                repo_path: bladeArch,
              },
            ],
          },
          {
            slug: "troubadour",
            title: "Troubadour",
            file: "troubadour.txt",
            system: "champions",
            category: "class",
            status: "ported",
            shard: "09_champions",
            repo_paths: [],
            items: [
              {
                id: "troubadour",
                name: "Troubadour",
                kind: "class",
                status: "ported",
                repo_path: troubClass,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, contentDir, {
        archiveDir,
        requireArchive: true,
      });
      const bySlug = new Map<string, any>(
        res.pages.map((p: any) => [p.slug, p]),
      );

      // 1. Seeded canonical-backed old-* page maps to Original book
      const oldAlt = bySlug.get("old-alteration");
      expect(oldAlt).toBeDefined();
      expect(oldAlt.items[0].repo_path).toBe(origGrow);
      expect(oldAlt.repo_paths).not.toContain(usopGrow);

      // 2. Seeded non-canonical old-* page infers prestige-class and discovers features
      const oldMov = bySlug.get("old-master-of-vagueries");
      expect(oldMov).toBeDefined();
      expect(oldMov.category).toBe("prestige-class");
      expect(oldMov.repo_paths).toEqual(
        expect.arrayContaining([movClass, movDim]),
      );

      // 3. Gleam of Eternity siblings attach only to matching tab items, plus Proficiencies discovery
      const blade = bySlug.get("bladeshaper");
      expect(blade.items[0].sibling_paths).toEqual([
        { repo_path: bladeGleam, tab: "Gleam of Eternity" },
      ]);
      expect(blade.items[1].sibling_paths).toEqual([
        { repo_path: bladeGleamPool, tab: "Gleam of Eternity" },
      ]);
      // Non-root Players-Compendium-only option must NOT attach Gleam root archetype
      expect(blade.items[2].sibling_paths).toBeUndefined();
      const gleamProfItem = blade.items.find(
        (i: any) =>
          i.id ===
          "bladeshaper-gleam-of-eternity-weapon-and-armor-proficiencies",
      );
      expect(gleamProfItem?.repo_path).toBe(bladeGleamProf);
      expect(gleamProfItem?.tab).toBe("Gleam of Eternity");

      // 4. Troubadour quirk discovered
      const troub = bySlug.get("troubadour");
      expect(troub.items.some((i: any) => i.repo_path === troubQuirk)).toBe(
        true,
      );
      expect(troub.repo_paths).toContain(troubQuirk);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("enforces Stage 3B mythic-feat isolation, archetype/class isolation, old-shifter priority, and own-class FCB matching", () => {
    const dir = fs.mkdtempSync(
      path.join(os.tmpdir(), "reconcile-stage3b-rules-"),
    );
    try {
      const contentDir = path.join(dir, "src/content");
      const archiveDir = path.join(dir, "archive");
      fs.mkdirSync(archiveDir, { recursive: true });

      const mythicContingency =
        "src/content/mythic-spheres-3/power/feats/mythic/contingency.md";
      const generalContingency =
        "src/content/spheres-of-power/power/feats/general/contingency.md";
      const pf1eCarrier =
        "src/content/ultimate-spheres-of-power/pf1e/classes/shaman.md";
      const shamanArch =
        "src/content/worlds-of-power/power/archetypes/shaman.md";
      const sopTrait =
        "src/content/spheres-of-power/power/class-traits/shifter/shifter-poison.md";
      const originTrait =
        "src/content/spheres-of-origin/power/class-traits/shifter/shifter-poison.md";
      const mageFcbs =
        "src/content/ultimate-spheres-of-power/power/articles/mageknight-fcbs.md";
      const symbiatFcbs =
        "src/content/ultimate-spheres-of-power/power/articles/symbiat-fcbs.md";

      writeTempFiles(contentDir, [
        [
          mythicContingency.slice(12),
          '---\nid: contingency\nname: Contingency (Mythic)\ntags: ["mythic"]\ntier: feat\n---\n\nSpend mythic power.\n',
        ],
        [
          generalContingency.slice(12),
          '---\nid: contingency\nname: Contingency\ntags: ["general"]\ntier: feat\n---\n\nSpend 10 minutes.\n',
        ],
        [
          pf1eCarrier.slice(12),
          "---\nid: shaman\nname: Shaman\n---\n\nCarrier stub.\n",
        ],
        [
          shamanArch.slice(12),
          "---\nid: shaman\nname: Shaman\nclassName: soul-weaver\n---\n\nShaman archetype intro.\n",
        ],
        [
          sopTrait.slice(12),
          "---\nid: shifter-poison\nname: Poison\nclassName: shifter\nfeatureId: shifter-bestial-trait\n---\n\nGain poison bite attack.\n",
        ],
        [
          originTrait.slice(12),
          "---\nid: shifter-poison\nname: Poison\nclassName: shifter\nfeatureId: shifter-bestial-trait\n---\n\nOrigin rewritten poison.\n",
        ],
        [
          mageFcbs.slice(12),
          "---\nid: mageknight-fcbs\nname: Mageknight FCBs\n---\n\n**Tiefling:** Gain +1/3 bonus on all saving throws.\n",
        ],
        [
          symbiatFcbs.slice(12),
          "---\nid: symbiat-fcbs\nname: Symbiat FCBs\n---\n\n**Tiefling:** Add +1/3 bonus to telekinesis damage.\n",
        ],
      ]);

      fs.writeFileSync(
        path.join(archiveDir, "general-feats.txt"),
        "title:General Feats\n+++ Contingency\nSpend 10 minutes.\n",
      );
      fs.writeFileSync(
        path.join(archiveDir, "shaman.txt"),
        "title:Shaman\nShaman archetype intro.\n",
      );
      fs.writeFileSync(
        path.join(archiveDir, "old-shifter.txt"),
        "title:Old Shifter\n++++ Poison (Ex)\nGain poison bite attack.\n",
      );
      fs.writeFileSync(
        path.join(archiveDir, "old-symbiat.txt"),
        "title:Old Symbiat\n**Tiefling:** Add +1/3 bonus to telekinesis damage.\n",
      );

      const inv = {
        meta: { archive_pages_total: 4, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "general-feats",
            title: "General Feats",
            file: "general-feats.txt",
            system: "power",
            category: "feats",
            status: "ported",
            repo_paths: [mythicContingency],
            items: [
              {
                id: "contingency",
                name: "Contingency",
                kind: "feat",
                status: "ported",
                repo_path: mythicContingency,
              },
            ],
          },
          {
            slug: "shaman",
            title: "Shaman",
            file: "shaman.txt",
            system: "power",
            category: "archetype",
            status: "ported",
            repo_paths: [pf1eCarrier, shamanArch],
            items: [
              {
                id: "shaman",
                name: "Shaman",
                kind: "archetype",
                status: "ported",
                repo_path: shamanArch,
              },
            ],
          },
          {
            slug: "old-shifter",
            title: "Old Shifter",
            file: "old-shifter.txt",
            system: "power",
            category: "class",
            status: "ported",
            repo_paths: [originTrait],
            items: [
              {
                id: "shifter-poison",
                name: "Poison",
                kind: "class-trait",
                source_book: "Spheres of Origin",
                status: "ported",
                repo_path: originTrait,
              },
            ],
          },
          {
            slug: "old-symbiat",
            title: "Old Symbiat",
            file: "old-symbiat.txt",
            system: "power",
            category: "class",
            status: "ported",
            repo_paths: [mageFcbs],
            items: [
              {
                id: "symbiat-fcb-tiefling",
                name: "Tiefling",
                kind: "fcb",
                status: "ported",
                repo_path: mageFcbs,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, contentDir, {
        archiveDir,
        requireArchive: true,
      });
      const bySlug = new Map<string, any>(
        res.pages.map((p: any) => [p.slug, p]),
      );

      expect(bySlug.get("general-feats").items[0].repo_path).toBe(
        generalContingency,
      );
      expect(
        bySlug
          .get("shaman")
          .items.some((i: any) => i.repo_path === pf1eCarrier),
      ).toBe(false);
      expect(bySlug.get("old-shifter").items[0].repo_path).toBe(sopTrait);
      expect(bySlug.get("old-symbiat").items[0].repo_path).toBe(symbiatFcbs);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("seeds canonical Ultimate-tab pages, filters _book.yaml original siblings, and blocks cross-category feat siblings", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-gen-"));
    try {
      const contentDir = path.join(dir, "src/content");
      const archiveDir = path.join(dir, "archive");
      fs.mkdirSync(archiveDir, { recursive: true });

      const mk = (rel: string, text: string) => {
        const full = path.join(contentDir, rel);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, text, "utf8");
      };

      const usopWand =
        "src/content/ultimate-spheres-of-power/power/magic-items/spell-engine/bolt-wand.md";
      const wikiWand =
        "src/content/spheres-of-power-wiki/power/magic-items/spell-engine/bolt-wand.md";
      const origShift =
        "src/content/shapeshifters-handbook/power/feats/alteration/shift-talent.md";
      const usopShift =
        "src/content/ultimate-spheres-of-power/power/feats/alteration/shift-talent.md";
      const origMastery =
        "src/content/conjurers-handbook/power/feats/companion/beast-bond.md";
      const otherCatMastery =
        "src/content/shapeshifters-handbook/power/feats/combat/beast-bond.md";
      const soiSpec =
        "src/content/arcforge-campaign-setting-spheres-of-influence/power/class-traits/incanter/incanter-sphere-specialization-tech.md";

      mk(
        "ultimate-spheres-of-power/_book.yaml",
        'title: "USoP"\nedition: "ultimate"\n',
      );
      mk(
        "shapeshifters-handbook/_book.yaml",
        'title: "Shapeshifters"\nedition: "original"\n',
      );
      mk(
        "arcforge-campaign-setting-spheres-of-influence/_book.yaml",
        'title: "Spheres of Influence"\nedition: "original"\n',
      );
      mk(
        "ultimate-spheres-of-power/power/magic-items/spell-engine/bolt-wand.md",
        "---\nid: bolt-wand\nname: Bolt Wand\ntags: []\n---\n\nA wand of bolts.\n",
      );
      mk(
        "spheres-of-power-wiki/power/magic-items/spell-engine/bolt-wand.md",
        "---\nid: bolt-wand\nname: Bolt Wand\ntags: []\n---\n\nA wand of bolts.\n",
      );
      mk(
        "ultimate-spheres-of-power/power/feats/alteration/shift-talent.md",
        "---\nid: shift-talent\nname: Shift Talent\ntags: []\n---\n\nShift body.\n",
      );
      mk(
        "shapeshifters-handbook/power/feats/alteration/shift-talent.md",
        "---\nid: shift-talent\nname: Shift Talent\ntags: []\n---\n\nShift body orig.\n",
      );
      mk(
        "conjurers-handbook/power/feats/companion/beast-bond.md",
        "---\nid: beast-bond\nname: Beast Bond\ntags: []\n---\n\nCompanion bond.\n",
      );
      mk(
        "shapeshifters-handbook/power/feats/combat/beast-bond.md",
        "---\nid: beast-bond\nname: Beast Bond\ntags: []\n---\n\nCombat bond.\n",
      );
      mk(
        "arcforge-campaign-setting-spheres-of-influence/power/class-traits/incanter/incanter-sphere-specialization-tech.md",
        "---\nid: incanter-sphere-specialization-tech\nname: Tech\ntags: []\n---\n\nTech spec.\n",
      );

      fs.writeFileSync(
        path.join(archiveDir, "old-spell-engines.txt"),
        "title:Old Spell Engines\n+++ Bolt Wand\nA wand of bolts.\n",
        "utf8",
      );
      fs.writeFileSync(
        path.join(archiveDir, "spell-engines.txt"),
        "title:Spell Engines\n[[tabview]]\n[[tab Ultimate]]\n+++ Bolt Wand\nA wand of bolts.\n[[/tab]]\n[[/tabview]]\n",
        "utf8",
      );
      fs.writeFileSync(
        path.join(archiveDir, "alteration.txt"),
        "title:Alteration\n+++ Shift Talent\nShift body.\n",
        "utf8",
      );
      fs.writeFileSync(
        path.join(archiveDir, "old-alteration.txt"),
        "title:Old Alteration\n+++ Shift Talent\nShift body orig.\n",
        "utf8",
      );
      fs.writeFileSync(
        path.join(archiveDir, "companion-feats.txt"),
        "title:Companion Feats\n++++ Beast Bond\nCompanion bond.\n",
        "utf8",
      );
      fs.writeFileSync(
        path.join(archiveDir, "tech.txt"),
        "title:Tech\n[[tabview]]\n[[tab Spheres of Influence]]\n++ Incanter Sphere Specialization\n++++ Tech\nTech spec.\n[[/tab]]\n[[/tabview]]\n",
        "utf8",
      );

      const inv = {
        meta: { archive_pages_total: 5, merged_prs_included: [] },
        summary: {
          out_of_scope_sibling_systems: {},
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {},
        pages: [
          {
            slug: "old-spell-engines",
            title: "Old Spell Engines",
            file: "old-spell-engines.txt",
            system: "power",
            category: "items",
            status: "ported",
            repo_paths: [wikiWand],
            items: [
              {
                id: "bolt-wand",
                name: "Bolt Wand",
                kind: "item",
                status: "ported",
                repo_path: wikiWand,
              },
            ],
          },
          {
            slug: "alteration",
            title: "Alteration",
            file: "alteration.txt",
            system: "power",
            category: "sphere",
            status: "ported",
            repo_paths: [usopShift],
            items: [
              {
                id: "shift-talent",
                name: "Shift Talent",
                kind: "feat",
                status: "ported",
                repo_path: usopShift,
              },
            ],
          },
          {
            slug: "old-alteration",
            title: "Old Alteration",
            file: "old-alteration.txt",
            system: "power",
            category: "sphere",
            status: "ported",
            repo_paths: [origShift],
            items: [
              {
                id: "shift-talent",
                name: "Shift Talent",
                kind: "feat",
                status: "ported",
                repo_path: origShift,
              },
            ],
          },
          {
            slug: "companion-feats",
            title: "Companion Feats",
            file: "companion-feats.txt",
            system: "power",
            category: "feats",
            status: "ported",
            repo_paths: [origMastery],
            items: [
              {
                id: "beast-bond",
                name: "Beast Bond",
                kind: "feat",
                status: "ported",
                repo_path: origMastery,
              },
            ],
          },
          {
            slug: "tech",
            title: "Tech",
            file: "tech.txt",
            system: "power",
            category: "sphere",
            status: "ported",
            repo_paths: [soiSpec],
            items: [
              {
                id: "tech",
                name: "Tech",
                kind: "other",
                section:
                  "Spheres of Influence / Incanter Sphere Specialization",
                status: "ported",
                repo_path: soiSpec,
              },
            ],
          },
        ],
      };

      const res = reconcileInventoryData(inv, contentDir, {
        archiveDir,
        requireArchive: true,
      });
      const bySlug = new Map<string, any>(
        res.pages.map((p: any) => [p.slug, p]),
      );

      expect(bySlug.has("spell-engines")).toBe(true);
      expect(bySlug.get("spell-engines").items[0].repo_path).toBe(usopWand);
      expect(
        bySlug.get("old-spell-engines").items[0].sibling_paths ?? [],
      ).toEqual([]);
      expect(bySlug.get("alteration").items[0].sibling_paths ?? []).toEqual([]);
      expect(
        bySlug
          .get("companion-feats")
          .items[0].sibling_paths?.some(
            (s: any) => s.repo_path === otherCatMastery,
          ) ?? false,
      ).toBe(false);
      expect(bySlug.get("tech").items[0].repo_path).toBe(soiSpec);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("applies entry-level edition ranking/siblings, colon-suffix discovery, Talent Types routing, and claimed host preservation", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-gen-test-"));
    const contentDir = path.join(dir, "src/content");
    const archiveDir = path.join(dir, "archive");
    try {
      writeTempFiles(contentDir, [
        ["mythic-spec/_book.yaml", "title: Mythic Spec\n"],
        [
          "mythic-spec/champions/articles/mythic-spec.md",
          "---\nid: mythic-spec\nname: Mythic Spec\n---\n\nChampion mythic text.\n",
        ],
        [
          "mythic-spec/power/articles/mythic-spec.md",
          "---\nid: mythic-spec\nname: Mythic Spec\nedition: original\n---\n\nOriginal power mythic text.\n",
        ],
        [
          "ultimate-spheres-of-power/_book.yaml",
          "title: Ultimate Spheres of Power\nedition: ultimate\n",
        ],
        [
          "ultimate-spheres-of-power/power/articles/engines.md",
          "---\nid: engines\nname: Engines\n---\n\nUltimate engine rules.\n",
        ],
        [
          "ultimate-spheres-of-power/power/feats/necrosis/between-two-worlds.md",
          "---\nid: between-two-worlds\nname: Between Two Worlds\n---\n\nUltimate feat.\n",
        ],
        ["spheres-of-power-wiki/_book.yaml", "title: Spheres of Power Wiki\n"],
        [
          "spheres-of-power-wiki/power/articles/engines.md",
          "---\nid: engines\nname: Engines\nedition: original\n---\n\nOriginal engine rules.\n",
        ],
        [
          "necromancers-handbook/_book.yaml",
          "title: Necromancer's Handbook\nedition: original\n",
        ],
        [
          "necromancers-handbook/power/feats/necrosis/between-two-worlds.md",
          "---\nid: between-two-worlds\nname: Between Two Worlds\n---\n\nOriginal feat.\n",
        ],
        [
          "spheres-of-power/_book.yaml",
          "title: Spheres of Power\nedition: original\n",
        ],
        [
          "spheres-of-power/power/spheres/fate/talents/judgment.md",
          "---\nid: judgment\nname: Judgment (Consecration)\n---\n\nConsecration text.\n",
        ],
        ["auspicians-handbook/_book.yaml", "title: Auspician's Handbook\n"],
        [
          "auspicians-handbook/power/spheres/fate/talents/judgment-motif.md",
          "---\nid: judgment-motif\nname: Judgment\n---\n\nMotif text.\n",
        ],
        ["barons-arena/_book.yaml", "title: Baron's Arena\n"],
        [
          "barons-arena/power/class-traits/incanter/incanter-divination-sub-specialization-precognition.md",
          '---\nid: incanter-divination-sub-specialization-precognition\nname: "Divination Sub-Specialization: Precognition"\nclassName: incanter\ntags: []\n---\n\nPrecognition powers.\n',
        ],
        ["spheres-of-guile/_book.yaml", "title: Spheres of Guile\n"],
        [
          "spheres-of-guile/guile/spheres/nav.md",
          "---\nid: nav\nname: Nav\ntags: []\n---\n\n## Nav Packages\n\n### Handle Route\n\nRoute prose here.\n\n[Waypoint]\n\n## Nav Talent Types\n\n**Pathing:** Some talents have the (pathing) tag.\n",
        ],
        [
          "spheres-of-guile/guile/spheres/nav/talents/pathing.md",
          "---\nid: pathing\nname: Pathing\ntags: []\n---\n\nBase pathing ability.\n",
        ],
        [
          "spheres-of-guile/guile/spheres/nav/talents/waypoint.md",
          "---\nid: waypoint\nname: Waypoint\ntags: []\n---\n\nGain the Waypoint effect when traveling with allies.\n",
        ],
        [
          "spheres-of-guile/guile/archetypes/arb.md",
          "---\nid: arb\nname: Arb\ntags: []\n---\n\nArb archetype overview.\n",
        ],
        [
          "spheres-of-guile/guile/archetype-features/arb/arb-watchful.md",
          "---\nid: arb-watchful\nname: Watchful\narchetypeId: arb\ntags: []\n---\n\nWatchful text.\n\nWatchful Addendum extra detection rules.\n",
        ],
      ]);
      writeTempFiles(archiveDir, [
        [
          "old-mythic-spec.txt",
          "title:Old Mythic Spec\nOriginal power mythic text.\n",
        ],
        [
          "engines.txt",
          "title:Engines\n[[tabview]]\n[[tab Ultimate]]\nUltimate engine rules.\n[[/tab]]\n[[tab Original]]\n[[include old-engines]]\n[[/tab]]\n[[/tabview]]\n",
        ],
        ["old-engines.txt", "title:Old Engines\nOriginal engine rules.\n"],
        [
          "necrosis-feats.txt",
          "title:Necrosis Feats\n++++ Between Two Worlds\nOriginal feat.\n",
        ],
        [
          "old-incanter.txt",
          "title:Old Incanter\n++++* Divination\n+++++* Divination Sub-Specialization: Tactician\nReroll missed attacks.\n",
        ],
        [
          "old-fate.txt",
          "title:Old Fate\n++++ Judgment (consecration)\nConsecration text.\n++++ Judgment (motif)\nMotif text.\n",
        ],
        [
          "nav.txt",
          "title:Nav\n++ Pathing (Ex)\nBase pathing ability.\n++ Nav Packages\n+++ Handle Route\nRoute prose here.\n++++ Waypoint\nGain the Waypoint effect when traveling with allies.\n++ Nav Talent Types\n++++ Pathing\nSome talents have the (pathing) tag.\n",
        ],
        [
          "arb.txt",
          "title:Arb\n++++ Watchful\nWatchful text.\n**Watchful Addendum:** Watchful Addendum extra detection rules.\n",
        ],
      ]);
      const result = reconcileInventoryData(
        {
          meta: {},
          summary: {},
          actionable_queues: {},
          pages: [
            {
              slug: "old-mythic-spec",
              title: "Old Mythic Spec",
              file: "old-mythic-spec.txt",
              system: "multi",
              category: "rules",
              status: "missing",
              items: [
                {
                  id: "mythic-spec",
                  name: "Mythic Spec",
                  kind: "rule",
                  section: "Root",
                  status: "missing",
                },
              ],
            },
            {
              slug: "engines",
              title: "Engines",
              file: "engines.txt",
              system: "power",
              category: "items",
              status: "missing",
              items: [
                {
                  id: "engines",
                  name: "Engines",
                  kind: "rule",
                  section: "Root",
                  status: "missing",
                },
              ],
            },
            {
              slug: "old-engines",
              title: "Old Engines",
              file: "old-engines.txt",
              system: "power",
              category: "items",
              status: "missing",
              items: [
                {
                  id: "engines",
                  name: "Engines",
                  kind: "rule",
                  section: "Root",
                  status: "missing",
                },
              ],
            },
            {
              slug: "necrosis-feats",
              title: "Necrosis Feats",
              file: "necrosis-feats.txt",
              system: "power",
              category: "feats",
              status: "missing",
              items: [
                {
                  id: "between-two-worlds",
                  name: "Between Two Worlds",
                  kind: "feat",
                  section: "The Necromancer's Handbook",
                  source_book: "Spheres of Power",
                  status: "missing",
                },
              ],
            },
            {
              slug: "old-incanter",
              title: "Old Incanter",
              file: "old-incanter.txt",
              system: "power",
              category: "class",
              status: "missing",
              items: [],
            },
            {
              slug: "old-fate",
              title: "Old Fate",
              file: "old-fate.txt",
              system: "power",
              category: "sphere",
              status: "missing",
              items: [
                {
                  id: "judgment-consecration",
                  name: "Judgment (consecration)",
                  kind: "talent",
                  section: "Old Fate",
                  status: "missing",
                },
                {
                  id: "judgment",
                  name: "Judgment",
                  kind: "talent",
                  section: "Motif Talents",
                  source_book: "Auspician's Handbook",
                  status: "ported",
                  repo_path:
                    "src/content/auspicians-handbook/power/spheres/fate/talents/judgment-motif.md",
                },
              ],
            },
            {
              slug: "nav",
              title: "Nav",
              file: "nav.txt",
              system: "guile",
              category: "sphere",
              status: "missing",
              items: [
                {
                  id: "pathing-ex",
                  name: "Pathing (Ex)",
                  kind: "talent",
                  section: "Nav Base Sphere",
                  status: "missing",
                },
                {
                  id: "handle-route",
                  name: "Handle Route",
                  kind: "sphere-package",
                  section: "Nav Packages",
                  status: "ported",
                  repo_path:
                    "src/content/spheres-of-guile/guile/spheres/nav.md",
                },
                {
                  id: "waypoint",
                  name: "Waypoint",
                  kind: "talent",
                  section: "Nav Packages",
                  status: "missing",
                },
                {
                  id: "pathing",
                  name: "Pathing",
                  kind: "talent",
                  section: "Nav Talent Types",
                  status: "ported",
                  repo_path:
                    "src/content/spheres-of-guile/guile/spheres/nav/talents/pathing.md",
                },
              ],
            },
            {
              slug: "arb",
              title: "Arb",
              file: "arb.txt",
              system: "guile",
              category: "archetype",
              status: "missing",
              items: [
                {
                  id: "watchful",
                  name: "Watchful",
                  kind: "archetype-feature",
                  section: "Class Features",
                  status: "missing",
                },
                {
                  id: "watchful-addendum",
                  name: "Watchful Addendum",
                  kind: "rule",
                  section: "Class Features",
                  status: "ported",
                  repo_path:
                    "src/content/spheres-of-guile/guile/archetypes/arb.md",
                },
              ],
            },
          ],
        },
        contentDir,
        { archiveDir, requireArchive: true },
      );
      const bySlug = new Map<string, any>(
        result.pages.map((p: any) => [p.slug, p]),
      );
      expect(bySlug.get("old-mythic-spec").items[0].repo_path).toBe(
        "src/content/mythic-spec/power/articles/mythic-spec.md",
      );
      expect(bySlug.get("engines").items[0].sibling_paths ?? []).toEqual([]);
      expect(bySlug.get("necrosis-feats").items.map((i: any) => i.id)).toEqual([
        "between-two-worlds",
      ]);
      expect(bySlug.get("old-incanter").items).toEqual([]);
      const oldFateJudgment = bySlug
        .get("old-fate")
        .items.find((i: any) => i.id === "judgment");
      expect(oldFateJudgment.repo_path).toBe(
        "src/content/auspicians-handbook/power/spheres/fate/talents/judgment-motif.md",
      );
      expect(oldFateJudgment.sibling_paths ?? []).toEqual([]);
      const navItems = new Map<string, any>(
        bySlug.get("nav").items.map((i: any) => [i.id, i]),
      );
      expect(navItems.get("pathing").repo_path).toBe(
        "src/content/spheres-of-guile/guile/spheres/nav.md",
      );
      expect(navItems.get("handle-route").repo_path).toBe(
        "src/content/spheres-of-guile/guile/spheres/nav.md",
      );
      const arbItems = new Map<string, any>(
        bySlug.get("arb").items.map((i: any) => [i.id, i]),
      );
      expect(arbItems.get("watchful-addendum").repo_path).toBe(
        "src/content/spheres-of-guile/guile/archetype-features/arb/arb-watchful.md",
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("auto-seeds missing meta, out-of-scope, in-scope, fallback, and old-backed archive pages", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-autoseed-"));
    const contentDir = path.join(dir, "src/content");
    const archiveDir = path.join(dir, "archive");
    try {
      const cecaeliaPath =
        "src/content/players-guide-to-skybourne/power/articles/cecaelia.md";
      const adamantPath =
        "src/content/spheres-of-guile/guile/archetypes/adamant-disciple.md";
      const adamantFeatPath =
        "src/content/spheres-of-guile/guile/archetype-features/adamant-disciple/adamant-disciple-inner-tranquility.md";
      const movPath =
        "src/content/city-of-seven-seraphs/power/classes/master-of-vagueries.md";

      writeTempFiles(contentDir, [
        [
          "players-guide-to-skybourne/_book.yaml",
          "title: Player's Guide to Skybourne\n",
        ],
        [
          cecaeliaPath.slice(12),
          "---\nid: cecaelia\nname: Cecaelia\ntags: []\n---\n\nCecaelia traits.\n",
        ],
        ["spheres-of-guile/_book.yaml", "title: Spheres of Guile\n"],
        [
          adamantPath.slice(12),
          "---\nid: adamant-disciple\nname: Adamant Disciple\nclassName: monk\ntags: []\n---\n\nAdamant intro.\n",
        ],
        [
          adamantFeatPath.slice(12),
          "---\nid: adamant-disciple-inner-tranquility\nname: Inner Tranquility\narchetypeId: adamant-disciple\ntags: []\n---\n\nGain tranquility.\n",
        ],
        [
          movPath.slice(12),
          "---\nid: master-of-vagueries\nname: Master of Vagueries\nisPrestige: true\ntags: []\n---\n\nShadow illusionist.\n",
        ],
      ]);

      writeTempFiles(archiveDir, [
        ["_template.txt", "title:Template\n[[module Pages]]\n"],
        [
          "1st-level-spirits.txt",
          "title:1st Level Spirits\nparent:pact-magic\n",
        ],
        [
          "cecaelia.txt",
          "title:Cecaelia\n[[tabview]]\n[[tab Player's Guide to Skybourne]]Cecaelia traits.[[/tab]]\n[[/tabview]]\n",
        ],
        [
          "adamant-disciple.txt",
          "title:Adamant Disciple\nparent:monk\nAdamant intro.\n++ ##4B0092|Inner Tranquility##\nGain tranquility.\n[[include sog-template]]\n",
        ],
        [
          "scion.txt",
          "title:Scion\n[[include sop-template]]\n++ Casting\nThis replaces elemental defense.\n",
        ],
        [
          "master-of-vagueries.txt",
          "title:Master Of Vagueries (Prestige Class)\nparent:shadow-fey\n**Hit Dice:** d6\nShadow illusionist.\n[[include coss]]\n",
        ],
        [
          "old-master-of-vagueries.txt",
          "title:Old Master Of Vagueries\nShadow illusionist.\n",
        ],
      ]);

      const res = reconcileInventoryData(
        {
          meta: {
            archive_pages_total: 1,
            out_of_scope_sibling_prescan_total: 0,
            merged_prs_included: [],
          },
          summary: {
            out_of_scope_sibling_systems: {},
            out_of_scope_discovered_in_audited_shards: [],
          },
          actionable_queues: {},
          pages: [
            {
              slug: "old-master-of-vagueries",
              title: "Old Master Of Vagueries",
              file: "old-master-of-vagueries.txt",
              system: "power",
              category: "prestige-class",
              status: "ported",
              shard: "old_sop_seeded",
              repo_paths: [movPath],
              items: [
                {
                  id: "master-of-vagueries",
                  name: "Master Of Vagueries",
                  kind: "prestige-class",
                  section: "Root",
                  status: "ported",
                  repo_path: movPath,
                },
              ],
            },
          ],
        },
        contentDir,
        { archiveDir, requireArchive: true },
      );

      const bySlug = new Map<string, any>(
        res.pages.map((p: any) => [p.slug, p]),
      );
      expect(res.meta.archive_pages_total).toBe(7);
      expect(res.meta.out_of_scope_sibling_prescan_total).toBe(1);
      expect(res.summary.pages_by_status).toEqual({
        meta: 1,
        missing: 1,
        "out-of-scope": 1,
        ported: 4,
      });

      expect(bySlug.get("_template")).toMatchObject({
        system: "meta",
        category: "meta",
        status: "meta",
        items: [],
      });
      expect(bySlug.get("1st-level-spirits")).toMatchObject({
        system: "out-of-scope",
        category: "out-of-scope",
        status: "out-of-scope",
        shard: "out_of_scope_prescan",
        items: [],
      });
      expect(bySlug.get("cecaelia")).toMatchObject({
        system: "power",
        category: "races",
        status: "ported",
        repo_paths: [cecaeliaPath],
      });
      expect(bySlug.get("adamant-disciple")).toMatchObject({
        system: "guile",
        category: "archetype",
        status: "ported",
      });
      expect(bySlug.get("adamant-disciple").repo_paths).toEqual([
        adamantPath,
        adamantFeatPath,
      ]);
      expect(bySlug.get("scion")).toMatchObject({
        system: "power",
        category: "archetype",
        status: "missing",
      });
      expect(bySlug.get("scion").items.map((i: any) => i.id)).toEqual([
        "scion",
        "casting",
      ]);
      expect(bySlug.get("master-of-vagueries")).toMatchObject({
        system: "power",
        category: "prestige-class",
        status: "ported",
        repo_paths: [movPath],
      });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("preserves inline text immediately after [[tab Name]] in extractTabSlices", () => {
    const raw = [
      "[[tabview]]",
      "[[tab Ultimate]]",
      "+++ Casting",
      "A sphere alchemist is a Mid-Caster.",
      "[[/tab]]",
      "[[tab Original]]**Casting:** An archaic alchemist may combine spheres.",
      "",
      "**Magic Talents:** Gains 1 per caster level.",
      "[[/tab]]",
      "[[/tabview]]",
    ].join("\n");
    const slices = extractTabSlices(raw);
    expect(slices.get("Original")).toContain(
      "**Casting:** An archaic alchemist may combine spheres.",
    );
    expect(slices.get("Original")).toContain(
      "**Magic Talents:** Gains 1 per caster level.",
    );
  });
});
