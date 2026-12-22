import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  classifyIncomingDocs,
  indexExistingContent,
  renderQuarantineReport,
} from "../../scripts/converter/core/coverageDiff.mjs";
import {
  findBodyArtifacts,
  runConversionPipeline,
} from "../../scripts/converter/core/pipeline.mjs";
import {
  hashRawContent,
  listSnapshots,
  readManifest,
  readSnapshot,
  resolveArchiveDir,
  slugifySourceTitle,
  updateManifest,
  writeSnapshot,
} from "../../scripts/converter/fetch/archiveStore.mjs";
import {
  assertAllowlistedUrl,
  discoverD20pfsrdLinks,
  fetchD20pfsrdPages,
} from "../../scripts/converter/fetch/d20pfsrd.mjs";
import {
  fetchCategoryMembers,
  fetchMediaWikiPages,
} from "../../scripts/converter/fetch/mediawiki.mjs";
import { normalizeD20pfsrdSnapshot } from "../../scripts/converter/sources/d20pfsrd.mjs";
import { normalizeMediaWikiSnapshot } from "../../scripts/converter/sources/mediawiki.mjs";
import {
  extractMarkdownSections,
  findSourceArtifacts,
  normalizeSourceMarkdown,
  SOURCE_ARTIFACT_RULES,
} from "../../scripts/converter/sources/normalizedDoc.mjs";
import {
  analyzeTokenDiff,
  tokenizeRules,
} from "../../scripts/lib/entry-validation-diff.mjs";
import { parsePullArgs, runPullCli } from "../../scripts/pull-source.mjs";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function htmlResponse(
  body: string,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", ...headers },
  });
}

const AKASHIC_VEIL_WIKITEXT = `__TOC__
'''Source:''' Akashic Mysteries

== Veil of Shadows ==
The '''Veil of Shadows''' allows a veilweaver to shape ''tenebrous energy'' around their shoulders. See [[Akashic Mysteries|the core rulebook]] or [[Essence]] for details.

* '''Descriptors:''' Darkness, Shadow
* '''Slot:''' Shoulders
** Secondary effect applies in dim light.
# Spend 1 point of essence to gain +2 stealth.
# Spend 2 points of essence to gain concealment for 1 round.

{| class="wikitable"
|+ Essence Investment
! scope="col" | Essence !! scope="col" | Stealth Bonus !! scope="col" | Effect
|-
| 0 || +0 || Darkvision 30 feet
|-
| 1 || +2 || Blur in dim light
|-
| 2 || +4 || Concealment for 1 round
|}

=== Chakra Bind (Shoulders) ===
When bound to the Shoulders chakra, you cannot be detected by blindsense while inside dim light or darkness. This bonus does not stack with other circumstance bonuses.

[[Category:Veils]]
[[Category:Akashic Mysteries]]
`;

const AKASHIC_PLAIN_RULES_PROSE = `
Source: Akashic Mysteries
Veil of Shadows
The Veil of Shadows allows a veilweaver to shape tenebrous energy around their shoulders. See the core rulebook or Essence for details.
Descriptors: Darkness, Shadow
Slot: Shoulders
Secondary effect applies in dim light.
Spend 1 point of essence to gain +2 stealth.
Spend 2 points of essence to gain concealment for 1 round.
Essence Investment
Essence Stealth Bonus Effect
0 +0 Darkvision 30 feet
1 +2 Blur in dim light
2 +4 Concealment for 1 round
Chakra Bind (Shoulders)
When bound to the Shoulders chakra, you cannot be detected by blindsense while inside dim light or darkness. This bonus does not stack with other circumstance bonuses.
`;

const D20PFSRD_SAMPLE_HTML = `<!doctype html>
<html>
<head>
  <title>Daevic - d20pfsrd</title>
  <script>window.adSlot = "banner";</script>
  <style>.sidebar { color: red; }</style>
</head>
<body>
  <header class="site-header"><nav><a href="/">Home</a></nav></header>
  <aside class="sidebar"><div class="widget">Sponsored Links</div></aside>
  <main>
    <article>
      <div class="breadcrumbs"><a href="/alternative-rule-systems/">Alt Rules</a></div>
      <div class="article-content">
        <h1>Daevic</h1>
        <p>The <strong>daevic</strong> draws power from <em>passions</em> and binds veils into the body without using traditional spell slots.</p>
        <div class="sharedaddy">Share this page on Twitter</div>
        <h2>Class Features</h2>
        <ul>
          <li><strong>Veilweaving:</strong> A daevic shapes veils drawn from the daevic veil list.</li>
          <li><strong>Essence Pool:</strong> At 1st level, a daevic gains 1 point of essence.</li>
        </ul>
        <table>
          <thead>
            <tr><th>Level</th><th>BAB</th><th>Veils Shaped</th></tr>
          </thead>
          <tbody>
            <tr><td>1st</td><td>+1</td><td>2</td></tr>
            <tr><td>2nd</td><td>+2</td><td>3</td></tr>
          </tbody>
        </table>
        <p>See <a href="/alternative-rule-systems/akashic-mysteries/veilweaving/">veilweaving rules</a> for complete shaping rules.</p>
      </div>
    </article>
  </main>
  <footer class="site-footer">
    <div class="section15">
      <h3>Section 15: Copyright Notice</h3>
      <p>Akashic Mysteries. © 2015, Dreamscarred Press; Authors: Michael Sayre.</p>
    </div>
  </footer>
</body>
</html>`;

const D20PFSRD_EXPECTED_PROSE = `
Daevic
The daevic draws power from passions and binds veils into the body without using traditional spell slots.
Class Features
Veilweaving: A daevic shapes veils drawn from the daevic veil list.
Essence Pool: At 1st level, a daevic gains 1 point of essence.
Level BAB Veils Shaped
1st +1 2
2nd +2 3
See veilweaving rules for complete shaping rules.
`;

describe("archiveStore", () => {
  it("resolves archive directory precedence cleanly", () => {
    const repoRoot = "/tmp/example/spheres-wiki";
    expect(resolveArchiveDir({ env: {}, repoRoot })).toBe(
      path.resolve(repoRoot, "../pf1e-source-archive"),
    );
    expect(
      resolveArchiveDir({
        env: { SOURCE_ARCHIVE_DIR: "/tmp/env-archive" },
        repoRoot,
      }),
    ).toBe(path.resolve("/tmp/env-archive"));
    expect(
      resolveArchiveDir({
        archiveDir: "/tmp/flag-archive",
        env: { SOURCE_ARCHIVE_DIR: "/tmp/env-archive" },
        repoRoot,
      }),
    ).toBe(path.resolve("/tmp/flag-archive"));
  });

  it("writes, reads, lists, and updates manifests deterministically", () => {
    const archiveDir = makeTempDir("archive-store-");
    expect(slugifySourceTitle("Akasha: Veil of Shadows!")).toBe(
      "akasha-veil-of-shadows",
    );

    const raw = "== Test ==\nHello Akasha.";
    const written = writeSnapshot(archiveDir, {
      source: "lom",
      namespace: "veils",
      slug: "veil-of-shadows",
      title: "Veil of Shadows",
      url: "https://metzo.miraheze.org/wiki/Veil_of_Shadows",
      fetchedAt: "2026-12-20T12:00:00.000Z",
      revid: 42,
      categories: ["Veils"],
      rawFormat: "wikitext",
      rawContent: raw,
    });

    expect(written.sha256).toBe(hashRawContent(raw));
    const readBack = readSnapshot({
      archiveDir,
      source: "lom",
      namespace: "veils",
      slug: "veil-of-shadows",
    });
    expect(readBack).toEqual(written);

    const manifest = updateManifest(
      archiveDir,
      "lom",
      written,
      "2026-12-20T12:05:00.000Z",
    );
    expect(manifest.entries["veils/veil-of-shadows"]?.revid).toBe(42);
    expect(readManifest(archiveDir, "lom")).toEqual(manifest);
    expect(listSnapshots({ archiveDir, source: "lom" })).toHaveLength(1);
    expect(
      readSnapshot({
        archiveDir,
        source: "lom",
        namespace: "veils",
        slug: "missing",
      }),
    ).toBeNull();
  });
});

describe("mediawiki fetcher", () => {
  it("paginates category members via cmcontinue and respects limit", async () => {
    const calls: string[] = [];
    const fetchImpl = async (url: string, init?: RequestInit) => {
      calls.push(url);
      expect(
        ((init?.headers ?? {}) as Record<string, string>)["User-Agent"],
      ).toContain("spheres-wiki-source-pull");
      const parsed = new URL(url);
      const token = parsed.searchParams.get("cmcontinue");
      if (!token) {
        return jsonResponse({
          continue: { cmcontinue: "page|2" },
          query: {
            categorymembers: [
              { pageid: 1, ns: 0, title: "Veil One" },
              { pageid: 2, ns: 0, title: "Veil Two" },
            ],
          },
        });
      }
      return jsonResponse({
        query: {
          categorymembers: [
            { pageid: 3, ns: 0, title: "Veil Three" },
            { pageid: 4, ns: 0, title: "Veil Four" },
          ],
        },
      });
    };

    const members = await fetchCategoryMembers({
      category: "Veils",
      limit: 3,
      delayMs: 0,
      fetchImpl,
    });
    expect(calls).toHaveLength(2);
    expect(members.map((m) => m.title)).toEqual([
      "Veil One",
      "Veil Two",
      "Veil Three",
    ]);
  });

  it("batches requests at 50 titles and skips unchanged revids", async () => {
    const archiveDir = makeTempDir("mw-fetch-");
    const titles = Array.from({ length: 52 }, (_, i) => `Page ${i + 1}`);
    const seenBatchSizes: number[] = [];

    const fetchImpl = async (url: string) => {
      const parsed = new URL(url);
      expect(parsed.searchParams.get("formatversion")).toBe("2");
      expect(parsed.searchParams.get("rvslots")).toBe("main");
      const batchTitles = (parsed.searchParams.get("titles") ?? "").split("|");
      seenBatchSizes.push(batchTitles.length);
      return jsonResponse({
        query: {
          pages: batchTitles.map((title, idx) => ({
            title,
            revisions: [
              {
                revid: 100 + idx,
                slots: { main: { content: `== ${title} ==\nBody.` } },
              },
            ],
            categories: [{ title: "Category:Veils" }],
          })),
        },
      });
    };

    const first = await fetchMediaWikiPages({
      titles,
      archiveDir,
      delayMs: 0,
      fetchImpl,
      now: () => "2026-12-20T12:00:00.000Z",
    });
    expect(seenBatchSizes).toEqual([50, 2]);
    expect(first.fetched).toHaveLength(52);
    expect(first.skipped).toHaveLength(0);

    const second = await fetchMediaWikiPages({
      titles: ["Page 1", "Page 2"],
      archiveDir,
      delayMs: 0,
      fetchImpl,
      now: () => "2026-12-20T13:00:00.000Z",
    });
    expect(second.fetched).toHaveLength(0);
    expect(second.skipped).toHaveLength(2);
    expect(
      readSnapshot({
        archiveDir,
        source: "lom",
        namespace: "pages",
        slug: "page-1",
      })?.fetchedAt,
    ).toBe("2026-12-20T12:00:00.000Z");

    const forced = await fetchMediaWikiPages({
      titles: ["Page 1"],
      archiveDir,
      delayMs: 0,
      force: true,
      fetchImpl,
      now: () => "2026-12-20T14:00:00.000Z",
    });
    expect(forced.fetched).toHaveLength(1);
    expect(
      readSnapshot({
        archiveDir,
        source: "lom",
        namespace: "pages",
        slug: "page-1",
      })?.fetchedAt,
    ).toBe("2026-12-20T14:00:00.000Z");
  });
});

describe("d20pfsrd fetcher", () => {
  it("enforces host/prefix allowlist and discovers in-scope child links", () => {
    expect(() => assertAllowlistedUrl("https://evil.example.com/page")).toThrow(
      /outside allowlisted origin/,
    );
    expect(() =>
      assertAllowlistedUrl(
        "https://www.d20pfsrd.com/feats/",
        "https://www.d20pfsrd.com/alternative-rule-systems/akashic-mysteries/",
      ),
    ).toThrow(/outside allowlisted prefix/);

    const base =
      "https://www.d20pfsrd.com/alternative-rule-systems/akashic-mysteries/";
    const html = `
      <a href="${base}">Self</a>
      <a href="./daevic/">Daevic</a>
      <a href="/alternative-rule-systems/akashic-mysteries/vizier/#top">Vizier</a>
      <a href="/alternative-rule-systems/akashic-mysteries/icon.png">Icon</a>
      <a href="/feats/combat-feats/">Out of prefix</a>
      <a href="https://example.com/offsite">Offsite</a>
      <a href="javascript:void(0)">JS</a>
    `;
    expect(discoverD20pfsrdLinks(html, base, base)).toEqual([
      `${base}daevic/`,
      `${base}vizier/`,
    ]);
  });

  it("uses conditional ETag/Last-Modified headers and preserves snapshot on 304", async () => {
    const archiveDir = makeTempDir("d20-fetch-");
    const targetUrl =
      "https://www.d20pfsrd.com/alternative-rule-systems/akashic-mysteries/daevic/";
    const sentHeaders: Record<string, string>[] = [];
    let callCount = 0;

    const fetchImpl = async (_url: string, init?: RequestInit) => {
      callCount++;
      sentHeaders.push((init?.headers as Record<string, string>) ?? {});
      if (callCount === 1) {
        return htmlResponse(D20PFSRD_SAMPLE_HTML, 200, {
          etag: '"abc-123"',
          "last-modified": "Sun, 20 Dec 2026 10:00:00 GMT",
        });
      }
      return new Response(null, { status: 304 });
    };

    const first = await fetchD20pfsrdPages({
      urls: [targetUrl],
      archiveDir,
      delayMs: 0,
      fetchImpl,
      now: () => "2026-12-20T12:00:00.000Z",
    });
    expect(first.fetched).toHaveLength(1);
    expect(first.snapshots[0]?.etag).toBe('"abc-123"');

    const second = await fetchD20pfsrdPages({
      urls: [targetUrl],
      archiveDir,
      delayMs: 0,
      fetchImpl,
      now: () => "2026-12-20T13:00:00.000Z",
    });
    expect(sentHeaders[1]["If-None-Match"]).toBe('"abc-123"');
    expect(sentHeaders[1]["If-Modified-Since"]).toBe(
      "Sun, 20 Dec 2026 10:00:00 GMT",
    );
    expect(second.skipped).toHaveLength(1);
    expect(second.fetched).toHaveLength(0);
    expect(second.snapshots[0]?.fetchedAt).toBe("2026-12-20T12:00:00.000Z");
  });
});

describe("source adapters and token conservation", () => {
  it("normalizes MediaWiki Akashic wikitext cleanly with >= 95% token conservation", () => {
    const doc = normalizeMediaWikiSnapshot({
      source: "lom",
      slug: "veil-of-shadows",
      title: "Veil of Shadows",
      url: "https://metzo.miraheze.org/wiki/Veil_of_Shadows",
      fetchedAt: "2026-12-20T12:00:00.000Z",
      revid: 9,
      rawFormat: "wikitext",
      rawContent: AKASHIC_VEIL_WIKITEXT,
    });

    expect(doc.categories).toEqual(["Veils", "Akashic Mysteries"]);
    expect(doc.detectedSourceBooks).toEqual(["Akashic Mysteries"]);
    expect(doc.tables).toHaveLength(1);
    expect(doc.tables[0].headers).toEqual([
      "Essence",
      "Stealth Bonus",
      "Effect",
    ]);
    expect(doc.tables[0].rows).toHaveLength(3);
    expect(doc.sections.map((s) => s.heading)).toContain("Veil of Shadows");
    expect(doc.sections.map((s) => s.heading)).toContain(
      "Chakra Bind (Shoulders)",
    );
    expect(doc.rawLinks.length).toBeGreaterThanOrEqual(2);
    expect(findSourceArtifacts(doc.markdown)).toEqual([]);
    expect(
      findBodyArtifacts(doc.markdown, { includeSourceArtifacts: true }),
    ).toEqual([]);

    const diff = analyzeTokenDiff(
      tokenizeRules(AKASHIC_PLAIN_RULES_PROSE),
      tokenizeRules(doc.markdown),
    );
    expect(diff.recall).toBeGreaterThanOrEqual(0.95);
    expect(diff.changedNumbers).toEqual([]);
    expect(diff.changedNegations).toEqual([]);
  });

  it("parses MediaWiki infoboxes and standard LoM templates while warning on unknown templates", () => {
    const doc = normalizeMediaWikiSnapshot({
      source: "lom",
      slug: "abductors-shadow",
      title: "Abductor's Shadow",
      url: "https://metzo.miraheze.org/wiki/Abductor's_Shadow",
      fetchedAt: "2026-12-20T12:00:00.000Z",
      rawFormat: "wikitext",
      rawContent: `{{Header Retold}}
{{Infobox veil
|descriptor1 = Teleportation
|class1 = [[Daevic|Daevic (Core)]]
|slot1 = Wrists
|effect = {{Wiki Desc|Step through shadows.}}
|store = {{DTRPG|12345|DriveThruRPG}}
|sourcebook = Akasha Retold — Veils of History
|sourcepage = 58
|sourcepub = Studio M—
}}
{{Flavor|A hissing mass of shadows pools around your arms.<br />It moves when you move.}}
{{Role|Mobile skirmisher.}}
{{Parent Class|Shadowdancer}}
{{Prerequisite|[[Promethean]] 1, {{lcl|Bladebound Obsession|Obsession}}}}
{{Prerequisites|Essence pool 1}}

Use {{AON|Feat|Arcane Strike}} or {{AON|Rules|186|aid another}} with {{lcl|Doom Mark}} and {{pl|Familiar|veil}} or {{hl|Enhanced veil|Enhanced (weapon)}}.<ref group="Bind Level">Wrists 6</ref>

{{Chakra Bind|Wrists}} Abduct a target within reach.
{{Chakra Bind|Shoulders|Special}} Glide through dim light.

{{hlList|x=Weapon|Flaming|Frost|or=Shock}}
{{Pub Content|Studio M—}}
<references group="Bind Level"/>
{{Related}}`,
    });

    expect(doc.infobox).toEqual({
      kind: "veil",
      fields: {
        descriptor1: "Teleportation",
        class1: "Daevic (Core)",
        slot1: "Wrists",
        effect: "Step through shadows.",
        store: "DriveThruRPG",
        sourcebook: "Akasha Retold — Veils of History",
        sourcepage: "58",
        sourcepub: "Studio M—",
      },
    });
    expect(doc.detectedSourceBooks).toEqual([
      "Akasha Retold — Veils of History",
      "Studio M—",
    ]);
    expect(doc.warnings).toEqual([]);
    expect(doc.markdown).toContain(
      "*A hissing mass of shadows pools around your arms.*",
    );
    expect(doc.markdown).toContain("*It moves when you move.*");
    expect(doc.markdown).toContain("**Role:** Mobile skirmisher.");
    expect(doc.markdown).toContain("**Parent Class:** Shadowdancer");
    expect(doc.markdown).toContain("**Prerequisites:**");
    expect(doc.markdown).toContain("Obsession");
    expect(doc.markdown).toContain("**Prerequisites:** Essence pool 1");
    expect(doc.markdown).toContain("Arcane Strike");
    expect(doc.markdown).toContain("aid another");
    expect(doc.markdown).toContain("Doom Mark");
    expect(doc.markdown).toContain("Familiar");
    expect(doc.markdown).toContain("Enhanced (weapon)");
    expect(doc.markdown).toContain(
      "**Chakra Bind (Wrists):** Abduct a target within reach.",
    );
    expect(doc.markdown).toContain(
      "**Chakra Bind (Shoulders):** Special Glide through dim light.",
    );
    expect(doc.markdown).toContain("Flaming, Frost, or Shock");
    expect(doc.markdown).toContain("(Wrists 6)");
    expect(doc.markdown).not.toContain("<ref");
    expect(doc.markdown).not.toContain("{{");
    expect(findSourceArtifacts(doc.markdown)).toEqual([]);
  });

  it("parses class, constellation, archetype, and feat infoboxes cleanly", () => {
    const cases = [
      {
        kind: "class",
        raw: "{{Infobox class\n|hitdie = d6\n|bab = 1/2\n|sourcebook = Mysterious Classes: Aghori\n|sourcepub = Azoth Games\n}}\n{{Flavor|Walk between worlds.}}",
        book: "Mysterious Classes: Aghori",
        pub: "Azoth Games",
      },
      {
        kind: "constellation",
        raw: "{{Infobox constellation\n|cosmology = Concordia\n|element = Air\n|sourcebook = Akashic Realms\n|sourcepub = Lost Spheres Publishing\n}}\nBody.",
        book: "Akashic Realms",
        pub: "Lost Spheres Publishing",
      },
      {
        kind: "archetype",
        raw: "{{Infobox archetype\n|class1 = Antipaladin\n|system1 = Akashic\n|sourcebook = Compilation\n|sourcepub = Studio M—\n}}\nBody.",
        book: "Compilation",
        pub: "Studio M—",
      },
      {
        kind: "feat",
        raw: "{{Infobox feat\n|subcategory1 = Akashic\n|sourcebook = Expanded Akasha\n|sourcepub = Studio M—\n}}\n{{Prerequisite|Essence 1}}\nBody.",
        book: "Expanded Akasha",
        pub: "Studio M—",
      },
    ];

    for (const item of cases) {
      const doc = normalizeMediaWikiSnapshot({
        source: "lom",
        slug: `sample-${item.kind}`,
        title: `Sample ${item.kind}`,
        url: `https://metzo.miraheze.org/wiki/Sample_${item.kind}`,
        fetchedAt: "2026-12-20T12:00:00.000Z",
        rawFormat: "wikitext",
        rawContent: item.raw,
      });
      expect(doc.infobox?.kind).toBe(item.kind);
      expect(doc.detectedSourceBooks).toEqual([item.book, item.pub]);
      expect(doc.warnings).toEqual([]);
      expect(findSourceArtifacts(doc.markdown)).toEqual([]);
    }
  });

  it("records warnings for unknown MediaWiki templates and flags raw source artifacts", () => {
    const plainDoc = normalizeMediaWikiSnapshot({
      source: "lom",
      slug: "no-infobox",
      title: "No Infobox",
      url: "https://metzo.miraheze.org/wiki/No_Infobox",
      fetchedAt: "2026-12-20T12:00:00.000Z",
      rawFormat: "wikitext",
      rawContent: "== Body ==\nText here.",
    });
    expect(plainDoc.infobox).toBeNull();

    const doc = normalizeMediaWikiSnapshot({
      source: "lom",
      slug: "mystery-veil",
      title: "Mystery Veil",
      url: "https://metzo.miraheze.org/wiki/Mystery_Veil",
      fetchedAt: "2026-12-20T12:00:00.000Z",
      rawFormat: "wikitext",
      rawContent:
        "{{Infobox Veil|slot=Head}}\n{{UnknownCustomTemplate|foo=bar}}\n== Body ==\nText here.",
    });
    expect(doc.infobox).toEqual({ kind: "veil", fields: { slot: "Head" } });
    expect(doc.warnings.some((w) => w.includes("UnknownCustomTemplate"))).toBe(
      true,
    );
    expect(SOURCE_ARTIFACT_RULES.length).toBeGreaterThanOrEqual(6);
    expect(
      findBodyArtifacts("{{Unparsed}} [[Category:X]]", {
        includeSourceArtifacts: true,
      }),
    ).toEqual(["MediaWiki template call", "MediaWiki category link"]);
    const pipeResult = runConversionPipeline(
      [
        {
          relPath: "book/system/entries/test.md",
          frontmatter: { id: "test", name: "Test" },
          body: "Normal text with {{LeftoverTemplate}}.",
        },
      ],
      { includeSourceArtifacts: true },
    );
    expect(pipeResult.ok).toBe(false);
    expect(pipeResult.errors[0]).toContain("MediaWiki template call");
  });

  it("extracts nested and sibling d20pfsrd Section 15 copyright blocks", () => {
    const nestedHtml = `<html><body><main><article>
      <div class="article-content">
        <h1>Akashic Magic</h1>
        <p>Veilweaving draws power from akasha.</p>
        <div class="section15">
          <div>Section 15: Copyright Notice</div>
          <div>
            <p><a href="http://www.opengamingstore.com/products/akashic-mysteries-subscription">Akashic Mysteries</a>, © 2014 Dreamscarred Press; Author: Michael Sayre</p>
            <p>Pathfinder Roleplaying Game Core Rulebook. © 2009, Paizo Publishing, LLC; Author: Jason Bulmahn.</p>
          </div>
        </div>
      </div>
    </article></main></body></html>`;

    const nestedDoc = normalizeD20pfsrdSnapshot({
      source: "d20pfsrd",
      slug: "akashic-magic",
      title: "Akashic Magic",
      url: "https://www.d20pfsrd.com/magic/variant-magic-rules/akashic-magic/",
      fetchedAt: "2026-12-20T12:00:00.000Z",
      rawFormat: "html",
      rawContent: nestedHtml,
    });
    expect(nestedDoc.infobox).toBeNull();
    expect(nestedDoc.rawOglText).toContain("Section 15: Copyright Notice");
    expect(nestedDoc.rawOglText).toContain(
      "Akashic Mysteries, © 2014 Dreamscarred Press; Author: Michael Sayre",
    );
    expect(nestedDoc.rawOglText).toContain(
      "Pathfinder Roleplaying Game Core Rulebook. © 2009, Paizo Publishing, LLC",
    );
    expect(nestedDoc.detectedSourceBooks).toEqual([
      "Akashic Mysteries",
      "Pathfinder Roleplaying Game Core Rulebook",
    ]);

    const siblingHtml = `<html><body><main><article>
      <div class="ogn-section15">Section 15: Copyright Notice</div>
      <p>Akashic Mysteries. © 2015, Dreamscarred Press.</p>
      <p>Unrelated footer paragraph.</p>
    </article></main></body></html>`;
    const siblingDoc = normalizeD20pfsrdSnapshot({
      source: "d20pfsrd",
      slug: "sibling-test",
      title: "Sibling Test",
      url: "https://www.d20pfsrd.com/magic/variant-magic-rules/akashic-magic/",
      fetchedAt: "2026-12-20T12:00:00.000Z",
      rawFormat: "html",
      rawContent: siblingHtml,
    });
    expect(siblingDoc.rawOglText).toContain("Akashic Mysteries");
    expect(siblingDoc.rawOglText).not.toContain("Unrelated footer");
    expect(siblingDoc.detectedSourceBooks).toEqual(["Akashic Mysteries"]);
  });

  it("normalizes d20pfsrd HTML, strips chrome, extracts Section 15 OGL, and conserves >= 95% tokens", () => {
    const doc = normalizeD20pfsrdSnapshot({
      source: "d20pfsrd",
      slug: "daevic",
      title: "Daevic",
      url: "https://www.d20pfsrd.com/alternative-rule-systems/akashic-mysteries/daevic/",
      fetchedAt: "2026-12-20T12:00:00.000Z",
      rawFormat: "html",
      rawContent: D20PFSRD_SAMPLE_HTML,
    });

    expect(doc.markdown).not.toContain("Sponsored Links");
    expect(doc.markdown).not.toContain("Share this page");
    expect(doc.markdown).not.toContain("adSlot");
    expect(doc.rawOglText).toContain("Akashic Mysteries");
    expect(doc.rawOglText).toContain("Dreamscarred Press");
    expect(doc.detectedSourceBooks).toContain("Akashic Mysteries");
    expect(doc.tables).toHaveLength(1);
    expect(doc.tables[0].headers).toEqual(["Level", "BAB", "Veils Shaped"]);
    expect(doc.tables[0].rows).toEqual([
      ["1st", "+1", "2"],
      ["2nd", "+2", "3"],
    ]);
    expect(findSourceArtifacts(doc.markdown)).toEqual([]);

    const diff = analyzeTokenDiff(
      tokenizeRules(D20PFSRD_EXPECTED_PROSE),
      tokenizeRules(doc.markdown),
    );
    expect(diff.recall).toBeGreaterThanOrEqual(0.95);
    expect(diff.changedNumbers).toEqual([]);
    expect(diff.changedNegations).toEqual([]);
  });

  it("normalizes source markdown line endings and invisible chars", () => {
    expect(normalizeSourceMarkdown("Hello\u200B\r\n\r\n\r\n\r\nWorld   ")).toBe(
      "Hello\n\nWorld",
    );
    expect(
      extractMarkdownSections("Intro\n## One\nBody\n### Two\nMore"),
    ).toEqual([
      { level: 0, heading: "", content: "Intro" },
      { level: 2, heading: "One", content: "Body" },
      { level: 3, heading: "Two", content: "More" },
    ]);
  });
});

describe("coverageDiff and quarantine report", () => {
  it("classifies new, changed, and quarantined docs accurately", () => {
    const contentDir = makeTempDir("content-index-");
    const bookDir = path.join(contentDir, "akashic-mysteries");
    const unverifiedDir = path.join(contentDir, "unverified-book");
    fs.mkdirSync(path.join(bookDir, "akashic/veils"), { recursive: true });
    fs.mkdirSync(unverifiedDir, { recursive: true });

    fs.writeFileSync(
      path.join(bookDir, "_book.yaml"),
      [
        'title: "Akashic Mysteries"',
        'publisher: "Dreamscarred Press"',
        'oglNotice: "Akashic Mysteries, © 2015, Dreamscarred Press"',
      ].join("\n"),
      "utf8",
    );
    fs.writeFileSync(
      path.join(unverifiedDir, "_book.yaml"),
      ['title: "Mystery Tome"', 'publisher: "Unknown Press"'].join("\n"),
      "utf8",
    );
    fs.writeFileSync(
      path.join(bookDir, "akashic/veils/daevic.md"),
      [
        "---",
        "id: daevic",
        "name: Daevic",
        'aliases: ["Passion Weaver"]',
        "---",
        "",
        "The daevic shapes veils drawn from passions and gains 1 point of essence at 1st level.",
      ].join("\n"),
      "utf8",
    );

    const existingIndex = indexExistingContent(contentDir);
    const docs = [
      {
        source: "lom",
        id: "veil-of-shadows",
        title: "Veil of Shadows",
        url: "https://metzo.miraheze.org/wiki/Veil_of_Shadows",
        fetchedAt: "2026-12-20T12:00:00.000Z",
        categories: ["Veils"],
        markdown: "A new shadow veil.",
        sections: [],
        tables: [],
        rawLinks: [],
        detectedSourceBooks: ["Akashic Mysteries"],
        rawOglText: "",
        warnings: [],
      },
      {
        source: "d20pfsrd",
        id: "passion-weaver",
        title: "Passion Weaver",
        url: "https://www.d20pfsrd.com/daevic/",
        fetchedAt: "2026-12-20T12:00:00.000Z",
        categories: [],
        markdown:
          "The daevic shapes veils drawn from passions and gains 2 points of essence at 1st level.",
        sections: [],
        tables: [],
        rawLinks: [],
        detectedSourceBooks: ["Akashic Mysteries"],
        rawOglText: "Akashic Mysteries © 2015 Dreamscarred Press",
        warnings: [],
      },
      {
        source: "lom",
        id: "mystery-veil",
        title: "Mystery Veil",
        url: "https://metzo.miraheze.org/wiki/Mystery_Veil",
        fetchedAt: "2026-12-20T12:00:00.000Z",
        categories: [],
        markdown: "Unverified text.",
        sections: [],
        tables: [],
        rawLinks: [],
        detectedSourceBooks: ["Mystery Tome"],
        rawOglText: "",
        warnings: ["Unparsed template: {{Infobox}}"],
      },
    ];

    const result = classifyIncomingDocs(docs, existingIndex);
    expect(result.summary).toEqual({
      total: 3,
      newCount: 1,
      changedCount: 1,
      quarantinedCount: 1,
    });
    expect(result.new[0].doc.id).toBe("veil-of-shadows");
    expect(result.changed[0].matchedBy).toBe("alias");
    expect(result.changed[0].diff.changedNumbers).toContain("1 -> 2");
    expect(result.quarantined[0].reasons.length).toBeGreaterThanOrEqual(2);

    const report = renderQuarantineReport(result);
    expect(report).toContain("# Source Import Coverage & Quarantine Report");
    expect(report).toContain("mystery-veil");
    expect(report).toContain("veil-of-shadows");
    expect(report).toContain("passion-weaver");
  });
});

describe("pull-source CLI", () => {
  it("parses flags, supports --help and --dry-run, and rejects invalid args", async () => {
    const parsed = parsePullArgs([
      "--source",
      "lom",
      "--category",
      "Veils",
      "--page",
      "Daevic",
      "--limit",
      "5",
      "--delay-ms",
      "0",
      "--dry-run",
      "--force",
    ]);
    expect(parsed.source).toBe("lom");
    expect(parsed.categories).toEqual(["Veils"]);
    expect(parsed.pages).toEqual(["Daevic"]);
    expect(parsed.limit).toBe(5);
    expect(parsed.delayMs).toBe(0);
    expect(parsed.dryRun).toBe(true);
    expect(parsed.force).toBe(true);

    const logs: string[] = [];
    const errors: string[] = [];
    expect(
      await runPullCli(["--help"], {
        log: (m: string) => logs.push(m),
        errorLog: (m: string) => errors.push(m),
      }),
    ).toBe(0);
    expect(logs.join("\n")).toContain("Usage:");

    const tempArchive = makeTempDir("cli-dry-");
    logs.length = 0;
    expect(
      await runPullCli(
        [
          "--source",
          "lom",
          "--page",
          "Daevic",
          "--archive-dir",
          tempArchive,
          "--dry-run",
        ],
        {
          log: (m: string) => logs.push(m),
          errorLog: (m: string) => errors.push(m),
        },
      ),
    ).toBe(0);
    expect(logs.join("\n")).toContain("Dry run (lom)");
    expect(logs.join("\n")).toContain("Summary: fetched=0 skipped=0 failed=0");

    expect(
      await runPullCli(["--source", "invalid"], {
        log: () => {},
        errorLog: (m: string) => errors.push(m),
      }),
    ).toBe(1);
  });
});
