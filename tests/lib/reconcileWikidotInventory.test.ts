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
  return dir;
}

describe("reconcile-wikidot-inventory", () => {
  it("separates live and staged files and reconciles example builds with parked roadmap docs", () => {
    const tempDir = makeTempContentTree();
    try {
      const index = buildContentIndex(tempDir);
      expect(index.totalFiles).toBe(2);
      expect(index.liveBySystem).toEqual({ power: 1 });
      expect(index.stagedBySystem).toEqual({ mythic: 1 });

      const sampleInventory = {
        meta: {
          archive_pages_total: 2,
          merged_prs_included: [],
        },
        summary: {
          out_of_scope_sibling_systems: {
            "mythic-rules": { label: "Mythic Rules", pages: 1 },
          },
          out_of_scope_discovered_in_audited_shards: [],
        },
        actionable_queues: {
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
            shard: "prescan_out_of_scope",
            repo_paths: [],
            items: [],
          },
        ],
      };

      const reconciled = reconcileInventoryData(sampleInventory, tempDir);
      expect(reconciled.summary.pages_by_status.ported).toBe(1);
      expect(reconciled.summary.pages_by_status["out-of-scope"]).toBe(1);
      expect(reconciled.actionable_queues.p4_example_builds).toEqual([]);

      const md = renderInventoryMarkdown(reconciled);
      expect(md).toContain("#169");
      expect(md).toContain("#170");
      expect(md).toContain("the-classic-mage");
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
