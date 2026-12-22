import { fileURLToPath } from "node:url";
import { createWikiConfigVitePlugin } from "@spheres-wiki/core/astro/wikiConfigIntegration.ts";
import { createSpheresAssetsVitePlugin } from "@spheres-wiki/spheres/astro/spheresAssetsIntegration.ts";
import { vanillaExtractPlugin } from "@vanilla-extract/vite-plugin";
import { defineConfig } from "vitest/config";

const isCi = Boolean(
  process.env.CI && process.env.CI !== "false" && process.env.CI !== "0",
);

export default defineConfig({
  plugins: [
    vanillaExtractPlugin(),
    createSpheresAssetsVitePlugin(),
    createWikiConfigVitePlugin({
      siteConfigPath: fileURLToPath(
        new URL(
          "./sites/spheres/src/config/wiki.site.config.ts",
          import.meta.url,
        ),
      ),
      themeConfigPath: fileURLToPath(
        new URL(
          "./sites/spheres/src/config/wiki.theme.config.ts",
          import.meta.url,
        ),
      ),
      coversDir: fileURLToPath(
        new URL("./sites/spheres/src/assets/covers", import.meta.url),
      ),
    }),
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./sites/spheres/src", import.meta.url)),
      "@spheres-wiki/core": fileURLToPath(
        new URL("./packages/core/src", import.meta.url),
      ),
      "@spheres-wiki/pf1e": fileURLToPath(
        new URL("./packages/pf1e/src", import.meta.url),
      ),
      "@spheres-wiki/spheres": fileURLToPath(
        new URL("./packages/spheres/src", import.meta.url),
      ),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/e2e/**"],
    // Local runs share the machine with other work, and several agents can run
    // tests at once. Outside CI, default to 4 workers (VITEST_MAX_WORKERS or
    // --maxWorkers can still override this explicitly). CI keeps Vitest's
    // default (available cores minus one, minimum one).
    maxWorkers: isCi ? undefined : 4,
  },
});
