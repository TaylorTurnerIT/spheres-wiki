import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSpheresRouteCheckConfig } from "../../scripts/lib/spheres-verify-routes.mjs";
import {
  buildEquivalenceCommand,
  runCommand,
  selectDistCommands,
  splitCommandArgs,
} from "../../scripts/spheres-verify.mjs";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeFile(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("scripts/spheres-verify helpers", () => {
  it("deduplicates distCommands already verified in-process", () => {
    const config = {
      distCommands: [
        "bun scripts/check-compiled-themes.mjs",
        "bun scripts/check-content-routes.mjs",
        "bun scripts/check-links.mjs",
        "bun scripts/check-toc.mjs",
        "bun scripts/check-performance.mjs",
      ],
    };

    expect(selectDistCommands(config, new Set(["themeConfig", "toc"]))).toEqual(
      [
        "bun scripts/check-content-routes.mjs",
        "bun scripts/check-links.mjs",
        "bun scripts/check-performance.mjs",
      ],
    );
    expect(selectDistCommands(config, new Set())).toEqual(config.distCommands);
  });

  it("builds equivalence argv safely without shell interpolation", () => {
    const trickyBaseline = 'dist/base"; touch /tmp/pwned #';
    const trickyCandidate = "dist/cand $(whoami)";
    expect(buildEquivalenceCommand(trickyBaseline, trickyCandidate)).toEqual([
      "node",
      [
        "scripts/verify-css-equivalence.mjs",
        "--baseline",
        trickyBaseline,
        "--candidate",
        trickyCandidate,
      ],
    ]);

    const spy = vi.fn(() => ({ status: 0 }));
    runCommand(
      "node",
      ["scripts/verify-css-equivalence.mjs", "--baseline", trickyBaseline],
      "/tmp",
      spy,
    );
    expect(spy).toHaveBeenCalledWith(
      "node",
      ["scripts/verify-css-equivalence.mjs", "--baseline", trickyBaseline],
      expect.objectContaining({ cwd: "/tmp", shell: false }),
    );
  });

  it("splits command strings cleanly and rejects unquoted shell operators", () => {
    expect(splitCommandArgs('bun run "check:static"')).toEqual([
      "bun",
      ["run", "check:static"],
    ]);
    expect(splitCommandArgs(["node", "script.mjs", "a b"])).toEqual([
      "node",
      ["script.mjs", "a b"],
    ]);
    expect(() => splitCommandArgs("echo ok; rm -rf /")).toThrow(
      /Unsupported shell operator/,
    );
    expect(() => splitCommandArgs("echo 'unterminated")).toThrow(
      /Unterminated quote/,
    );
  });
});

describe("scripts/lib/spheres-verify-routes canonical plugin delegation", () => {
  it("resolves canonical plugin URLs without hand-duplicated route templates", () => {
    const contentDir = makeTempDir("verify-routes-");
    writeFile(
      path.join(contentDir, "test-book/_book.yaml"),
      'title: Test Book\npublisher: DDS\npublishedDate: "2026-01-01"\n',
    );
    writeFile(
      path.join(contentDir, "test-book/power/spheres/warp/warp.md"),
      "---\nid: warp\nname: Warp\nicon: warp\n---\n",
    );
    writeFile(
      path.join(contentDir, "test-book/power/spheres/warp/talents/blink.md"),
      "---\nid: blink\nname: Blink\ntier: basic\n---\n",
    );
    writeFile(
      path.join(contentDir, "test-book/power/feats/general/extra-talent.md"),
      "---\nid: extra-talent\nname: Extra Talent\ntags: [general]\n---\n",
    );
    writeFile(
      path.join(contentDir, "test-book/power/magic-items/charm/lucky.md"),
      "---\nid: lucky\nname: Lucky\n---\n",
    );
    writeFile(
      path.join(contentDir, "test-book/power/articles/casting-traditions.md"),
      "---\nid: casting-traditions\nname: Casting Traditions\n---\n",
    );
    writeFile(
      path.join(
        contentDir,
        "test-book/power/casting-traditions/drawbacks/general/verbal.md",
      ),
      "---\nid: verbal\nname: Verbal\n---\n",
    );
    writeFile(
      path.join(
        contentDir,
        "test-book/power/casting-traditions/boons/easy-focus.md",
      ),
      "---\nid: easy-focus\nname: Easy Focus\n---\n",
    );
    writeFile(
      path.join(
        contentDir,
        "test-book/power/casting-traditions/traditions/standard/hedge.md",
      ),
      "---\nid: hedge\nname: Hedge\n---\n",
    );
    writeFile(
      path.join(contentDir, "test-book/power/classes/thaumaturge.md"),
      "---\nid: thaumaturge\nname: Thaumaturge\n---\n",
    );
    writeFile(
      path.join(
        contentDir,
        "test-book/power/class-features/thaumaturge/forbidden-lore.md",
      ),
      "---\nid: forbidden-lore\nname: Forbidden Lore\nlevel: 1\n---\n",
    );
    writeFile(
      path.join(
        contentDir,
        "test-book/power/class-traits/thaumaturge/lingering.md",
      ),
      "---\nid: lingering\nname: Lingering\nfeatureId: forbidden-lore\n---\n",
    );
    writeFile(
      path.join(
        contentDir,
        "test-book/power/classes/thaumaturge/archetypes/scholar/scholar.md",
      ),
      "---\nid: scholar\nname: Scholar\n---\n",
    );
    writeFile(
      path.join(
        contentDir,
        "test-book/power/archetype-features/scholar/study.md",
      ),
      "---\nid: study\nname: Study\nlevel: 1\n---\n",
    );
    writeFile(
      path.join(
        contentDir,
        "test-book/power/archetype-features/thaumaturge-alternate-class-features/swap.md",
      ),
      "---\nid: swap\nname: Swap\nlevel: 1\nisAlternateClassFeature: true\n---\n",
    );
    writeFile(
      path.join(contentDir, "test-book/pf1e/classes/fighter.md"),
      "---\nid: fighter\nname: Fighter\n---\n",
    );
    writeFile(
      path.join(contentDir, "test-book/mythic/articles/staged-rule.md"),
      "---\nid: staged-rule\nname: Staged Rule\n---\n",
    );
    writeFile(
      path.join(contentDir, "test-book/tags/general.md"),
      "---\nid: general\nlabel: General\npriority: 10\ndescription: General\nfeatCategory: true\n---\n",
    );

    const routeConfig = createSpheresRouteCheckConfig();
    const resolved = routeConfig.resolveEntriesForRouteCheck(contentDir);
    const byTypeAndId = new Map(
      resolved.entries.map((entry) => [`${entry.type}:${entry.id}`, entry]),
    );

    expect(routeConfig.routeFor(byTypeAndId.get("sphere:warp"), resolved)).toBe(
      "/power/warp/",
    );
    expect(
      routeConfig.routeFor(byTypeAndId.get("talent:blink"), resolved),
    ).toBe("/power/warp/blink/");
    expect(
      routeConfig.routeFor(byTypeAndId.get("feat:extra-talent"), resolved),
    ).toBe("/power/feats/general/extra-talent/");
    expect(
      routeConfig.routeFor(byTypeAndId.get("magic-item:lucky"), resolved),
    ).toBe("/power/magic-items/charm/lucky/");
    expect(
      routeConfig.routeFor(
        byTypeAndId.get("article:casting-traditions"),
        resolved,
      ),
    ).toBe("/power/casting-traditions/");
    expect(
      routeConfig.routeFor(byTypeAndId.get("drawback:verbal"), resolved),
    ).toBe("/power/casting-traditions/drawbacks/verbal/");
    expect(
      routeConfig.routeFor(byTypeAndId.get("boon:easy-focus"), resolved),
    ).toBe("/power/casting-traditions/boons/easy-focus/");
    expect(
      routeConfig.routeFor(byTypeAndId.get("tradition:hedge"), resolved),
    ).toBe("/power/casting-traditions/traditions/hedge/");
    expect(
      routeConfig.routeFor(byTypeAndId.get("class:thaumaturge"), resolved),
    ).toBe("/power/classes/thaumaturge/");
    expect(
      routeConfig.routeFor(
        byTypeAndId.get("class-feature:forbidden-lore"),
        resolved,
      ),
    ).toBe("/power/classes/thaumaturge/features/forbidden-lore/");
    expect(
      routeConfig.routeFor(byTypeAndId.get("class-trait:lingering"), resolved),
    ).toBe("/power/classes/thaumaturge/traits/lingering/");
    expect(
      routeConfig.routeFor(byTypeAndId.get("archetype:scholar"), resolved),
    ).toBe("/power/classes/thaumaturge/scholar/");
    expect(
      routeConfig.routeFor(
        byTypeAndId.get("archetype-feature:study"),
        resolved,
      ),
    ).toBe("/power/classes/thaumaturge/scholar/study/");
    expect(
      routeConfig.routeFor(byTypeAndId.get("archetype-feature:swap"), resolved),
    ).toBe("/power/classes/thaumaturge/alternate-class-features/swap/");
    expect(routeConfig.isHiddenEntry(byTypeAndId.get("class:fighter"))).toBe(
      true,
    );
    expect(
      routeConfig.isHiddenEntry(byTypeAndId.get("article:staged-rule")),
    ).toBe(true);
  });
});
