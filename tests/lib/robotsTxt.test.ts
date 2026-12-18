import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

interface RobotsRule {
  directive: "allow" | "disallow";
  path: string;
}

interface RobotsGroup {
  userAgents: string[];
  rules: RobotsRule[];
}

interface ParsedRobots {
  groups: RobotsGroup[];
  sitemaps: string[];
}

function parseRobotsTxt(raw: string): ParsedRobots {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let seenRuleInCurrent = false;

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (key === "user-agent") {
      if (!current || seenRuleInCurrent) {
        current = { userAgents: [], rules: [] };
        groups.push(current);
        seenRuleInCurrent = false;
      }
      current.userAgents.push(value);
    } else if ((key === "allow" || key === "disallow") && current) {
      current.rules.push({ directive: key, path: value });
      seenRuleInCurrent = true;
    } else if (key === "sitemap") {
      sitemaps.push(value);
    }
  }

  return { groups, sitemaps };
}

/** RFC 9309 section 2.2.2 longest-prefix match (Allow wins ties). */
function isPathAllowedForGroup(group: RobotsGroup, urlPath: string): boolean {
  let bestLen = -1;
  let allowed = true;
  for (const rule of group.rules) {
    if (!rule.path) continue;
    if (!urlPath.startsWith(rule.path)) continue;
    const len = rule.path.length;
    if (len > bestLen || (len === bestLen && rule.directive === "allow")) {
      bestLen = len;
      allowed = rule.directive === "allow";
    }
  }
  return allowed;
}

const REQUIRED_DISALLOWS = [
  "/import-queue/",
  "/power/casting-traditions/tabs/",
];

const EXPECTED_USER_AGENTS = [
  "*",
  "GPTBot",
  "ChatGPT-User",
  "Google-Extended",
  "Anthropic-ai",
  "ClaudeBot",
  "CCBot",
  "Omgilibot",
  "Omgili",
];

describe("sites/spheres/public/robots.txt (RFC 9309 crawler exclusions)", () => {
  const robotsPath = fileURLToPath(
    new URL("../../sites/spheres/public/robots.txt", import.meta.url),
  );
  const parsed = parseRobotsTxt(readFileSync(robotsPath, "utf8"));

  it("defines every expected crawler group and the sitemap", () => {
    const allAgents = parsed.groups.flatMap((g) => g.userAgents);
    for (const agent of EXPECTED_USER_AGENTS) {
      expect(allAgents).toContain(agent);
    }
    expect(parsed.sitemaps).toContain("https://spheres.wiki/sitemap-index.xml");
  });

  it("disallows /import-queue/ and /power/casting-traditions/tabs/ in every user-agent group", () => {
    expect(parsed.groups.length).toBeGreaterThanOrEqual(
      EXPECTED_USER_AGENTS.length,
    );

    for (const group of parsed.groups) {
      const disallows = group.rules
        .filter((r) => r.directive === "disallow")
        .map((r) => r.path);

      for (const blocked of REQUIRED_DISALLOWS) {
        expect(
          disallows,
          `Group [${group.userAgents.join(", ")}] must disallow ${blocked}`,
        ).toContain(blocked);
      }

      expect(isPathAllowedForGroup(group, "/import-queue/")).toBe(false);
      expect(isPathAllowedForGroup(group, "/import-queue/manifest.json")).toBe(
        false,
      );
      expect(
        isPathAllowedForGroup(group, "/import-queue/items/sample.json"),
      ).toBe(false);
      expect(
        isPathAllowedForGroup(group, "/power/casting-traditions/tabs/"),
      ).toBe(false);
      expect(
        isPathAllowedForGroup(
          group,
          "/power/casting-traditions/tabs/drawbacks/",
        ),
      ).toBe(false);
      expect(isPathAllowedForGroup(group, "/")).toBe(true);
      expect(isPathAllowedForGroup(group, "/power/alteration/")).toBe(true);
    }
  });
});
