import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  evaluateInventoryAccuracy,
  parseCli,
  resolveArchiveLocations,
  runCli,
  WIKIDOT_ARCHIVE_ENV,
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

      fs.writeFileSync(
        path.join(tmpArchive, "sample-sphere.txt"),
        "title:Sample Sphere\nBend space.\n++ Warp Step\nTeleport 10 ft.\n++ Sample Sphere Talents\n++++ Quick Step [utility]\nMove fast.\n[[include sop-template]]\n",
        "utf8",
      );
      expect(
        runCli([
          "--page",
          "sample-sphere",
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

  it("resolves archive dirs portably via explicit flag, env var, and sibling fallback", () => {
    const tmpArchive = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-env-"));
    const pagesDir = path.join(tmpArchive, "pages");
    const explicitDir = path.join(tmpArchive, "explicit-pages");
    fs.mkdirSync(pagesDir, { recursive: true });
    fs.mkdirSync(explicitDir, { recursive: true });
    try {
      const fromEnv = resolveArchiveLocations(undefined, {
        [WIKIDOT_ARCHIVE_ENV]: tmpArchive,
      });
      expect(fromEnv).toEqual({
        archiveDir: pagesDir,
        archiveRepo: tmpArchive,
      });

      const cliEnv = parseCli(["--page", "sample"], {
        [WIKIDOT_ARCHIVE_ENV]: tmpArchive,
      });
      expect(cliEnv.archiveDir).toBe(pagesDir);

      const cliExplicit = parseCli(
        ["--page", "sample", "--archive-dir", explicitDir],
        { [WIKIDOT_ARCHIVE_ENV]: tmpArchive },
      );
      expect(cliExplicit.archiveDir).toBe(explicitDir);

      const missingDir = path.join(tmpArchive, "does-not-exist");
      expect(() => runCli(["--all", "--archive-dir", missingDir])).toThrowError(
        new RegExp(WIKIDOT_ARCHIVE_ENV),
      );

      const fallback = resolveArchiveLocations(undefined, {});
      expect(fallback.archiveDir).not.toContain(
        "/Projects/spheresofpower-wikidot-archive",
      );
      expect(fallback.archiveDir).toMatch(
        /spheresofpower-wikidot-archive\/pages$/,
      );
    } finally {
      fs.rmSync(tmpArchive, { recursive: true, force: true });
    }
  });

  it("ignores nested pages/pages/*.txt files during --since diff discovery", () => {
    const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-since-"));
    const pagesDir = path.join(tmpRepo, "pages");
    const nestedDir = path.join(pagesDir, "pages");
    const git = (args: string[]) =>
      execFileSync("git", ["-C", tmpRepo, ...args], {
        encoding: "utf8",
        stdio: "pipe",
      });
    try {
      fs.mkdirSync(nestedDir, { recursive: true });
      git(["init"]);
      git(["config", "user.email", "test@example.com"]);
      git(["config", "user.name", "Test"]);
      fs.writeFileSync(
        path.join(pagesDir, "base.txt"),
        "title:Base\n+ Intro\nBase.\n[[include sop-template]]\n",
      );
      git(["add", "."]);
      git(["commit", "-m", "initial"]);

      fs.writeFileSync(
        path.join(pagesDir, "added-rule.txt"),
        "title:Added Rule\n+ Intro\nTop-level prose.\n[[include sop-template]]\n",
      );
      fs.writeFileSync(
        path.join(nestedDir, "only-nested.txt"),
        "title:Nested\n+ Intro\nIgnored nested duplicate.\n",
      );
      git(["add", "."]);
      git(["commit", "-m", "add top and nested"]);

      expect(
        runCli(["--since", "HEAD~1", "--archive-dir", pagesDir, "--dry-run"]),
      ).toBe(0);
    } finally {
      fs.rmSync(tmpRepo, { recursive: true, force: true });
    }
  });
});
