import { describe, expect, it } from "vitest";
import type { SystemConfig } from "../../sites/spheres/src/config/site";
import {
  HEADER_NAV,
  SITE_TITLE,
  SYSTEM_DEFAULT,
  SYSTEMS,
} from "../../sites/spheres/src/config/site";
import { wikiThemeConfig } from "../../sites/spheres/src/config/wiki.theme.config";
import { LATEST_ANNOUNCEMENT } from "../../sites/spheres/src/data/changelog";
import {
  SHARED_UI_COOKIE_DOMAIN,
  SPHERES_SYSTEM_ALIASES,
  SPHERES_SYSTEM_IDS,
} from "../../sites/spheres/src/spheres/lib/preferenceConstants";
import { SPHERES_SEARCH_CLIENT_CONFIG } from "../../sites/spheres/src/spheres/searchConfig";

describe("site.ts — SYSTEMS record", () => {
  const systemIds = ["power", "might", "guile", "champions"] as const;

  it("has entries for all four systems", () => {
    for (const id of systemIds) {
      expect(SYSTEMS[id]).toBeDefined();
    }
  });

  it("each system has required fields", () => {
    const requiredFields: Array<keyof SystemConfig> = [
      "label",
      "shortLabel",
      "color",
      "darkColor",
      "route",
      "cssKey",
      "subtitle",
      "sphereLabel",
      "advancedTierLabel",
      "classLabel",
      "coreBook",
      "description",
      "introLinkText",
      "buildText",
      "buildHref",
    ];
    for (const id of systemIds) {
      const sys = SYSTEMS[id];
      for (const field of requiredFields) {
        expect(sys[field], `${id}.${field} is missing`).toBeDefined();
        expect(sys[field], `${id}.${field} is empty`).not.toBe("");
      }
      expect(Array.isArray(sys.guides), `${id}.guides must be an array`).toBe(
        true,
      );
      expect(
        sys.guides.length,
        `${id}.guides must be non-empty`,
      ).toBeGreaterThan(0);
      for (const guide of sys.guides) {
        expect(guide.title.length).toBeGreaterThan(0);
        expect(guide.desc.length).toBeGreaterThan(0);
        expect(guide.href.startsWith("/")).toBe(true);
        expect(guide.href.endsWith("/")).toBe(true);
        if (guide.originalHref) {
          expect(guide.originalHref.startsWith("/")).toBe(true);
          expect(guide.originalHref.endsWith("/")).toBe(true);
          expect(guide.originalHref).not.toBe(guide.href);
        }
      }
    }
  });

  it("all routes start and end with /", () => {
    for (const id of systemIds) {
      const route = SYSTEMS[id].route;
      expect(route.startsWith("/"), `${id} route does not start with /`).toBe(
        true,
      );
      expect(route.endsWith("/"), `${id} route does not end with /`).toBe(true);
    }
  });

  it("all routes are unique", () => {
    const routes = systemIds.map((id) => SYSTEMS[id].route);
    expect(new Set(routes).size).toBe(routes.length);
  });

  it("all cssKeys are unique", () => {
    const keys = systemIds.map((id) => SYSTEMS[id].cssKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("all color values are valid hex colors", () => {
    const hexRe = /^#[0-9a-fA-F]{6}$/;
    for (const id of systemIds) {
      expect(SYSTEMS[id].color).toMatch(hexRe);
      expect(SYSTEMS[id].darkColor).toMatch(hexRe);
    }
  });

  it("dark colors are darker than main colors (value comparison)", () => {
    for (const id of systemIds) {
      const main = SYSTEMS[id].color.replace("#", "");
      const dark = SYSTEMS[id].darkColor.replace("#", "");
      const mainVal = parseInt(main, 16);
      const darkVal = parseInt(dark, 16);
      expect(
        darkVal,
        `${id} darkColor should be numerically lower than color`,
      ).toBeLessThan(mainVal);
    }
  });

  it("all labels are non-empty strings", () => {
    for (const id of systemIds) {
      expect(SYSTEMS[id].label.length).toBeGreaterThan(0);
    }
  });

  it("all buildHref values point to valid routes", () => {
    for (const id of systemIds) {
      expect(SYSTEMS[id].buildHref.startsWith("/")).toBe(true);
    }
  });

  it("SYSTEM_DEFAULT provides fallback color values", () => {
    expect(SYSTEM_DEFAULT.color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(SYSTEM_DEFAULT.darkColor).toMatch(/^#[0-9a-fA-F]{6}$/);
  });
});

describe("site.ts — HEADER_NAV", () => {
  it("is a readonly array", () => {
    expect(Array.isArray(HEADER_NAV)).toBe(true);
    expect(HEADER_NAV.length).toBeGreaterThan(0);
  });

  it("each nav item has label and href", () => {
    for (const item of HEADER_NAV) {
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.href.startsWith("/")).toBe(true);
    }
  });
});

describe("site.ts — core constants", () => {
  it("SITE_TITLE is defined and non-empty", () => {
    expect(SITE_TITLE).toBeTruthy();
    expect(SITE_TITLE.length).toBeGreaterThan(0);
  });

  it("LATEST_ANNOUNCEMENT is either a string or null", () => {
    expect(
      typeof LATEST_ANNOUNCEMENT === "string" || LATEST_ANNOUNCEMENT === null,
    ).toBe(true);
  });

  it("keeps client leaf preference and search constants synchronized with site and theme config", () => {
    expect([...SPHERES_SYSTEM_IDS]).toEqual(Object.keys(SYSTEMS));
    expect(SHARED_UI_COOKIE_DOMAIN).toBe(wikiThemeConfig.sharedCookieDomain);
    for (const [id, cfg] of Object.entries(SYSTEMS)) {
      expect(SPHERES_SYSTEM_ALIASES.get(id.toLowerCase())).toBe(id);
      expect(SPHERES_SYSTEM_ALIASES.get(cfg.label.toLowerCase())).toBe(id);
      expect(SPHERES_SYSTEM_ALIASES.get(cfg.shortLabel.toLowerCase())).toBe(id);
      expect(SPHERES_SYSTEM_ALIASES.get(cfg.cssKey.toLowerCase())).toBe(id);
      expect(SPHERES_SEARCH_CLIENT_CONFIG.systems[id]).toMatchObject({
        id,
        label: cfg.label,
        shortLabel: cfg.shortLabel,
        cssKey: cfg.cssKey,
        route: cfg.route,
        sphereLabel: cfg.sphereLabel,
      });
    }
  });
});
