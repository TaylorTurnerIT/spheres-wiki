import fs from "node:fs";
import path from "node:path";
import { inferEntryFromPath } from "@spheres-wiki/core/content/pluginRegistry";
import { lookupExternalWikiLink } from "@spheres-wiki/core/contracts/entryPlugin";
import { auditThemePalette } from "@spheres-wiki/core/theme/themeSynth";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import {
  AKASHIC_KNOWN_SYSTEMS,
  AKASHIC_PLUGIN_REGISTRY,
} from "../../sites/akashic/src/akashic/wikiPlugins";
import {
  CHAKRA_SLOTS,
  HOME_PILLARS,
  SPHERES_CROSSOVERS,
  SYSTEMS,
} from "../../sites/akashic/src/config/site";
import { wikiSiteConfig } from "../../sites/akashic/src/config/wiki.site.config";
import { wikiThemeConfig } from "../../sites/akashic/src/config/wiki.theme.config";
import { SPHERES_EXTERNAL_MANIFEST } from "../../sites/akashic/src/data/spheres-link-manifest";

describe("Akashic Mysteries partner site configuration", () => {
  it("audits every built-in Light and Dark theme at WCAG AA/AAA", () => {
    const accentConfig = {
      systemAccents: wikiThemeConfig.systemAccents,
      ctaToken: wikiThemeConfig.ctaToken,
    };

    for (const theme of wikiThemeConfig.themes) {
      const minContrast = theme.contrast === "aaa" ? 7.0 : 4.5;
      const report = auditThemePalette(
        { ...theme.tokens },
        theme.polarity === "dark",
        undefined,
        minContrast,
        accentConfig,
      );
      expect(
        report.wcagSummary.failing,
        `theme "${theme.id}" failed contrast checks`,
      ).toEqual([]);
      expect(report.wcagSummary.allPass).toBe(true);
    }
  });

  it("registers all 16 chakra slots and 4 semantic navigation pillars", () => {
    expect(CHAKRA_SLOTS).toHaveLength(16);
    expect(new Set(CHAKRA_SLOTS.map((s) => s.id)).size).toBe(16);
    expect(Object.keys(SYSTEMS)).toEqual([
      "veils",
      "classes",
      "astral",
      "essence",
    ]);
    expect(HOME_PILLARS.map((p) => p.systemId)).toEqual([
      "veils",
      "classes",
      "astral",
      "essence",
    ]);
    expect(wikiThemeConfig.sharedCookieDomain).toBe("spheres.wiki");
    expect(wikiSiteConfig.origin).toBe("https://akashic.spheres.wiki");
    expect(wikiSiteConfig.networkSites?.length).toBeGreaterThanOrEqual(2);
  });

  it("resolves canonical @spheres: crossover links without local duplication", () => {
    expect(SPHERES_CROSSOVERS).toHaveLength(2);
    const manifests = { spheres: SPHERES_EXTERNAL_MANIFEST };
    const veilweaving = lookupExternalWikiLink(manifests, "spheres", {
      type: "sphere",
      id: "veilweaving",
      system: "power",
    });
    expect(veilweaving).toBe("https://spheres.wiki/power/veilweaving/");

    const raveler = lookupExternalWikiLink(manifests, "spheres", {
      type: "class",
      id: "raveler",
      system: "champions",
    });
    expect(raveler).toBe("https://spheres.wiki/champions/classes/raveler/");
  });

  it("infers Akashic-native entry paths in the composed plugin registry", () => {
    expect(
      inferEntryFromPath(
        AKASHIC_PLUGIN_REGISTRY,
        "veils/veils/trinity/angelic-wings.md",
        AKASHIC_KNOWN_SYSTEMS,
      ),
    ).toMatchObject({
      system: "veils",
      type: "veil",
      veilKind: "trinity",
      id: "angelic-wings",
    });

    expect(
      inferEntryFromPath(
        AKASHIC_PLUGIN_REGISTRY,
        "astral/constellations/zodiac/the-ram.md",
        AKASHIC_KNOWN_SYSTEMS,
      ),
    ).toMatchObject({
      system: "astral",
      type: "constellation",
      cosmology: "zodiac",
      id: "the-ram",
    });

    expect(
      inferEntryFromPath(
        AKASHIC_PLUGIN_REGISTRY,
        "essence/maneuvers/radiant-dawn/bank-of-the-sun.md",
        AKASHIC_KNOWN_SYSTEMS,
      ),
    ).toMatchObject({
      system: "essence",
      type: "maneuver",
      discipline: "radiant-dawn",
      id: "bank-of-the-sun",
    });
  });

  it("validates decomposed Akashic archive content, IDs, OGL notices, and chakra slot coverage", () => {
    const contentRoot = path.resolve("sites/akashic/src/content");
    expect(
      fs.existsSync(path.join(contentRoot, "akashic-mysteries-core")),
    ).toBe(false);
    expect(fs.existsSync(path.join(contentRoot, "spheres-of-akasha"))).toBe(
      false,
    );

    const bookDirs = fs
      .readdirSync(contentRoot, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
    expect(bookDirs.length).toBeGreaterThanOrEqual(40);

    for (const slug of bookDirs) {
      const yamlPath = path.join(contentRoot, slug, "_book.yaml");
      expect(fs.existsSync(yamlPath), `missing ${yamlPath}`).toBe(true);
      const meta = parseYaml(fs.readFileSync(yamlPath, "utf8")) as Record<
        string,
        unknown
      >;
      expect(typeof meta.title).toBe("string");
      expect(typeof meta.publisher).toBe("string");
      expect(typeof meta.oglNotice).toBe("string");
      expect(String(meta.oglNotice).length).toBeGreaterThan(10);
    }

    const mdFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".md")) mdFiles.push(full);
      }
    };
    walk(contentRoot);

    const counts: Record<string, number> = {};
    const seen = new Set<string>();
    const slotCounts: Record<string, number> = {};

    for (const file of mdFiles) {
      const rel = path.relative(contentRoot, file);
      const raw = fs.readFileSync(file, "utf8");
      const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
      expect(match, `missing frontmatter in ${rel}`).not.toBeNull();
      if (!match) continue;
      const fm = parseYaml(match[1]) as Record<string, unknown>;
      const base = path.basename(file, ".md");
      expect(fm.id, `id mismatch in ${rel}`).toBe(base);
      expect(String(fm.id), `non-kebab id in ${rel}`).toMatch(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      );
      expect("system" in fm, `forbidden system: in ${rel}`).toBe(false);
      expect(match[2].trim().length, `empty body in ${rel}`).toBeGreaterThan(0);

      const typeDir = rel.split(path.sep)[2];
      const key = `${typeDir}:${fm.id}`;
      expect(seen.has(key), `duplicate ${key}`).toBe(false);
      seen.add(key);
      counts[typeDir] = (counts[typeDir] ?? 0) + 1;

      if (typeDir === "veils") {
        const slots = fm.slots as string[];
        expect(
          Array.isArray(slots) && slots.length > 0,
          `no slot in ${rel}`,
        ).toBe(true);
        for (const s of slots) slotCounts[s] = (slotCounts[s] ?? 0) + 1;
      }
    }

    expect(counts.constellations).toBe(72);
    expect(counts.veils).toBeGreaterThan(300);
    expect(counts.veils).toBe(459);
    expect(counts.classes).toBe(14);
    expect(counts.archetypes).toBe(76);
    expect(counts.feats).toBe(174);
    expect(counts.maneuvers).toBe(35);
    expect(counts.investitures).toBe(11);
    expect(counts["magic-items"]).toBe(6);
    expect(counts.articles).toBe(22);

    const coreSlots = [
      "hands",
      "feet",
      "head",
      "wrists",
      "shoulders",
      "headband",
      "neck",
      "belt",
      "chest",
      "body",
      "ring",
      "blood",
      "storm",
    ];
    for (const slot of coreSlots) {
      expect(slotCounts[slot] ?? 0, `slot ${slot} empty`).toBeGreaterThan(0);
    }
  });

  it("keeps the ChakraBodyDiagram belt waist dot lowered and key routes present", () => {
    const css = fs.readFileSync("sites/akashic/src/styles/akashic.css", "utf8");
    expect(css).toContain("top: 60.5%;");
    expect(css).toContain("height: 28.52%;");

    const requiredRoutes = [
      "sites/akashic/src/pages/index.astro",
      "sites/akashic/src/pages/veils/index.astro",
      "sites/akashic/src/pages/veils/slot/[slot].astro",
      "sites/akashic/src/pages/veils/[veil].astro",
      "sites/akashic/src/pages/classes/index.astro",
      "sites/akashic/src/pages/classes/[class].astro",
      "sites/akashic/src/pages/archetypes/index.astro",
      "sites/akashic/src/pages/archetypes/[archetype].astro",
      "sites/akashic/src/pages/feats/index.astro",
      "sites/akashic/src/pages/feats/[feat].astro",
      "sites/akashic/src/pages/feats/disciplines/radiant-dawn/index.astro",
      "sites/akashic/src/pages/feats/maneuvers/[maneuver].astro",
      "sites/akashic/src/pages/items/index.astro",
      "sites/akashic/src/pages/items/[item].astro",
      "sites/akashic/src/pages/astral/index.astro",
      "sites/akashic/src/pages/astral/sets/index.astro",
      "sites/akashic/src/pages/astral/titles/index.astro",
      "sites/akashic/src/pages/astral/investitures/index.astro",
      "sites/akashic/src/pages/astral/investitures/[investiture].astro",
      "sites/akashic/src/pages/astral/constellations/index.astro",
      "sites/akashic/src/pages/astral/constellations/[constellation].astro",
      "sites/akashic/src/pages/rules/index.astro",
      "sites/akashic/src/pages/rules/[article].astro",
    ];
    for (const route of requiredRoutes) {
      expect(fs.existsSync(route), `missing route ${route}`).toBe(true);
    }
  });

  it("has zero broken internal links and zero pages > 3 clicks from / when dist-akashic exists", () => {
    const distRoot = path.resolve("dist-akashic");
    if (!fs.existsSync(distRoot)) return;

    const htmlFiles = collectHtmlFiles(distRoot);
    expect(htmlFiles.length).toBeGreaterThan(800);

    const routes = new Map<string, string>();
    for (const file of htmlFiles)
      routes.set(routeForHtml(distRoot, file), file);

    const { graph, broken } = buildLinkGraph(distRoot, routes);
    expect(broken.slice(0, 20), `broken links: ${broken.length}`).toEqual([]);

    const tooDeep = findDeepRoutes(routes.keys(), computeClickDepths(graph));
    expect(
      tooDeep.slice(0, 20),
      `pages deeper than 3 clicks: ${tooDeep.length}`,
    ).toEqual([]);
  });
});

function collectHtmlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectHtmlFiles(full));
    else if (entry.name.endsWith(".html")) out.push(full);
  }
  return out;
}

function routeForHtml(distRoot: string, file: string): string {
  const rel = path.relative(distRoot, file).replaceAll(path.sep, "/");
  if (rel === "index.html") return "/";
  if (rel.endsWith("/index.html")) return `/${rel.slice(0, -10)}`;
  return `/${rel}`;
}

function normalizeInternalHref(raw: string): string | null {
  const cleaned = raw.split("#")[0].split("?")[0].trim();
  if (!cleaned.startsWith("/") || cleaned.startsWith("//")) return null;
  if (cleaned === "/" || /\.[a-z0-9]+$/i.test(cleaned)) return cleaned;
  return cleaned.endsWith("/") ? cleaned : `${cleaned}/`;
}

function buildLinkGraph(distRoot: string, routes: ReadonlyMap<string, string>) {
  const broken: string[] = [];
  const graph = new Map<string, Set<string>>();
  const hrefRe = /href="([^"]+)"/g;
  for (const [route, file] of routes.entries()) {
    const html = fs.readFileSync(file, "utf8");
    const edges = new Set<string>();
    for (const match of html.matchAll(hrefRe)) {
      const norm = normalizeInternalHref(match[1]);
      if (!norm) continue;
      if (routes.has(norm)) edges.add(norm);
      else if (!fs.existsSync(path.join(distRoot, norm.slice(1)))) {
        broken.push(`${route} -> ${match[1]}`);
      }
    }
    graph.set(route, edges);
  }
  return { graph, broken };
}

function computeClickDepths(graph: ReadonlyMap<string, ReadonlySet<string>>) {
  const dist = new Map<string, number>([["/", 0]]);
  const queue = ["/"];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur === undefined) break;
    const nextDepth = (dist.get(cur) ?? 0) + 1;
    for (const next of graph.get(cur) ?? []) {
      if (!dist.has(next)) {
        dist.set(next, nextDepth);
        queue.push(next);
      }
    }
  }
  return dist;
}

function findDeepRoutes(
  routes: Iterable<string>,
  depths: ReadonlyMap<string, number>,
): string[] {
  const tooDeep: string[] = [];
  for (const route of routes) {
    if (route === "/404.html" || route === "/404/") continue;
    const d = depths.get(route);
    if (d === undefined || d > 3) {
      tooDeep.push(`${route} (depth=${d ?? "unreachable"})`);
    }
  }
  return tooDeep;
}
