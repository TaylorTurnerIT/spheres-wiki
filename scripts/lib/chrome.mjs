/**
 * Shared Chrome/Chromium discovery and deterministic Puppeteer wait helpers
 * for browser verification scripts (`view-transition-smoke.mjs`, `fuzz-ux.mjs`,
 * `verify-css-equivalence.mjs`).
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import process from "node:process";

export const DEFAULT_CHROME_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];

/**
 * Locate a usable Chrome/Chromium binary.
 * Honors `CHROME_PATH` and `PUPPETEER_EXECUTABLE_PATH` first; in CI, requires
 * an explicit path when `requireExplicitInCi` is true (default).
 *
 * @public
 * @param {{
 *   env?: NodeJS.ProcessEnv;
 *   exists?: (candidate: string) => boolean;
 *   candidates?: readonly string[];
 *   requireExplicitInCi?: boolean;
 *   purpose?: string;
 * }} [options]
 * @returns {string}
 */
export function resolveChromePath(options = {}) {
  const env = options.env ?? process.env;
  const exists = options.exists ?? existsSync;
  const candidates = options.candidates ?? DEFAULT_CHROME_CANDIDATES;
  const requireExplicitInCi = options.requireExplicitInCi ?? true;
  const purpose = options.purpose ?? "browser verification";

  const explicit = env.CHROME_PATH || env.PUPPETEER_EXECUTABLE_PATH;
  if (explicit) {
    if (!exists(explicit)) {
      throw new Error(
        `Configured Chrome executable does not exist: ${explicit}`,
      );
    }
    return explicit;
  }
  if (requireExplicitInCi && env.CI) {
    throw new Error("CI requires CHROME_PATH for the provisioned browser");
  }
  const executable = candidates.find((candidate) => exists(candidate));
  if (!executable) {
    throw new Error(
      `Chrome not found; set CHROME_PATH before running ${purpose}`,
    );
  }
  return executable;
}

/**
 * Read Chrome's reported version string for verification reports.
 *
 * @public
 * @param {string} executablePath
 * @returns {string}
 */
export function getChromeVersion(executablePath) {
  return execFileSync(executablePath, ["--version"], {
    encoding: "utf8",
    timeout: 5_000,
  }).trim();
}

/**
 * Wait for `frameCount` animation frames so layout/paint settle deterministically.
 *
 * @public
 * @param {import("puppeteer-core").Page} page
 * @param {number} [frameCount]
 */
export async function waitForAnimationFrames(page, frameCount = 2) {
  await page.evaluate(
    (count) =>
      new Promise((resolve) => {
        let remaining = Math.max(1, count);
        const step = () => {
          remaining -= 1;
          if (remaining <= 0) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    frameCount,
  );
}

/**
 * Wait until stylesheets, document fonts, and initial layout frames have settled.
 *
 * @public
 * @param {import("puppeteer-core").Page} page
 * @param {{ timeout?: number; frames?: number }} [options]
 */
export async function waitForPageSettled(page, options = {}) {
  const timeout = options.timeout ?? 15_000;
  const frames = options.frames ?? 2;
  await page.waitForFunction(
    () =>
      document.readyState === "complete" &&
      [...document.querySelectorAll('link[rel="stylesheet"]')].every((link) =>
        Boolean(link.sheet),
      ),
    { timeout },
  );
  await page.evaluate(() =>
    document.fonts?.ready ? document.fonts.ready.catch(() => {}) : undefined,
  );
  await waitForAnimationFrames(page, frames);
}

/**
 * Wait until `selector` is rendered with non-zero bounds, visible styles,
 * no running element animations/transitions, and stable geometry.
 *
 * @public
 * @param {import("puppeteer-core").Page} page
 * @param {string} selector
 * @param {{ timeout?: number; checkAnimations?: boolean }} [options]
 */
export async function waitForElementSettled(page, selector, options = {}) {
  const timeout = options.timeout ?? 10_000;
  const checkAnimations = options.checkAnimations ?? true;
  await page.waitForFunction(
    (sel, waitAnims) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const style = getComputedStyle(el);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        Number.parseFloat(style.opacity) < 1
      ) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      if (waitAnims && typeof el.getAnimations === "function") {
        return el.getAnimations().every((anim) => anim.playState !== "running");
      }
      return true;
    },
    { timeout },
    selector,
    checkAnimations,
  );
  await waitForAnimationFrames(page, 2);
}
