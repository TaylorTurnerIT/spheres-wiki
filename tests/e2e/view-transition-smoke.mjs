#!/usr/bin/env node
/**
 * Spheres Wiki View Transition & route smoke runner (V79).
 * Delegates all browser orchestration to `scripts/lib/view-transition-smoke.mjs`.
 */

import { runViewTransitionSmoke } from "../../scripts/lib/view-transition-smoke.mjs";

export const SPHERES_SMOKE_CONFIG = {
  fromRoute: "/feats/",
  toRoute: "/power/",
  expectedSystem: "power",
  routeChecks: [
    {
      label: "/search/",
      async run(page, baseUrl, { waitForSelectorCount }) {
        await page.goto(`${baseUrl}/search/`, { waitUntil: "load" });
        await page.waitForSelector("#sp-input", { timeout: 15_000 });
        await page.type("#sp-input", "alteration");
        await waitForSelectorCount(page, "#sp-results a", 1);
      },
    },
    {
      label: "/power/casting-traditions/#builder",
      async run(page, baseUrl, { assert, waitForSelectorCount }) {
        await page.goto(`${baseUrl}/power/casting-traditions/#builder`, {
          waitUntil: "load",
        });
        await page.waitForSelector("#tb-name", { timeout: 15_000 });
        await waitForSelectorCount(
          page,
          '#tb-general-drawbacks input[type="checkbox"]',
          1,
        );
        const loadErrorCount = await page.$$eval(
          ".builder-load-error",
          (els) => els.length,
        );
        assert(loadErrorCount === 0, "Builder reported .builder-load-error");
      },
    },
    {
      label: "/power/dark/ -> /power/dark-usop/",
      async run(page, baseUrl) {
        await page.goto(`${baseUrl}/power/dark/`, { waitUntil: "load" });
        await page.waitForSelector(
          '.article-edition-switcher a[href*="dark-usop"]',
          { timeout: 15_000 },
        );
        await page.click('.article-edition-switcher a[href*="dark-usop"]');
        await page.waitForFunction(
          (suffix) => location.pathname.endsWith(suffix),
          { timeout: 15_000 },
          "/power/dark-usop/",
        );
      },
    },
    {
      label: "/magic-items/",
      async run(page, baseUrl, { waitForSelectorCount }) {
        await page.goto(`${baseUrl}/magic-items/`, { waitUntil: "load" });
        await waitForSelectorCount(page, "#magic-items-table .browse-row", 1);
      },
    },
    {
      label: "/power/ (mobile sidebar)",
      async run(page, baseUrl) {
        await page.setViewport({
          width: 390,
          height: 844,
          deviceScaleFactor: 1,
        });
        await page.goto(`${baseUrl}/power/`, { waitUntil: "load" });
        await page.waitForSelector("#sidebar-toggle", { timeout: 15_000 });
        await page.click("#sidebar-toggle");
        await page.waitForSelector('#sidebar-toggle[aria-expanded="true"]', {
          timeout: 10_000,
        });
        await page.keyboard.press("Escape");
        await page.waitForSelector('#sidebar-toggle[aria-expanded="false"]', {
          timeout: 10_000,
        });
      },
    },
    {
      label: "/404.html",
      async run(page, baseUrl, { assert }) {
        await page.setViewport({
          width: 1280,
          height: 900,
          deviceScaleFactor: 1,
        });
        await page.goto(`${baseUrl}/404.html`, { waitUntil: "load" });
        const hasHeading = await page.evaluate(
          () =>
            (document.querySelector("h1")?.textContent?.trim().length ?? 0) > 0,
        );
        assert(hasHeading, "404 page missing h1 heading");
      },
    },
  ],
};

const isDirectRun =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replaceAll("\\", "/"));

if (isDirectRun) {
  runViewTransitionSmoke(SPHERES_SMOKE_CONFIG).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
