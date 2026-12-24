// @vitest-environment happy-dom

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  initThemeModal,
  startThemeRuntime,
} from "@spheres-wiki/core/theme/themeModalClient";
import { saveCustomTheme } from "@spheres-wiki/core/theme/themeRuntime";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DARK_THEMES,
  LIGHT_THEMES,
  THEME_BY_ID,
} from "../../sites/spheres/src/config/themes";

const BUILDER_HREF = "/preferences/#theme-builder";

let prefersDark = false;
const schemeListeners: (() => void)[] = [];
const originalMatchMedia = window.matchMedia;

function fakeMatchMedia(query: string): MediaQueryList {
  const isScheme = query.includes("prefers-color-scheme");
  return {
    get matches() {
      // Reduced motion keeps theme switches synchronous under test.
      return isScheme ? prefersDark : true;
    },
    addEventListener: (_type: string, listener: () => void) => {
      if (isScheme) schemeListeners.push(listener);
    },
    removeEventListener: () => {},
  } as unknown as MediaQueryList;
}

function q<T extends Element = HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing test element: ${selector}`);
  return node;
}

function choices(column: string): (string | undefined)[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      `[data-theme-column="${column}"] [data-theme-choice]`,
    ),
    (card) => card.dataset.themeChoice,
  );
}

const button = () => q<HTMLButtonElement>("#theme-cycle-btn");
const dialog = () => q<HTMLDialogElement>("#theme-modal");
const card = (id: string) =>
  q<HTMLButtonElement>(`[data-theme-choice="${id}"]`);

describe("header theme modal", () => {
  let cleanup = () => {};

  beforeEach(() => {
    prefersDark = false;
    window.matchMedia = fakeMatchMedia;
    localStorage.clear();
    document.head.innerHTML = "";
    document.body.innerHTML = `
      <button type="button" id="theme-cycle-btn" aria-haspopup="dialog" aria-expanded="false"></button>
      <dialog id="theme-modal" class="theme-modal" data-builder-href="${BUILDER_HREF}"></dialog>
    `;
    cleanup = initThemeModal();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.matchMedia = originalMatchMedia;
    localStorage.clear();
    document.cookie = "sw_ui=; Path=/; Max-Age=0";
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-polarity");
    document.documentElement.removeAttribute("style");
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  it("leaves the dialog empty until the first open", () => {
    expect(dialog().children).toHaveLength(0);
    button().click();
    expect(dialog().open).toBe(true);
    expect(dialog().children).toHaveLength(1);
    dialog().close();
    button().click();
    expect(dialog().children).toHaveLength(1);
  });

  it("lists Light themes then Dark themes in registry order with defaults first", () => {
    button().click();
    expect(choices("light")).toEqual(LIGHT_THEMES.map((t) => t.id));
    expect(choices("dark")).toEqual(DARK_THEMES.map((t) => t.id));
    expect(choices("light")[0]).toBe("light");
    expect(choices("dark")[0]).toBe("dark-night");
    const badged = Array.from(
      document.querySelectorAll(".theme-card-badge"),
      (badge) =>
        badge.closest<HTMLElement>("[data-theme-choice]")?.dataset.themeChoice,
    );
    expect(badged).toEqual(["light", "dark-night"]);
  });

  it("draws swatches from theme tokens and links to the builder", () => {
    button().click();
    const style = card("dark-orc")
      .querySelector(".theme-swatch")
      ?.getAttribute("style");
    expect(style).toContain(
      `--sw-bg:${THEME_BY_ID["dark-orc"].tokens["--clr-bg"]}`,
    );
    expect(style).toContain(
      `--sw-brand:${THEME_BY_ID["dark-orc"].tokens["--clr-brand"]}`,
    );
    expect(
      q<HTMLAnchorElement>(".theme-modal-builder-link").getAttribute("href"),
    ).toBe(BUILDER_HREF);
  });

  it("marks Match System as active with the resolved OS default", () => {
    prefersDark = true;
    button().click();
    expect(card("system").getAttribute("aria-pressed")).toBe("true");
    expect(q(".theme-system-value").textContent).toBe("System (Dark Night)");
    expect(document.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
    expect(button().getAttribute("aria-expanded")).toBe("true");
    expect(dialog().getAttribute("aria-modal")).toBe("true");
  });

  it("applies a picked theme, closes, and returns focus to the header button", () => {
    button().click();
    card("dark-parchment").click();
    expect(dialog().open).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("dark-parchment");
    expect(document.documentElement.dataset.polarity).toBe("dark");
    expect(localStorage.getItem("spheres-wiki-theme")).toBe("dark-parchment");
    expect(document.activeElement).toBe(button());
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(dialog().hasAttribute("aria-modal")).toBe(false);
    expect(button().getAttribute("aria-label")).toContain("Aged Leather");

    button().click();
    expect(card("dark-parchment").getAttribute("aria-pressed")).toBe("true");
    card("system").click();
    expect(localStorage.getItem("spheres-wiki-theme")).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("closes on a backdrop click or the close button without changing theme", () => {
    button().click();
    q(".theme-modal-body").click();
    expect(dialog().open).toBe(true);
    dialog().click();
    expect(dialog().open).toBe(false);

    button().click();
    q("[data-theme-close]").click();
    expect(dialog().open).toBe(false);
    expect(localStorage.getItem("spheres-wiki-theme")).toBeNull();
  });

  it("offers the saved custom theme and escapes its name", () => {
    button().click();
    expect(document.querySelector('[data-theme-choice="custom"]')).toBeNull();
    dialog().close();

    saveCustomTheme({
      version: 1,
      name: "<img src=x> Ember",
      polarity: "dark",
      tokens: { ...THEME_BY_ID["dark-aon"].tokens },
    });
    button().click();
    expect(card("custom").querySelector("img")).toBeNull();
    expect(card("custom").textContent).toContain("<img src=x> Ember");
    card("custom").click();
    expect(document.documentElement.dataset.theme).toBe("custom");
    expect(document.documentElement.style.getPropertyValue("--clr-bg")).toBe(
      THEME_BY_ID["dark-aon"].tokens["--clr-bg"],
    );
  });

  it("closes and unbinds on cleanup before a View Transition swap", () => {
    button().click();
    cleanup();
    expect(dialog().open).toBe(false);
    button().click();
    expect(dialog().open).toBe(false);
  });

  it("follows OS appearance changes only while matching the system", () => {
    startThemeRuntime();
    expect(document.documentElement.dataset.theme).toBe("light");
    button().click();

    prefersDark = true;
    for (const listener of schemeListeners) listener();
    expect(document.documentElement.dataset.theme).toBe("dark-night");
    expect(q(".theme-system-value").textContent).toBe("System (Dark Night)");

    card("light-sage").click();
    prefersDark = false;
    for (const listener of schemeListeners) listener();
    expect(document.documentElement.dataset.theme).toBe("light-sage");
  });

  it("preserves a shared sw_ui cookie theme on initThemeModal instead of overwriting with system", () => {
    const payload = encodeURIComponent(JSON.stringify({ theme: "dark-aon" }));
    document.cookie = `sw_ui=${payload}; Path=/`;
    cleanup();
    cleanup = initThemeModal();
    expect(document.documentElement.dataset.theme).toBe("dark-aon");
    expect(document.documentElement.dataset.polarity).toBe("dark");
    button().click();
    expect(card("dark-aon").getAttribute("aria-pressed")).toBe("true");
  });

  it("refuses to open an unstyled dialog when lazy modal CSS fails to load", async () => {
    cleanup();
    vi.resetModules();
    const fakeCssHref = `/_astro/theme-modal-fail-${Math.random().toString(36).slice(2)}.css`;
    vi.doMock(
      "@spheres-wiki/core/styles/components/theme-picker-modal.css?url",
      () => ({ default: fakeCssHref }),
    );
    document.head.innerHTML = "";

    const fresh = await import("@spheres-wiki/core/theme/themeModalClient");
    await fresh.openThemeModalNow();
    expect(dialog().open).toBe(false);

    // Subsequent click retries CSS load rather than falling through to unstyled openModal.
    button().click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(dialog().open).toBe(false);
    vi.doUnmock(
      "@spheres-wiki/core/styles/components/theme-picker-modal.css?url",
    );
  });
});

/** Follow runtime (non-type) imports from one source module. */
function runtimeImportGraph(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [path.resolve(process.cwd(), entry)];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(
      /^\s*import\s+(?!type\b)(?:[^;'"]*?\sfrom\s+)?["']((?:@\/|@spheres-wiki\/core\/|\.\.?\/)[^"']+)["']/gm,
    )) {
      const spec = match[1];
      const base = spec.startsWith("@/")
        ? path.resolve(process.cwd(), "src", spec.slice(2))
        : spec.startsWith("@spheres-wiki/core/")
          ? path.resolve(
              process.cwd(),
              "packages/core/src",
              spec.slice("@spheres-wiki/core/".length),
            )
          : path.resolve(path.dirname(file), spec);
      const resolved = [`${base}.ts`, base].find((item) => existsSync(item));
      if (resolved) queue.push(resolved);
    }
  }
  return seen;
}

describe("theme modal payload budget", () => {
  const MATH_MODULES = /(themeSynth|colorMath|colorPareto)\.ts$/;

  it("keeps the color-math engine out of the site-wide header bundle", () => {
    const graph = [
      ...runtimeImportGraph("packages/core/src/theme/themeModalClient.ts"),
    ];
    expect(graph.length).toBeGreaterThan(3);
    expect(graph.filter((file) => MATH_MODULES.test(file))).toEqual([]);
    const switcher = readFileSync(
      "packages/core/src/components/ThemeSwitcher.astro",
      "utf8",
    );
    expect(switcher).not.toMatch(/themeSynth|colorMath|colorPareto/);
  });

  it("detects the engine from the builder, so the guard above is meaningful", () => {
    const graph = [
      ...runtimeImportGraph("packages/core/src/theme/themeBuilderClient.ts"),
    ];
    expect(graph.some((file) => MATH_MODULES.test(file))).toBe(true);
  });

  it("keeps the static dialog shell under 250 bytes", () => {
    const switcher = readFileSync(
      "packages/core/src/components/ThemeSwitcher.astro",
      "utf8",
    );
    const shell = switcher.match(/<dialog[^\n]*<\/dialog>/)?.[0] ?? "";
    const rendered = shell.replace(
      /\{url\([^)]*\)\}/,
      JSON.stringify(BUILDER_HREF),
    );
    expect(rendered).toContain('id="theme-modal"');
    expect(Buffer.byteLength(rendered)).toBeLessThan(250);
  });
});
