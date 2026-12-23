import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildImportQueuePayload,
  gitReadFilesBatch,
  inferQueuePathMeta,
  parseBuildPayloadCli,
} from "../../../scripts/build-import-queue-payload.mjs";
import {
  computeLiveHref,
  createEmptyQueue,
  readImportQueue,
  removeQueueEntries,
  updateQueueEntryStatus,
  upsertQueueEntries,
  writeImportQueue,
} from "../../../scripts/lib/import-queue.mjs";
import {
  assertValidEntrySummary,
  parseVerificationVerdict,
  requiresEntrySummary,
  validatePromotedMarkdown,
} from "../../../scripts/lib/import-queue-guards.mjs";
import {
  parsePromoteCli,
  runPromoteCli,
} from "../../../scripts/promote-import-queue.mjs";
import {
  parseSyncCli,
  runRollingSync,
} from "../../../scripts/sync-wikidot-rolling.mjs";

function git(cwd: string, args: string[]) {
  return execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    stdio: "pipe",
  }).trim();
}

function setupTempGitRepo(prefix: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  git(dir, ["init"]);
  git(dir, ["config", "user.email", "test@example.com"]);
  git(dir, ["config", "user.name", "Test User"]);
  return dir;
}

describe("scripts/lib/import-queue", () => {
  it("creates, reads, writes, upserts, updates status, and removes queue items cleanly", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-iq-lib-"));
    try {
      const queueFile = path.join(tmpDir, "docs/import-queue.json");
      expect(readImportQueue(queueFile)).toEqual(createEmptyQueue());

      const base = createEmptyQueue("sha-1");
      const q1 = upsertQueueEntries(
        base,
        [
          {
            slug: "alpha-article",
            title: "Alpha Article",
            category: "article",
            system: "power",
            edition: "ultimate",
            bookSlug: "ultimate-spheres-of-power",
            changeType: "new",
            queuedAt: "2026-12-01T00:00:00Z",
            archiveSha: "sha-1",
            files: [
              "src/content/ultimate-spheres-of-power/power/articles/alpha-article.md",
            ],
            liveHref: "/power/articles/alpha-article/",
            metrics: {
              recall: 1,
              changedNumbers: [],
              changedNegations: [],
              warnings: [],
              quarantinedCount: 0,
            },
          },
          {
            slug: "beta-sphere",
            title: "Beta Sphere",
            category: "sphere",
            system: "might",
            edition: null,
            bookSlug: "spheres-of-might",
            changeType: "new",
            queuedAt: "2026-12-02T00:00:00Z",
            archiveSha: "sha-1",
            files: ["src/content/spheres-of-might/might/spheres/beta/beta.md"],
            liveHref: "/might/beta/",
            metrics: {
              recall: 0.99,
              changedNumbers: [],
              changedNegations: [],
              warnings: [],
              quarantinedCount: 0,
            },
          },
        ],
        { archiveHead: "sha-1", updatedAt: "2026-12-02T00:00:00Z" },
      );

      expect(q1.items.map((i) => i.slug)).toEqual([
        "beta-sphere",
        "alpha-article",
      ]);
      expect(q1.items.every((i) => i.status === "pending")).toBe(true);

      const q2 = updateQueueEntryStatus(q1, "alpha-article", {
        status: "needs-review",
        reviewNotes: "Check table alignment",
        reviewedAt: "2026-12-02T01:00:00Z",
      });
      expect(
        q2.items.find((i) => i.slug === "alpha-article")?.reviewNotes,
      ).toBe("Check table alignment");

      expect(() =>
        updateQueueEntryStatus(q2, "alpha-article", {
          status: "invalid" as "pending",
        }),
      ).toThrow(/Invalid queue status/);
      expect(() =>
        updateQueueEntryStatus(q2, "missing-slug", { status: "validated" }),
      ).toThrow(/Queue item not found/);

      // Re-upserting with a new archiveSha resets status to pending and clears stale review fields.
      const q3 = upsertQueueEntries(
        q2,
        [
          {
            slug: "alpha-article",
            title: "Alpha Article",
            category: "article",
            system: "power",
            archiveSha: "sha-2",
            queuedAt: "2026-12-03T00:00:00Z",
            files: [
              "src/content/ultimate-spheres-of-power/power/articles/alpha-article.md",
            ],
          },
        ],
        { archiveHead: "sha-2", updatedAt: "2026-12-03T00:00:00Z" },
      );
      const refreshed = q3.items.find((i) => i.slug === "alpha-article");
      expect(refreshed?.status).toBe("pending");
      expect(refreshed?.reviewNotes).toBeNull();
      expect(refreshed?.reviewedAt).toBeNull();
      // Existing entry preserved.
      expect(q3.items.find((i) => i.slug === "beta-sphere")).toBeDefined();

      const q4 = removeQueueEntries(q3, ["beta-sphere"], {
        updatedAt: "2026-12-03T02:00:00Z",
      });
      expect(q4.items.map((i) => i.slug)).toEqual(["alpha-article"]);

      writeImportQueue(queueFile, q4);
      expect(readImportQueue(queueFile)).toEqual(q4);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("computes liveHref across categories and returns null for staged or unknown entries", () => {
    expect(
      computeLiveHref({
        category: "sphere",
        system: "power",
        slug: "warp-sphere",
        files: ["src/content/usop/power/spheres/warp/warp.md"],
      }),
    ).toBe("/power/warp/");
    expect(
      computeLiveHref({
        category: "class",
        system: "might",
        slug: "warden-class",
        files: ["src/content/som/might/classes/warden.md"],
      }),
    ).toBe("/might/classes/warden/");
    expect(
      computeLiveHref({
        category: "archetype",
        system: "power",
        slug: "cycle-watcher",
        files: ["src/content/book/power/archetypes/cycle-watcher.md"],
        className: "incanter",
      }),
    ).toBe("/power/classes/incanter/cycle-watcher/");
    expect(
      computeLiveHref({
        category: "archetype",
        system: "power",
        slug: "cycle-watcher",
      }),
    ).toBe("/archetypes/");
    expect(
      computeLiveHref({
        category: "article",
        system: "guile",
        slug: "skill-uses",
        files: ["src/content/sog/guile/articles/skill-uses.md"],
      }),
    ).toBe("/guile/articles/skill-uses/");
    expect(
      computeLiveHref({
        category: "article",
        system: "power",
        slug: "casting-traditions",
        files: ["src/content/usop/power/articles/casting-traditions.md"],
      }),
    ).toBe("/power/casting-traditions/");
    expect(
      computeLiveHref({
        category: "article",
        system: null,
        slug: "changelog-note",
      }),
    ).toBe("/articles/changelog-note/");
    expect(
      computeLiveHref({
        category: "feats",
        system: "might",
        slug: "combat-feats",
      }),
    ).toBe("/feats/");
    expect(
      computeLiveHref({
        category: "magic-items",
        system: "power",
        slug: "wands",
      }),
    ).toBe("/magic-items/");
    expect(
      computeLiveHref({
        category: "traditions",
        system: "power",
        slug: "casting-traditions-2",
      }),
    ).toBe("/power/casting-traditions/");
    expect(
      computeLiveHref({
        category: "article",
        system: "mythic",
        slug: "mythic-intro",
      }),
    ).toBeNull();
    expect(
      computeLiveHref({
        category: "class",
        system: "pf1e",
        slug: "fighter",
      }),
    ).toBeNull();
    expect(
      computeLiveHref({
        category: "meta",
        system: null,
        slug: "about",
      }),
    ).toBeNull();
  });
});

describe("sync-wikidot-rolling queue mode", () => {
  it("parses --queue-file and --queue flags cleanly", () => {
    const withFile = parseSyncCli(["--queue-file", "/tmp/q.json", "--write"]);
    expect(withFile.queueFile).toBe("/tmp/q.json");

    const withFlag = parseSyncCli(["--queue"]);
    expect(withFlag.queueFile).toMatch(/docs\/import-queue\.json$/);

    const withoutFlag = parseSyncCli(["--write"]);
    expect(withoutFlag.queueFile).toBeUndefined();
  });

  it("queues new and updated pages with metrics and preserves prior pending items", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-iq-sync-"));
    try {
      const archiveRepo = setupTempGitRepo("spheres-iq-archive-");
      const pagesDir = path.join(archiveRepo, "pages");
      const contentDir = path.join(tmpDir, "content");
      const stateFile = path.join(tmpDir, "wikidot-sync-state.json");
      const queueFile = path.join(tmpDir, "import-queue.json");
      const summaryOut = path.join(tmpDir, "summary.md");
      fs.mkdirSync(pagesDir, { recursive: true });
      fs.mkdirSync(contentDir, { recursive: true });

      fs.writeFileSync(
        path.join(pagesDir, "existing-rule.txt"),
        "title:Existing Rule\n+ Overview\nInitial rule text.\n[[include sop-template]]\n",
      );
      git(archiveRepo, ["add", "."]);
      git(archiveRepo, ["commit", "-m", "initial"]);
      const initSha = git(archiveRepo, ["rev-parse", "HEAD"]);
      const initDate = git(archiveRepo, ["show", "-s", "--format=%cI", "HEAD"]);

      fs.writeFileSync(
        stateFile,
        `${JSON.stringify(
          {
            archiveRepo: "TaylorTurnerIT/spheresofpower-wikidot-archive",
            lastSyncedSha: initSha,
            lastSyncedAt: initDate,
          },
          null,
          2,
        )}\n`,
      );

      // Seed existing converted file so modifying existing-rule yields changeType: "updated".
      const existingMd = path.join(
        contentDir,
        "ultimate-spheres-of-power/power/articles/existing-rule.md",
      );
      fs.mkdirSync(path.dirname(existingMd), { recursive: true });
      fs.writeFileSync(
        existingMd,
        "---\nid: existing-rule\nname: Existing Rule\ntags: []\n---\n\nInitial rule text.\n",
      );

      // Commit 1: add new-rule.txt
      fs.writeFileSync(
        path.join(pagesDir, "new-rule.txt"),
        "title:New Rule\n+ Intro\nBrand new rule prose with 10 feet.\n[[include sop-template]]\n",
      );
      git(archiveRepo, ["add", "."]);
      git(archiveRepo, ["commit", "-m", "add new-rule"]);
      const sha1 = git(archiveRepo, ["rev-parse", "HEAD"]);

      const r1 = runRollingSync({
        archiveDir: pagesDir,
        stateFile,
        queueFile,
        contentDir,
        write: true,
        summaryOut,
      });

      expect(r1.ok).toBe(true);
      expect(r1.queueUpdated).toBe(true);
      expect(r1.queuedSlugs).toEqual(["new-rule"]);
      expect(fs.readFileSync(summaryOut, "utf8")).toContain(
        "Import queue updated:** yes (1 queued)",
      );

      const qAfter1 = readImportQueue(queueFile);
      expect(qAfter1.archiveHead).toBe(sha1);
      expect(qAfter1.items).toHaveLength(1);
      expect(qAfter1.items[0]).toMatchObject({
        slug: "new-rule",
        title: "New Rule",
        category: "article",
        system: "power",
        changeType: "new",
        status: "pending",
        archiveSha: sha1,
        liveHref: "/power/articles/new-rule/",
      });
      expect(qAfter1.items[0].metrics.recall).toBeGreaterThan(0.95);

      // Commit 2: update existing-rule.txt
      fs.writeFileSync(
        path.join(pagesDir, "existing-rule.txt"),
        "title:Existing Rule\n+ Overview\nUpdated rule text with 20 feet.\n[[include sop-template]]\n",
      );
      git(archiveRepo, ["add", "."]);
      git(archiveRepo, ["commit", "-m", "update existing-rule"]);
      const sha2 = git(archiveRepo, ["rev-parse", "HEAD"]);

      const r2 = runRollingSync({
        archiveDir: pagesDir,
        stateFile,
        queueFile,
        contentDir,
        write: true,
      });

      expect(r2.ok).toBe(true);
      expect(r2.queueUpdated).toBe(true);
      expect(r2.queuedSlugs).toEqual(["existing-rule"]);

      const qAfter2 = readImportQueue(queueFile);
      expect(qAfter2.archiveHead).toBe(sha2);
      expect(qAfter2.items).toHaveLength(2);
      const updatedItem = qAfter2.items.find((i) => i.slug === "existing-rule");
      expect(updatedItem?.changeType).toBe("updated");
      expect(qAfter2.items.find((i) => i.slug === "new-rule")).toBeDefined();

      fs.rmSync(archiveRepo, { recursive: true, force: true });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("scripts/promote-import-queue and scripts/build-import-queue-payload", () => {
  it("lists, marks, builds safe static payloads, and promotes validated entries with _book.yaml", async () => {
    const repoDir = setupTempGitRepo("spheres-iq-repo-");
    try {
      // Base commit on main
      fs.mkdirSync(path.join(repoDir, "src/content"), { recursive: true });
      fs.mkdirSync(path.join(repoDir, "docs"), { recursive: true });
      writeImportQueue(
        path.join(repoDir, "docs/import-queue.json"),
        createEmptyQueue("arch-0"),
      );
      fs.writeFileSync(
        path.join(repoDir, "docs/wikidot-sync-state.json"),
        `${JSON.stringify(
          {
            archiveRepo: "TaylorTurnerIT/spheresofpower-wikidot-archive",
            lastSyncedSha: "arch-0",
            lastSyncedAt: "2026-12-01T00:00:00Z",
          },
          null,
          2,
        )}\n`,
      );
      git(repoDir, ["add", "."]);
      git(repoDir, ["commit", "-m", "init main"]);
      git(repoDir, ["branch", "-M", "main"]);

      // Build payload when import-queue branch is absent -> empty manifest
      const emptyOutDir = path.join(repoDir, "dist/import-queue-empty");
      const emptyManifest = await buildImportQueuePayload(
        parseBuildPayloadCli([
          "--repo-dir",
          repoDir,
          "--queue-ref",
          "import-queue",
          "--out-dir",
          emptyOutDir,
        ]),
      );
      expect(emptyManifest.queueSha).toBeNull();
      expect(emptyManifest.count).toBe(0);
      expect(emptyManifest.items).toEqual([]);

      // Create import-queue branch with new book, markdown entries, and queue ledger
      git(repoDir, ["checkout", "-b", "import-queue"]);
      const bookDir = path.join(repoDir, "src/content/new-apoc-book");
      fs.mkdirSync(path.join(bookDir, "power/articles"), { recursive: true });
      fs.writeFileSync(
        path.join(bookDir, "_book.yaml"),
        'title: "New Apocrypha Book"\npublisher: "Drop Dead Studios"\npublishedDate: "2026-12-01"\n',
      );
      fs.writeFileSync(
        path.join(bookDir, "power/articles/pending-page.md"),
        [
          "---",
          "id: pending-page",
          "name: Pending Page",
          "tags: []",
          "---",
          "",
          "Safe prose paragraph with <script>alert(1)</script> inline.",
          "",
          "![tracker](https://tracker.example/pixel.png) [bad](javascript:alert(1))",
          "",
          "*Source: New Apocrypha Book*",
          "",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(bookDir, "power/articles/validated-page.md"),
        [
          "---",
          "id: validated-page",
          "name: Validated Page",
          "tags: []",
          'summary: "Reference article covering validated sample rules."',
          "---",
          "",
          "Validated rule text.",
          "",
        ].join("\n"),
      );

      const qFile = path.join(repoDir, "docs/import-queue.json");
      const queue = upsertQueueEntries(
        createEmptyQueue("arch-1"),
        [
          {
            slug: "pending-page",
            title: "Pending Page",
            category: "article",
            system: "power",
            edition: "ultimate",
            bookSlug: "new-apoc-book",
            changeType: "new",
            queuedAt: "2026-12-05T00:00:00Z",
            archiveSha: "arch-1",
            files: ["src/content/new-apoc-book/power/articles/pending-page.md"],
            missingSummaries: [
              "src/content/new-apoc-book/power/articles/pending-page.md",
            ],
            liveHref: "/power/articles/pending-page/",
          },
          {
            slug: "validated-page",
            title: "Validated Page",
            category: "article",
            system: "power",
            edition: "ultimate",
            bookSlug: "new-apoc-book",
            changeType: "new",
            queuedAt: "2026-12-04T00:00:00Z",
            archiveSha: "arch-1",
            files: [
              "src/content/new-apoc-book/power/articles/validated-page.md",
            ],
            liveHref: "/power/articles/validated-page/",
          },
        ],
        { archiveHead: "arch-1", updatedAt: "2026-12-05T00:00:00Z" },
      );
      writeImportQueue(qFile, queue);

      // Exercise CLI mark-needs-review and mark-validated on import-queue
      runPromoteCli(
        parsePromoteCli([
          "--mark-needs-review",
          "pending-page",
          "--notes",
          "Verify script stripping",
          "--queue-file",
          qFile,
        ]),
      );
      runPromoteCli(
        parsePromoteCli([
          "--mark-validated",
          "validated-page",
          "--queue-file",
          qFile,
        ]),
      );

      const listRes = runPromoteCli(
        parsePromoteCli(["--list", "--queue-file", qFile]),
      );
      if (listRes.mode !== "list") {
        throw new Error(`Expected list mode, got ${listRes.mode}`);
      }
      expect(listRes.counts).toEqual({
        pending: 0,
        needsReview: 1,
        validated: 1,
        total: 2,
      });

      git(repoDir, ["add", "."]);
      git(repoDir, ["commit", "-m", "queue two items"]);

      // Switch back to main and build payload from import-queue ref
      git(repoDir, ["checkout", "main"]);
      const outDir = path.join(repoDir, "dist/import-queue");
      const manifest = await buildImportQueuePayload(
        parseBuildPayloadCli([
          "--repo-dir",
          repoDir,
          "--queue-ref",
          "import-queue",
          "--out-dir",
          outDir,
        ]),
      );

      expect(manifest.count).toBe(1);
      expect(manifest.counts).toEqual({
        pending: 0,
        needsReview: 1,
        validated: 1,
      });
      expect(manifest.items[0].slug).toBe("pending-page");
      expect(manifest.items[0].bookTitle).toBe("New Apocrypha Book");
      expect(manifest.items[0].reviewNotes).toBe("Verify script stripping");

      const itemPayload = JSON.parse(
        fs.readFileSync(path.join(outDir, "items/pending-page.json"), "utf8"),
      );
      expect(itemPayload.entries).toHaveLength(1);
      expect(itemPayload.entries[0].bodyHtml).not.toContain("<script>");
      expect(itemPayload.entries[0].bodyHtml).not.toContain("<img");
      expect(itemPayload.entries[0].bodyHtml).not.toContain("tracker.example");
      expect(itemPayload.entries[0].bodyHtml).not.toContain("javascript:");
      expect(itemPayload.entries[0].bodyHtml).not.toContain("Source:");
      expect(itemPayload.entries[0].bodyHtml).toContain("Safe prose paragraph");
      expect(
        fs.existsSync(path.join(outDir, "items/validated-page.json")),
      ).toBe(false);

      // Promote validated items from import-queue into main working tree
      const promoteRes = runPromoteCli(
        parsePromoteCli([
          "--all-validated",
          "--queue-ref",
          "import-queue",
          "--repo-dir",
          repoDir,
          "--content-dir",
          path.join(repoDir, "src/content"),
          "--queue-file",
          qFile,
          "--state-file",
          path.join(repoDir, "docs/wikidot-sync-state.json"),
          "--prune-queue",
        ]),
      );
      if (promoteRes.mode !== "promote") {
        throw new Error(`Expected promote mode, got ${promoteRes.mode}`);
      }

      expect(promoteRes.promotedSlugs).toEqual(["validated-page"]);
      expect(promoteRes.copiedBookYamls).toEqual([
        "sites/spheres/src/content/new-apoc-book/_book.yaml",
      ]);
      expect(
        fs.existsSync(
          path.join(repoDir, "src/content/new-apoc-book/_book.yaml"),
        ),
      ).toBe(true);
      expect(
        fs.existsSync(
          path.join(
            repoDir,
            "src/content/new-apoc-book/power/articles/validated-page.md",
          ),
        ),
      ).toBe(true);
      expect(promoteRes.queuePruned).toBe(true);
      expect(promoteRes.stateUpdated).toBe(false); // pending-page still remains

      // Promoting pending-page while it still contains raw <script> is blocked deterministically (#267/#268).
      expect(() =>
        runPromoteCli(
          parsePromoteCli([
            "--promote",
            "pending-page",
            "--queue-ref",
            "import-queue",
            "--repo-dir",
            repoDir,
            "--content-dir",
            path.join(repoDir, "src/content"),
            "--queue-file",
            qFile,
            "--state-file",
            path.join(repoDir, "docs/wikidot-sync-state.json"),
            "--prune-queue",
          ]),
        ),
      ).toThrow(/Security validation failed/);

      // Clean the entry on import-queue, apply an isolated-verifier verdict JSON, then promote -> advances state SHA.
      git(repoDir, ["add", "."]);
      git(repoDir, ["commit", "-m", "commit promoted validated-page"]);
      git(repoDir, ["checkout", "import-queue"]);
      fs.writeFileSync(
        path.join(bookDir, "power/articles/pending-page.md"),
        [
          "---",
          "id: pending-page",
          "name: Pending Page",
          "tags: []",
          "---",
          "",
          "Safe prose paragraph after review.",
          "",
        ].join("\n"),
      );
      git(repoDir, ["add", "."]);
      git(repoDir, ["commit", "-m", "clean pending page"]);
      git(repoDir, ["checkout", "main"]);

      // Promoting pending-page before LLM summary is authored is blocked deterministically.
      expect(() =>
        runPromoteCli(
          parsePromoteCli([
            "--promote",
            "pending-page",
            "--queue-ref",
            "import-queue",
            "--repo-dir",
            repoDir,
            "--content-dir",
            path.join(repoDir, "src/content"),
            "--queue-file",
            qFile,
          ]),
        ),
      ).toThrow(/missing a required LLM-authored frontmatter summary/);

      const verdictFile = path.join(repoDir, "verdict.json");
      // Marking validated while missingSummaries remain uncovered is rejected.
      fs.writeFileSync(
        verdictFile,
        JSON.stringify({
          slug: "pending-page",
          archiveSha: "arch-1",
          verdict: "validated",
          notes: "Clean prose verified.",
        }),
      );
      expect(() =>
        runPromoteCli(
          parsePromoteCli([
            "--apply-verdict",
            verdictFile,
            "--queue-file",
            qFile,
          ]),
        ),
      ).toThrow(/required summaries are missing/);

      // Out-of-scope summary path in verdict is rejected.
      fs.writeFileSync(
        verdictFile,
        JSON.stringify({
          slug: "pending-page",
          archiveSha: "arch-1",
          verdict: "validated",
          notes: "Clean prose verified.",
          summaries: {
            "src/content/new-apoc-book/power/articles/other-page.md":
              "Should be rejected.",
          },
        }),
      );
      expect(() =>
        runPromoteCli(
          parsePromoteCli([
            "--apply-verdict",
            verdictFile,
            "--queue-file",
            qFile,
          ]),
        ),
      ).toThrow(/is not in queued files/);

      // Valid isolated-verifier verdict with LLM-authored summary clears missingSummaries and injects summary on promotion.
      fs.writeFileSync(
        verdictFile,
        JSON.stringify({
          slug: "pending-page",
          archiveSha: "arch-1",
          verdict: "validated",
          notes: "Clean prose verified.",
          summaries: {
            "src/content/new-apoc-book/power/articles/pending-page.md":
              "Reviewed rule entry detailing safe pending mechanics.",
          },
        }),
      );
      const verdictRes = runPromoteCli(
        parsePromoteCli([
          "--apply-verdict",
          verdictFile,
          "--queue-file",
          qFile,
        ]),
      );
      if (verdictRes.mode !== "apply-verdict") {
        throw new Error(`Expected apply-verdict mode, got ${verdictRes.mode}`);
      }
      expect(verdictRes.verdict).toBe("validated");
      expect(verdictRes.summariesApplied).toBe(1);

      // Stale archiveSha verdict must be rejected.
      fs.writeFileSync(
        verdictFile,
        JSON.stringify({
          slug: "pending-page",
          archiveSha: "stale-sha",
          verdict: "validated",
          notes: "Stale verdict.",
        }),
      );
      expect(() =>
        runPromoteCli(
          parsePromoteCli([
            "--apply-verdict",
            verdictFile,
            "--queue-file",
            qFile,
          ]),
        ),
      ).toThrow(/Stale verification verdict/);

      const promoteRest = runPromoteCli(
        parsePromoteCli([
          "--promote",
          "pending-page",
          "--queue-ref",
          "import-queue",
          "--repo-dir",
          repoDir,
          "--content-dir",
          path.join(repoDir, "src/content"),
          "--queue-file",
          qFile,
          "--state-file",
          path.join(repoDir, "docs/wikidot-sync-state.json"),
          "--prune-queue",
          "--advance-state-sha",
          "arch-1",
        ]),
      );
      if (promoteRest.mode !== "promote") {
        throw new Error(`Expected promote mode, got ${promoteRest.mode}`);
      }
      expect(promoteRest.stateUpdated).toBe(true);
      expect(promoteRest.advancedStateSha).toBe("arch-1");
      const promotedPendingRaw = fs.readFileSync(
        path.join(
          repoDir,
          "src/content/new-apoc-book/power/articles/pending-page.md",
        ),
        "utf8",
      );
      expect(promotedPendingRaw).toContain(
        "summary: Reviewed rule entry detailing safe pending mechanics.",
      );
      const finalState = JSON.parse(
        fs.readFileSync(
          path.join(repoDir, "docs/wikidot-sync-state.json"),
          "utf8",
        ),
      );
      expect(finalState.lastSyncedSha).toBe("arch-1");
    } finally {
      fs.rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("enforces LLM-only summary guards, exempts tags/sphere overviews, and writes verdict summaries on disk", () => {
    expect(
      requiresEntrySummary(
        "sites/spheres/src/content/__built-in__/tags/spell.md",
      ),
    ).toBe(false);
    expect(
      requiresEntrySummary(
        "sites/spheres/src/content/ultimate-spheres-of-power/power/spheres/warp/warp.md",
      ),
    ).toBe(false);
    expect(
      requiresEntrySummary(
        "sites/spheres/src/content/ultimate-spheres-of-power/power/spheres/warp.md",
      ),
    ).toBe(false);
    expect(
      requiresEntrySummary(
        "sites/spheres/src/content/ultimate-spheres-of-power/power/spheres/warp/talents/quick-teleport.md",
      ),
    ).toBe(true);
    expect(
      requiresEntrySummary(
        "sites/spheres/src/content/ultimate-spheres-of-power/power/articles/origins.md",
      ),
    ).toBe(true);

    expect(assertValidEntrySummary("  Clean single-line summary.  ")).toBe(
      "Clean single-line summary.",
    );
    expect(() => assertValidEntrySummary("   ")).toThrow(/must be non-empty/);
    expect(() => assertValidEntrySummary("Line 1\nLine 2")).toThrow(
      /must be a single line/,
    );
    expect(() => assertValidEntrySummary("a".repeat(221))).toThrow(
      /character limit/,
    );
    expect(() =>
      assertValidEntrySummary("Inject <script>alert(1)</script>"),
    ).toThrow(/failed security validation/);
    expect(() =>
      parseVerificationVerdict({
        verdict: "validated",
        notes: "Checked.",
        summaries: {
          "sites/spheres/src/content/book/power/articles/a.md": "Bad\u200Btext",
        },
      }),
    ).toThrow(/failed security validation/);

    // Tag definitions and sphere overview files promote cleanly without `summary:`.
    expect(() =>
      validatePromotedMarkdown(
        "---\nid: custom-tag\nlabel: Custom Tag\ndescription: A tag.\n---\n",
        "sites/spheres/src/content/__built-in__/tags/custom-tag.md",
      ),
    ).not.toThrow();
    expect(() =>
      validatePromotedMarkdown(
        "---\nid: warp\nname: Warp\ndescription: Teleportation magic.\n---\n\nOverview body.\n",
        "sites/spheres/src/content/ultimate-spheres-of-power/power/spheres/warp/warp.md",
      ),
    ).not.toThrow();

    // Applying a verdict with --content-dir containing the queued file updates its frontmatter on disk.
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "spheres-iq-disk-"));
    try {
      const contentDir = path.join(tmpDir, "content");
      const entryRel =
        "sites/spheres/src/content/apoc/power/spheres/warp/talents/blink-step.md";
      const entryPath = path.join(
        contentDir,
        "apoc/power/spheres/warp/talents/blink-step.md",
      );
      fs.mkdirSync(path.dirname(entryPath), { recursive: true });
      fs.writeFileSync(
        entryPath,
        "---\nid: blink-step\nname: Blink Step\ntags: []\n---\n\nTeleport 10 feet as a swift action.\n",
      );
      const qFile = path.join(tmpDir, "import-queue.json");
      writeImportQueue(
        qFile,
        upsertQueueEntries(
          createEmptyQueue("sha-disk"),
          [
            {
              slug: "blink-step-page",
              title: "Blink Step",
              category: "sphere",
              system: "power",
              archiveSha: "sha-disk",
              files: [entryRel],
              missingSummaries: [entryRel],
            },
          ],
          { archiveHead: "sha-disk", updatedAt: "2026-12-07T00:00:00Z" },
        ),
      );
      const verdictFile = path.join(tmpDir, "verdict.json");
      fs.writeFileSync(
        verdictFile,
        JSON.stringify({
          slug: "blink-step-page",
          archiveSha: "sha-disk",
          verdict: "validated",
          notes: "Verified text and authored summary.",
          summaries: {
            [entryRel]: "Teleport up to 10 feet as a swift action.",
          },
        }),
      );
      const res = runPromoteCli(
        parsePromoteCli([
          "--apply-verdict",
          verdictFile,
          "--queue-file",
          qFile,
          "--content-dir",
          contentDir,
        ]),
      );
      expect(res.mode).toBe("apply-verdict");
      const updatedDisk = fs.readFileSync(entryPath, "utf8");
      expect(updatedDisk).toContain(
        "summary: Teleport up to 10 feet as a swift action.",
      );
      expect(updatedDisk).toContain("Teleport 10 feet as a swift action.");
      const updatedQueue = readImportQueue(qFile);
      expect(updatedQueue.items[0].missingSummaries).toBeUndefined();
      expect(updatedQueue.items[0].summaries?.[entryRel]).toBe(
        "Teleport up to 10 feet as a swift action.",
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("rejects path traversal and unsafe slugs in promote and payload builder", async () => {
    const repoDir = setupTempGitRepo("spheres-iq-safe-");
    try {
      fs.mkdirSync(path.join(repoDir, "src/content"), { recursive: true });
      fs.mkdirSync(path.join(repoDir, "docs"), { recursive: true });
      const qFile = path.join(repoDir, "docs/import-queue.json");
      writeImportQueue(
        qFile,
        upsertQueueEntries(
          createEmptyQueue("arch-1"),
          [
            {
              slug: "escape-entry",
              title: "Escape Entry",
              category: "article",
              system: "power",
              changeType: "new",
              archiveSha: "arch-1",
              files: ["../outside.md"],
            },
            {
              slug: "dot-book",
              title: "Dot Book",
              category: "article",
              system: "power",
              changeType: "new",
              archiveSha: "arch-1",
              files: ["./book/power/articles/dot-book.md"],
            },
            {
              slug: "abs-entry",
              title: "Abs Entry",
              category: "article",
              system: "power",
              changeType: "new",
              archiveSha: "arch-1",
              files: ["/etc/passwd"],
            },
            {
              slug: "workflow-entry",
              title: "Workflow Entry",
              category: "article",
              system: "power",
              changeType: "new",
              archiveSha: "arch-1",
              files: [".github/workflows/deploy.yml"],
            },
            {
              slug: "script-entry",
              title: "Script Entry",
              category: "article",
              system: "power",
              changeType: "new",
              archiveSha: "arch-1",
              files: ["scripts/validate.mjs"],
            },
            {
              slug: "non-md-entry",
              title: "Non MD Entry",
              category: "article",
              system: "power",
              changeType: "new",
              archiveSha: "arch-1",
              files: ["src/content/book/power/articles/evil.mjs"],
            },
            {
              slug: ".",
              title: "Single Dot",
              category: "article",
              system: "power",
              changeType: "new",
              archiveSha: "arch-1",
              files: ["src/content/book/power/articles/dot.md"],
            },
          ],
          { archiveHead: "arch-1", updatedAt: "2026-12-05T00:00:00Z" },
        ),
      );
      git(repoDir, ["add", "."]);
      git(repoDir, ["commit", "-m", "unsafe queue entries"]);
      git(repoDir, ["branch", "-M", "import-queue"]);

      for (const badSlug of [
        "escape-entry",
        "dot-book",
        "abs-entry",
        "workflow-entry",
        "script-entry",
        "non-md-entry",
      ]) {
        expect(() =>
          runPromoteCli(
            parsePromoteCli([
              "--promote",
              badSlug,
              "--queue-ref",
              "import-queue",
              "--repo-dir",
              repoDir,
              "--content-dir",
              path.join(repoDir, "src/content"),
              "--queue-file",
              qFile,
              "--dry-run",
            ]),
          ),
        ).toThrow(/Unsafe/);
      }

      await expect(
        buildImportQueuePayload(
          parseBuildPayloadCli([
            "--repo-dir",
            repoDir,
            "--queue-ref",
            "import-queue",
            "--out-dir",
            path.join(repoDir, "dist/import-queue"),
          ]),
        ),
      ).rejects.toThrow(/Unsafe queue item slug "\."/);
    } finally {
      fs.rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("reconciles import-queue against main by pruning already-promoted items only", () => {
    const repoDir = setupTempGitRepo("spheres-iq-reconcile-");
    try {
      const bookDir = path.join(repoDir, "src/content/book/power/articles");
      fs.mkdirSync(bookDir, { recursive: true });
      fs.mkdirSync(path.join(repoDir, "docs"), { recursive: true });
      fs.writeFileSync(
        path.join(bookDir, "promoted-new.md"),
        "---\nid: promoted-new\nname: Promoted New\ntags: []\n---\n\nPromoted body.\n",
      );
      fs.writeFileSync(
        path.join(bookDir, "updated-live.md"),
        "---\nid: updated-live\nname: Updated Live\ntags: []\n---\n\nOld body.\n",
      );
      fs.writeFileSync(
        path.join(bookDir, "promoted-update.md"),
        "---\nid: promoted-update\nname: Promoted Update\ntags: []\n---\n\nUpdated body.\n",
      );
      git(repoDir, ["add", "."]);
      git(repoDir, ["commit", "-m", "main state"]);
      git(repoDir, ["branch", "-M", "main"]);

      git(repoDir, ["checkout", "-b", "import-queue"]);
      // Pending new item (absent from main)
      fs.writeFileSync(
        path.join(bookDir, "still-pending.md"),
        "---\nid: still-pending\nname: Still Pending\ntags: []\n---\n\nPending body.\n",
      );
      // Pending update (differs from main)
      fs.writeFileSync(
        path.join(bookDir, "updated-live.md"),
        "---\nid: updated-live\nname: Updated Live\ntags: []\n---\n\nNew unpromoted body.\n",
      );

      const qFile = path.join(repoDir, "docs/import-queue.json");
      writeImportQueue(
        qFile,
        upsertQueueEntries(
          createEmptyQueue("arch-2"),
          [
            {
              slug: "promoted-new",
              title: "Promoted New",
              category: "article",
              system: "power",
              changeType: "new",
              archiveSha: "arch-2",
              files: ["src/content/book/power/articles/promoted-new.md"],
            },
            {
              slug: "promoted-update",
              title: "Promoted Update",
              category: "article",
              system: "power",
              changeType: "updated",
              archiveSha: "arch-2",
              files: ["src/content/book/power/articles/promoted-update.md"],
            },
            {
              slug: "still-pending",
              title: "Still Pending",
              category: "article",
              system: "power",
              changeType: "new",
              archiveSha: "arch-2",
              files: ["src/content/book/power/articles/still-pending.md"],
            },
            {
              slug: "updated-live",
              title: "Updated Live",
              category: "article",
              system: "power",
              changeType: "updated",
              archiveSha: "arch-2",
              files: ["src/content/book/power/articles/updated-live.md"],
            },
          ],
          { archiveHead: "arch-2", updatedAt: "2026-12-06T00:00:00Z" },
        ),
      );

      const dryRes = runPromoteCli(
        parsePromoteCli([
          "--reconcile-main",
          "main",
          "--repo-dir",
          repoDir,
          "--content-dir",
          path.join(repoDir, "src/content"),
          "--queue-file",
          qFile,
          "--dry-run",
        ]),
      );
      if (dryRes.mode !== "reconcile-main") {
        throw new Error(`Expected reconcile-main mode, got ${dryRes.mode}`);
      }
      expect(dryRes.queueUpdated).toBe(false);
      expect(dryRes.prunedSlugs.sort()).toEqual([
        "promoted-new",
        "promoted-update",
      ]);
      expect(readImportQueue(qFile).items).toHaveLength(4);

      const res = runPromoteCli(
        parsePromoteCli([
          "--reconcile-main",
          "main",
          "--repo-dir",
          repoDir,
          "--content-dir",
          path.join(repoDir, "src/content"),
          "--queue-file",
          qFile,
        ]),
      );
      if (res.mode !== "reconcile-main") {
        throw new Error(`Expected reconcile-main mode, got ${res.mode}`);
      }
      expect(res.queueUpdated).toBe(true);
      expect(res.prunedSlugs.sort()).toEqual([
        "promoted-new",
        "promoted-update",
      ]);
      expect(res.remainingCount).toBe(2);
      expect(
        readImportQueue(qFile)
          .items.map((i) => i.slug)
          .sort(),
      ).toEqual(["still-pending", "updated-live"]);

      expect(() =>
        runPromoteCli(
          parsePromoteCli([
            "--reconcile-main",
            "refs/heads/does-not-exist",
            "--repo-dir",
            repoDir,
            "--content-dir",
            path.join(repoDir, "src/content"),
            "--queue-file",
            qFile,
          ]),
        ),
      ).toThrow(/Invalid git ref/);
    } finally {
      fs.rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it("infers nested sphere talent/feat types canonically and batches UTF-8 git blob reads", () => {
    expect(
      inferQueuePathMeta(
        "sites/spheres/src/content/ultimate-spheres-of-power/power/spheres/alteration/talents/agile-form.md",
      ),
    ).toEqual({
      system: "power",
      type: "talent",
      id: "agile-form",
    });
    expect(
      inferQueuePathMeta(
        "src/content/ultimate-spheres-of-power/power/spheres/dark/feats/shadow-veil.md",
      ),
    ).toEqual({
      system: "power",
      type: "feat",
      id: "shadow-veil",
    });
    expect(
      inferQueuePathMeta(
        "sites/spheres/src/content/ultimate-spheres-of-power/power/spheres/warp/warp.md",
      ),
    ).toEqual({
      system: "power",
      type: "sphere",
      id: "warp",
    });

    const repoDir = setupTempGitRepo("spheres-iq-batch-");
    try {
      const aPath = "sites/spheres/src/content/book/power/articles/alpha.md";
      const bPath = "sites/spheres/src/content/book/power/articles/beta.md";
      const missingPath =
        "sites/spheres/src/content/book/power/articles/missing.md";
      fs.mkdirSync(path.dirname(path.join(repoDir, aPath)), {
        recursive: true,
      });
      fs.writeFileSync(path.join(repoDir, aPath), "Alpha — em dash & café.\n");
      fs.writeFileSync(path.join(repoDir, bPath), "Beta “smart quotes”.\n");
      git(repoDir, ["add", "."]);
      git(repoDir, ["commit", "-m", "utf8 blobs"]);

      const batch = gitReadFilesBatch(repoDir, "HEAD", [
        aPath,
        missingPath,
        bPath,
        aPath,
      ]);
      expect(batch.get(aPath)).toBe("Alpha — em dash & café.\n");
      expect(batch.get(bPath)).toBe("Beta “smart quotes”.\n");
      expect(batch.get(missingPath)).toBeNull();
    } finally {
      fs.rmSync(repoDir, { recursive: true, force: true });
    }
  });
});
