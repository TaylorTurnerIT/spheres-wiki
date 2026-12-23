import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import {
  parseSyncCli,
  runRollingSync,
} from "../../../scripts/sync-wikidot-rolling.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

function setupTempSyncEnv() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-rolling-sync-"));
  const archiveRepo = path.join(root, "archive");
  const pagesDir = path.join(archiveRepo, "pages");
  const contentDir = path.join(root, "content");
  const stateFile = path.join(root, "wikidot-sync-state.json");
  const summaryOut = path.join(root, "summary.md");

  fs.mkdirSync(pagesDir, { recursive: true });
  fs.mkdirSync(contentDir, { recursive: true });

  const git = (args: string[]) =>
    execFileSync("git", ["-C", archiveRepo, ...args], {
      encoding: "utf8",
      stdio: "pipe",
    }).trim();

  git(["init"]);
  git(["config", "user.email", "test@example.com"]);
  git(["config", "user.name", "Test User"]);

  fs.writeFileSync(
    path.join(pagesDir, "base-rule.txt"),
    "title:Base Rule\n+ Overview\nBase rules text.\n[[include sop-template]]\n",
    "utf8",
  );
  git(["add", "."]);
  git(["commit", "-m", "initial archive"]);

  const initialSha = git(["rev-parse", "HEAD"]);
  const initialDate = git(["show", "-s", "--format=%cI", "HEAD"]);
  fs.writeFileSync(
    stateFile,
    `${JSON.stringify(
      {
        archiveRepo: "TaylorTurnerIT/spheresofpower-wikidot-archive",
        lastSyncedSha: initialSha,
        lastSyncedAt: initialDate,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  return {
    root,
    archiveRepo,
    pagesDir,
    contentDir,
    stateFile,
    summaryOut,
    initialSha,
    git,
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

function readState(stateFile: string) {
  return JSON.parse(fs.readFileSync(stateFile, "utf8"));
}

describe("scripts/sync-wikidot-rolling", () => {
  it("parses CLI flags with dry-run taking precedence over write", () => {
    const writeOpts = parseSyncCli([
      "--archive-dir",
      "/tmp/archive",
      "--write",
      "--json",
      "--since",
      "abc1234",
    ]);
    expect(writeOpts.write).toBe(true);
    expect(writeOpts.json).toBe(true);
    expect(writeOpts.since).toBe("abc1234");

    const dryOpts = parseSyncCli(["--write", "--dry-run"]);
    expect(dryOpts.write).toBe(false);
  });

  it("returns ok with changedPages=0 and skips state rewrite when since === HEAD", () => {
    const env = setupTempSyncEnv();
    try {
      const beforeRaw = fs.readFileSync(env.stateFile, "utf8");
      const beforeMtime = fs.statSync(env.stateFile).mtimeMs;

      const result = runRollingSync({
        archiveDir: env.archiveRepo,
        stateFile: env.stateFile,
        contentDir: env.contentDir,
        write: true,
        summaryOut: env.summaryOut,
      });

      expect(result.ok).toBe(true);
      expect(result.exitCode).toBe(0);
      expect(result.upToDate).toBe(true);
      expect(result.changedPages).toBe(0);
      expect(result.stateUpdated).toBe(false);
      expect(fs.readFileSync(env.stateFile, "utf8")).toBe(beforeRaw);
      expect(fs.statSync(env.stateFile).mtimeMs).toBe(beforeMtime);

      const summary = fs.readFileSync(env.summaryOut, "utf8");
      expect(summary).toContain("Already up to date");
      expect(summary).toContain("Changed archive pages:** 0");
    } finally {
      env.cleanup();
    }
  });

  it("ignores non-pages and nested pages/pages commits while advancing watermark", () => {
    const env = setupTempSyncEnv();
    try {
      const nestedDir = path.join(env.pagesDir, "pages");
      fs.mkdirSync(nestedDir, { recursive: true });
      fs.writeFileSync(path.join(env.archiveRepo, "README.md"), "# Archive\n");
      fs.writeFileSync(
        path.join(nestedDir, "nested-copy.txt"),
        "title:Nested\n+ Intro\nNested duplicate.\n[[include sop-template]]\n",
      );
      env.git(["add", "."]);
      env.git(["commit", "-m", "non-pages and nested"]);
      const headSha = env.git(["rev-parse", "HEAD"]);

      const result = runRollingSync({
        archiveDir: env.pagesDir,
        stateFile: env.stateFile,
        contentDir: env.contentDir,
        write: true,
        summaryOut: env.summaryOut,
      });

      expect(result.ok).toBe(true);
      expect(result.exitCode).toBe(0);
      expect(result.changedPages).toBe(0);
      expect(result.written).toBe(0);
      expect(result.stateUpdated).toBe(true);
      expect(readState(env.stateFile).lastSyncedSha).toBe(headSha);
    } finally {
      env.cleanup();
    }
  });

  it("skips out-of-scope pages, writes 0 content files, advances watermark, and records skipped summary", () => {
    const env = setupTempSyncEnv();
    try {
      fs.writeFileSync(
        path.join(env.pagesDir, "akashic-veil-sample.txt"),
        "title:Akashic Veil Sample\nparent:akashic-mysteries\n+ Veilweaving\nEssence pool rules.\n[[include akashic-template]]\n",
        "utf8",
      );
      env.git(["add", "."]);
      env.git(["commit", "-m", "add out-of-scope page"]);
      const headSha = env.git(["rev-parse", "HEAD"]);

      const result = runRollingSync({
        archiveDir: env.pagesDir,
        stateFile: env.stateFile,
        contentDir: env.contentDir,
        write: true,
        summaryOut: env.summaryOut,
      });

      expect(result.ok).toBe(true);
      expect(result.exitCode).toBe(0);
      expect(result.changedPages).toBe(1);
      expect(result.inScope).toHaveLength(0);
      expect(result.skippedOutOfScope).toHaveLength(1);
      expect(result.written).toBe(0);
      expect(result.stateUpdated).toBe(true);
      expect(fs.readdirSync(env.contentDir)).toHaveLength(0);
      expect(readState(env.stateFile).lastSyncedSha).toBe(headSha);

      const summary = fs.readFileSync(env.summaryOut, "utf8");
      expect(summary).toContain("Skipped Pages");
      expect(summary).toContain("akashic-veil-sample");
      expect(summary).toContain("out-of-scope");
    } finally {
      env.cleanup();
    }
  });

  it("writes valid Markdown for in-scope article and sphere pages, advances watermark, and generates summary", () => {
    const env = setupTempSyncEnv();
    try {
      fs.writeFileSync(
        path.join(env.pagesDir, "sample-rule.txt"),
        "title:Sample Rule\n+ Overview\nClean rules prose for testing.\n[[include sop-template]]\n",
        "utf8",
      );
      fs.writeFileSync(
        path.join(env.pagesDir, "sample-sphere.txt"),
        "title:Sample Sphere\nBend space.\n++ Warp Step\nTeleport 10 ft.\n++ Sample Sphere Talents\n++++ Quick Step [utility]\nMove fast.\n[[include sop-template]]\n",
        "utf8",
      );
      env.git(["add", "."]);
      env.git(["commit", "-m", "add article and sphere"]);
      const headSha = env.git(["rev-parse", "HEAD"]);
      const headDate = env.git(["show", "-s", "--format=%cI", "HEAD"]);

      const result = runRollingSync({
        archiveDir: env.pagesDir,
        stateFile: env.stateFile,
        contentDir: env.contentDir,
        write: true,
        summaryOut: env.summaryOut,
      });

      expect(result.ok).toBe(true);
      expect(result.exitCode).toBe(0);
      expect(result.changedPages).toBe(2);
      expect(result.inScope).toHaveLength(2);
      expect(result.written).toBeGreaterThanOrEqual(3);
      expect(result.stateUpdated).toBe(true);

      const articlePath = path.join(
        env.contentDir,
        "ultimate-spheres-of-power/power/articles/sample-rule.md",
      );
      const spherePath = path.join(
        env.contentDir,
        "ultimate-spheres-of-power/power/spheres/sample/sample.md",
      );
      const talentPath = path.join(
        env.contentDir,
        "ultimate-spheres-of-power/power/spheres/sample/talents/quick-step.md",
      );
      expect(fs.existsSync(articlePath)).toBe(true);
      expect(fs.existsSync(spherePath)).toBe(true);
      expect(fs.existsSync(talentPath)).toBe(true);
      expect(fs.readFileSync(articlePath, "utf8")).toContain(
        "Clean rules prose for testing.",
      );

      const nextState = readState(env.stateFile);
      expect(nextState.lastSyncedSha).toBe(headSha);
      expect(nextState.lastSyncedAt).toBe(headDate);

      const summary = fs.readFileSync(env.summaryOut, "utf8");
      expect(summary).toContain("Written Files");
      expect(summary).toContain("sample-rule.md");
      expect(summary).toContain("Watermark updated:** yes");
    } finally {
      env.cleanup();
    }
  });

  it("plans changes and writes summary in dry-run without touching contentDir or stateFile", () => {
    const env = setupTempSyncEnv();
    try {
      fs.writeFileSync(
        path.join(env.pagesDir, "dry-run-rule.txt"),
        "title:Dry Run Rule\n+ Overview\nDry run prose.\n[[include sop-template]]\n",
        "utf8",
      );
      env.git(["add", "."]);
      env.git(["commit", "-m", "add dry-run rule"]);

      const result = runRollingSync({
        archiveDir: env.pagesDir,
        stateFile: env.stateFile,
        contentDir: env.contentDir,
        write: false,
        summaryOut: env.summaryOut,
      });

      expect(result.ok).toBe(true);
      expect(result.exitCode).toBe(0);
      expect(result.plannedCount).toBe(1);
      expect(result.createdPaths).toEqual([
        "ultimate-spheres-of-power/power/articles/dry-run-rule.md",
      ]);
      expect(result.written).toBe(0);
      expect(result.stateUpdated).toBe(false);
      expect(fs.readdirSync(env.contentDir)).toHaveLength(0);
      expect(readState(env.stateFile).lastSyncedSha).toBe(env.initialSha);

      const summary = fs.readFileSync(env.summaryOut, "utf8");
      expect(summary).toContain("`dry-run`");
      expect(summary).toContain("Planned File Changes");
      expect(summary).toContain("dry-run-rule.md");
      expect(summary).toContain("Watermark updated:** no");
    } finally {
      env.cleanup();
    }
  });

  it("fails safely without advancing lastSyncedSha on unknown since SHA or converter error", () => {
    const env = setupTempSyncEnv();
    try {
      const badShaResult = runRollingSync({
        archiveDir: env.pagesDir,
        stateFile: env.stateFile,
        contentDir: env.contentDir,
        since: "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
        write: true,
        summaryOut: env.summaryOut,
      });
      expect(badShaResult.ok).toBe(false);
      expect(badShaResult.exitCode).toBe(1);
      expect(badShaResult.stateUpdated).toBe(false);
      expect(readState(env.stateFile).lastSyncedSha).toBe(env.initialSha);
      expect(fs.readFileSync(env.summaryOut, "utf8")).toContain("### Errors");

      fs.writeFileSync(
        path.join(env.pagesDir, "broken-rule.txt"),
        "title:Broken Rule\n[[include sop-template]]\n",
        "utf8",
      );
      env.git(["add", "."]);
      env.git(["commit", "-m", "add empty-body broken rule"]);

      const convErrResult = runRollingSync({
        archiveDir: env.pagesDir,
        stateFile: env.stateFile,
        contentDir: env.contentDir,
        write: true,
        summaryOut: env.summaryOut,
      });
      expect(convErrResult.ok).toBe(false);
      expect(convErrResult.exitCode).toBe(1);
      expect(convErrResult.errors.length).toBeGreaterThan(0);
      expect(convErrResult.written).toBe(0);
      expect(convErrResult.stateUpdated).toBe(false);
      expect(fs.readdirSync(env.contentDir)).toHaveLength(0);
      expect(readState(env.stateFile).lastSyncedSha).toBe(env.initialSha);
      expect(fs.readFileSync(env.summaryOut, "utf8")).toContain("### Errors");
    } finally {
      env.cleanup();
    }
  });

  it("renders quarantine table and collapsible <details> when >15 files are written", () => {
    const env = setupTempSyncEnv();
    try {
      const talents = Array.from(
        { length: 16 },
        (_v, i) =>
          `++++ Quick Talent ${i + 1} [utility]\nMove fast ${i + 1}.\n`,
      ).join("\n");
      fs.writeFileSync(
        path.join(env.pagesDir, "big-sphere.txt"),
        `title:Big Sphere\nBend space.\n++ Warp Step\nTeleport 10 ft.\n++ Big Sphere Talents\n${talents}\n++++ Unresolved Talent [UnknownBook]\nUnresolved source talent.\n[[include sop-template]]\n`,
        "utf8",
      );
      env.git(["add", "."]);
      env.git(["commit", "-m", "add big sphere with quarantine"]);
      const headSha = env.git(["rev-parse", "HEAD"]);

      const result = runRollingSync({
        archiveDir: env.pagesDir,
        stateFile: env.stateFile,
        contentDir: env.contentDir,
        write: true,
        summaryOut: env.summaryOut,
      });

      expect(result.ok).toBe(true);
      expect(result.exitCode).toBe(0);
      expect(result.written).toBeGreaterThan(15);
      expect(result.quarantined).toHaveLength(1);
      expect(result.stateUpdated).toBe(true);
      expect(readState(env.stateFile).lastSyncedSha).toBe(headSha);

      const summary = fs.readFileSync(env.summaryOut, "utf8");
      expect(summary).toContain("<details>");
      expect(summary).toContain("### Quarantined Entries (1)");
      expect(summary).toContain("Unresolved Talent");
    } finally {
      env.cleanup();
    }
  });

  it("defines valid triggers, permissions, safe env interpolation, and exact script path in wikidot-sync.yml", () => {
    const workflowPath = path.join(
      REPO_ROOT,
      ".github/workflows/wikidot-sync.yml",
    );
    const rawWorkflow = fs.readFileSync(workflowPath, "utf8");
    const parsed = parseYaml(rawWorkflow);

    expect(parsed.name).toBe("Rolling Wikidot Content Sync");
    expect(parsed.on.repository_dispatch.types).toContain(
      "wikidot-archive-updated",
    );
    expect(parsed.on.schedule).toEqual([{ cron: "30 3 * * *" }]);
    expect(parsed.on.workflow_dispatch.inputs.since_sha).toBeDefined();
    expect(parsed.on.workflow_dispatch.inputs.dry_run.default).toBe(false);
    expect(parsed.permissions).toEqual({
      contents: "write",
    });
    expect(parsed.concurrency).toEqual({
      group: "wikidot-rolling-sync",
      "cancel-in-progress": false,
    });

    const steps = parsed.jobs.sync.steps;
    for (const step of steps) {
      if (step.uses) {
        expect(step.uses).toMatch(/^[^@]+@[0-9a-f]{40}$/);
      }
    }
    const runBlocks = steps
      .map((step: { run?: string }) => step.run ?? "")
      .join("\n");
    expect(runBlocks).toContain("scripts/sync-wikidot-rolling.mjs");
    expect(runBlocks).toContain("--queue-file docs/import-queue.json");
    expect(runBlocks).toContain(
      "scripts/promote-import-queue.mjs --reconcile-main origin/main --queue-file docs/import-queue.json",
    );
    expect(runBlocks).toContain('git cat-file -e "MERGE_HEAD:$file"');
    expect(runBlocks).toContain('git rm -f --ignore-unmatch -- "$file"');
    expect(runBlocks).toContain("git push origin import-queue");
    expect(runBlocks).not.toContain("--force");
    expect(runBlocks).not.toMatch(
      /\$\{\{\s*(?:inputs|github\.event\.client_payload)/,
    );

    const syncStep = steps.find((step: { run?: string }) =>
      step.run?.includes("scripts/sync-wikidot-rolling.mjs"),
    );
    expect(syncStep.env.SINCE_SHA).toMatch(
      /^\$\{\{\s*inputs\.since_sha\s*\}\}$/,
    );
    expect(syncStep.env.DRY_RUN).toMatch(/^\$\{\{\s*inputs\.dry_run\s*\}\}$/);
  });

  it("discovers same-batch classes (warden-class) before archetypes (custodian, keeper) in dry-run", () => {
    const env = setupTempSyncEnv();
    try {
      fs.writeFileSync(
        path.join(env.pagesDir, "warden-class.txt"),
        [
          "title:Warden",
          "**Hit Die:** d10",
          "**Class Skills:** Climb",
          "||~ Level ||~ Base Attack Bonus ||~ Fort Save ||~ Ref Save ||~ Will Save ||~ Special ||",
          "|| 1st || +1 || +2 || +0 || +2 || Guard ||",
          "++ Guard (Su)",
          "At 1st level, guard allies.",
          "[[include som-template]]",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(env.pagesDir, "custodian.txt"),
        [
          "title:Custodian",
          "Dedicated wardens.",
          "++ Sole Guard (Su)",
          "Unlike a normal warden, select one charge. This alters guard.",
          "[[include som-template]]",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(env.pagesDir, "keeper.txt"),
        [
          "title:Keeper",
          "parent:warden-class",
          "++ Magical Guardian",
          "This alters guard.",
          "[[include som-template]]",
        ].join("\n"),
      );
      env.git(["add", "."]);
      env.git(["commit", "-m", "add warden class and archetypes"]);

      const result = runRollingSync({
        archiveDir: env.pagesDir,
        stateFile: env.stateFile,
        contentDir: env.contentDir,
        write: false,
        summaryOut: env.summaryOut,
      });

      expect(result.ok).toBe(true);
      expect(result.quarantined).toEqual([]);
      expect(result.createdPaths).toContain(
        "spheres-of-might/might/classes/warden.md",
      );
      expect(result.createdPaths).toContain(
        "spheres-of-might/might/archetypes/custodian.md",
      );
      expect(result.createdPaths).toContain(
        "spheres-of-might/might/archetypes/keeper.md",
      );
    } finally {
      env.cleanup();
    }
  });

  it("does not register same-batch prestige classes into batchClasses for archetype matching", () => {
    const env = setupTempSyncEnv();
    try {
      fs.writeFileSync(
        path.join(env.pagesDir, "sphere-amplifier.txt"),
        [
          "title:Sphere Amplifier (Prestige Class)",
          "**Requirements:** Spellcasting.",
          "**Hit Die:** d8",
          "**Class Skills:** Spellcraft",
          "||~ Level ||~ Base Attack Bonus ||~ Fort Save ||~ Ref Save ||~ Will Save ||~ Special ||",
          "|| 1st || +0 || +0 || +0 || +2 || Essence Pool ||",
          "++ Essence Pool (Su)",
          "At 1st level, gain an essence pool.",
          "[[include sop-template]]",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(env.pagesDir, "mystery-archetype.txt"),
        [
          "title:Mystery Archetype",
          "++ Casting",
          "This replaces essence pool.",
          "[[include sop-template]]",
        ].join("\n"),
      );
      env.git(["add", "."]);
      env.git(["commit", "-m", "add prestige class and unmatched archetype"]);

      const result = runRollingSync({
        archiveDir: env.pagesDir,
        stateFile: env.stateFile,
        contentDir: env.contentDir,
        write: false,
        summaryOut: env.summaryOut,
      });

      expect(result.ok).toBe(true);
      expect(result.quarantined).toHaveLength(1);
      expect(result.quarantined[0].slug).toBe("mystery-archetype");
    } finally {
      env.cleanup();
    }
  });

  it("preserves curated summary, skips semantically unchanged sibling files, and queues only changed files", () => {
    const env = setupTempSyncEnv();
    try {
      const queueFile = path.join(env.root, "import-queue.json");
      const unchangedPath = path.join(
        env.contentDir,
        "ultimate-spheres-of-power/power/spheres/sample/talents/steady-step.md",
      );
      const updatedPath = path.join(
        env.contentDir,
        "ultimate-spheres-of-power/power/spheres/sample/talents/quick-step.md",
      );
      fs.mkdirSync(path.dirname(unchangedPath), { recursive: true });
      const originalUnchanged = [
        "---",
        'id: "steady-step"',
        'name: "Steady Step"',
        'tags: ["utility"]',
        "tier: basic",
        'summary: "Curated steady summary."',
        "---",
        "",
        "Move 10 feet without provoking.",
        "",
      ].join("\n");
      fs.writeFileSync(unchangedPath, originalUnchanged, "utf8");
      fs.writeFileSync(
        updatedPath,
        [
          "---",
          'id: "quick-step"',
          'name: "Quick Step"',
          "tier: basic",
          "tags: []",
          'summary: "Curated quick summary."',
          "---",
          "",
          "Move 5 feet as a swift action.",
          "",
        ].join("\n"),
        "utf8",
      );

      fs.writeFileSync(
        path.join(env.pagesDir, "sample-2.txt"),
        [
          "title:sample-2",
          "+ Sample Talents",
          "++++ Steady Step [utility]",
          "Move 10 feet without provoking.",
          "++++ Quick Step",
          "Move 15 feet as a swift action.",
          "++++ Brand New Step",
          "Teleport 20 feet.",
          "[[include sop-template]]",
        ].join("\n"),
        "utf8",
      );
      env.git(["add", "."]);
      env.git(["commit", "-m", "update sample-2 talents"]);

      const result = runRollingSync({
        archiveDir: env.pagesDir,
        stateFile: env.stateFile,
        queueFile,
        contentDir: env.contentDir,
        write: true,
        summaryOut: env.summaryOut,
      });

      expect(result.ok).toBe(true);
      expect(result.createdPaths).toEqual([
        "ultimate-spheres-of-power/power/spheres/sample/talents/brand-new-step.md",
      ]);
      expect(result.updatedPaths).toEqual([
        "ultimate-spheres-of-power/power/spheres/sample/talents/quick-step.md",
      ]);
      expect(result.unchanged).toBe(1);
      expect(fs.readFileSync(unchangedPath, "utf8")).toBe(originalUnchanged);

      const updatedRaw = fs.readFileSync(updatedPath, "utf8");
      expect(updatedRaw).toContain("summary: Curated quick summary.");
      expect(updatedRaw).toContain("Move 15 feet as a swift action.");

      const newTalentRaw = fs.readFileSync(
        path.join(
          env.contentDir,
          "ultimate-spheres-of-power/power/spheres/sample/talents/brand-new-step.md",
        ),
        "utf8",
      );
      expect(newTalentRaw).not.toContain("summary:");

      expect(result.missingSummaries).toEqual([
        "sites/spheres/src/content/ultimate-spheres-of-power/power/spheres/sample/talents/brand-new-step.md",
      ]);
      expect(fs.readFileSync(env.summaryOut, "utf8")).toContain(
        "### Missing LLM Summaries (1)",
      );

      const queue = JSON.parse(fs.readFileSync(queueFile, "utf8"));
      expect(queue.items).toHaveLength(1);
      expect(queue.items[0].files).toEqual([
        "sites/spheres/src/content/ultimate-spheres-of-power/power/spheres/sample/talents/brand-new-step.md",
        "sites/spheres/src/content/ultimate-spheres-of-power/power/spheres/sample/talents/quick-step.md",
      ]);
      expect(queue.items[0].missingSummaries).toEqual([
        "sites/spheres/src/content/ultimate-spheres-of-power/power/spheres/sample/talents/brand-new-step.md",
      ]);
    } finally {
      env.cleanup();
    }
  });
});
