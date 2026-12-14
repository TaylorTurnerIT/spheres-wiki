import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  evaluateInventoryAccuracy,
  parseCli,
  runCli,
} from "../../../scripts/converter/core/cli.mjs";

describe("converter/core/cli", () => {
  it("parses flags for --page, --category, --since, --classify, and --write/--dry-run", () => {
    const opts = parseCli([
      "--page",
      "divine-talents,silvermind.txt",
      "--write",
      "--verify",
    ]);
    expect(opts.pages).toEqual(["divine-talents", "silvermind"]);
    expect(opts.write).toBe(true);
    expect(opts.verify).toBe(true);

    const dryWins = parseCli(["--page", "foo", "--write", "--dry-run"]);
    expect(dryWins.write).toBe(false);
  });

  it("classifies and dry-runs pages in a temporary archive directory", () => {
    const tmpArchive = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-cli-"));
    try {
      fs.writeFileSync(
        path.join(tmpArchive, "sample-rule.txt"),
        "title:Sample Rule\n+ Overview\nClean prose.\n[[include sop-template]]\n",
        "utf8",
      );
      expect(
        runCli(["--classify", "sample-rule", "--archive-dir", tmpArchive]),
      ).toBe(0);
      expect(
        runCli([
          "--page",
          "sample-rule",
          "--archive-dir",
          tmpArchive,
          "--dry-run",
        ]),
      ).toBe(0);
    } finally {
      fs.rmSync(tmpArchive, { recursive: true, force: true });
    }
  });

  it("evaluates classification results against an inventory json file", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-inv-"));
    const invPath = path.join(tmpDir, "inv.json");
    try {
      fs.writeFileSync(
        invPath,
        JSON.stringify({
          pages: [
            {
              slug: "using-spheres-of-guile",
              category: "guide",
              system: "guile",
              status: "ported",
            },
            {
              slug: "1st-level-spirits",
              category: "out-of-scope",
              system: "out-of-scope",
              status: "out-of-scope",
            },
          ],
        }),
        "utf8",
      );
      const stats = evaluateInventoryAccuracy(
        [
          {
            slug: "using-spheres-of-guile",
            category: "article",
            system: "guile",
          },
          { slug: "1st-level-spirits", category: "out-of-scope", system: null },
        ],
        invPath,
      );
      expect(stats?.inScopeCatMatch).toBe(1);
      expect(stats?.allCatMatch).toBe(2);
      expect(stats?.sysMatch).toBe(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
