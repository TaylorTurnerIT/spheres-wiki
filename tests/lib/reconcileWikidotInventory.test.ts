import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildContentIndex,
  reconcileInventoryData,
  renderInventoryMarkdown,
} from "../../scripts/reconcile-wikidot-inventory.mjs";

function makeTempContentTree() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-test-"));
  const write = (rel: string, content: string) => {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  };
  write(
    "spheres-of-power-wiki/power/articles/the-classic-mage.md",
    "---\nid: the-classic-mage\nname: The Classic Mage\ntags: []\n---\n\nBody.\n",
  );
  write(
    "mythic-rules-archive/mythic/articles/mythic-sample.md",
    "---\nid: mythic-sample\nname: Mythic Sample\ntags: []\n---\n\nStaged.\n",
  );
  write(
    "spheres-of-guile/guile/classes/courser.md",
    "---\nid: courser\nname: Courser\ntags: []\n---\n\nCourser class.\n",
  );
  write(
    "spheres-of-guile/guile/class-features/courser/weapon-and-armor-proficiency.md",
    "---\nid: weapon-and-armor-proficiency\nname: Weapon and Armor Proficiency\nclassName: courser\ntags: []\n---\n\nCourser proficiency.\n",
  );
  write(
    "woodfaring-adventures/might/classes/aeronaut-captain.md",
    "---\nid: aeronaut-captain\nname: Aeronaut Captain\ntags: []\n---\n\nAeronaut Captain class.\n",
  );
  write(
    "woodfaring-adventures/might/class-features/aeronaut-captain/aeronaut-captain-weapon-and-armor-proficiency.md",
    "---\nid: aeronaut-captain-weapon-and-armor-proficiency\nname: Weapon and Armor Proficiency\nclassName: aeronaut-captain\ntags: []\n---\n\nAeronaut proficiency.\n",
  );
  write(
    "barons-uncanny-gateway/guile/feats/reliance/arcane-ambition.md",
    "---\nid: arcane-ambition\nname: Arcane Ambition\ntags: [reliance]\ntier: feat\n---\n\nReliance feat.\n",
  );
  write(
    "ultimate-engineering/might/articles/ai-and-mechanoids.md",
    "---\nid: ai-and-mechanoids\nname: AI and Mechanoids\ntags: []\n---\n\n## Bestial AI\n\n## Guardian AI\n",
  );
  write(
    "spheres-of-power/power/spheres/conjuration/talents/bestial.md",
    "---\nid: bestial\nname: Bestial\ntier: basic\ntags: []\n---\n\nPower conjuration talent.\n",
  );
  write(
    "spheres-of-power/power/spheres/protection/talents/guardian-ai.md",
    "---\nid: guardian-ai\nname: Guardian AI\ntier: basic\ntags: []\n---\n\nUnrelated Power talent.\n",
  );
  return dir;
}

function buildSampleInventory() {
  return {
    meta: { archive_pages_total: 6, merged_prs_included: [] },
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
    pages: [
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
    ],
  };
}

describe("reconcile-wikidot-inventory", () => {
  it("excludes out_of_scope_prescan and enforces parent and system scoping", () => {
    const tempDir = makeTempContentTree();
    try {
      const index = buildContentIndex(tempDir);
      expect(index.totalFiles).toBe(10);
      expect(index.stagedBySystem).toEqual({ mythic: 1 });

      const reconciled = reconcileInventoryData(
        buildSampleInventory(),
        tempDir,
      );
      const bySlug = new Map<string, any>(
        reconciled.pages.map((p: any) => [p.slug, p]),
      );

      const auditedTotal = Object.values(
        reconciled.summary.audited_pages_by_status as Record<string, number>,
      ).reduce((sum: number, n: number) => sum + n, 0);
      expect(auditedTotal).toBe(5);
      expect(reconciled.summary.pages_by_status["out-of-scope"]).toBe(1);

      const aeronaut = bySlug.get("aeronaut-captain");
      expect(aeronaut?.status).toBe("ported");
      expect(aeronaut?.items[1]?.repo_path).toBe(
        "src/content/woodfaring-adventures/might/class-features/aeronaut-captain/aeronaut-captain-weapon-and-armor-proficiency.md",
      );

      const reliance = bySlug.get("reliance");
      expect(reliance?.status).toBe("partial");
      expect(reliance?.items[1]?.repo_path).toBe(
        "src/content/barons-uncanny-gateway/guile/feats/reliance/arcane-ambition.md",
      );
      expect(reliance?.items[0]?.status).toBe("missing");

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
      expect(md).toContain("Audited shard pages (5)");
      expect(md).toContain("#169");
      expect(md).toContain("#170");
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
