import { vanillaExtractPlugin } from "@vanilla-extract/vite-plugin";
import type { AstroIntegration } from "astro";

type VanillaExtractOptions = Parameters<typeof vanillaExtractPlugin>[0];

/**
 * Astro 7 + Vite 8 adapter for `@vanilla-extract/vite-plugin`.
 *
 * `@vanilla-extract/vite-plugin@5.2.6` closes its internal `vite-node` compiler
 * inside `buildEnd()` without clearing its memoized compiler promise. In Astro 7's
 * multi-environment Vite 8 builds (`ssr` followed by `client`), closing the
 * compiler when `ssr` finishes breaks `.css.ts` transforms in `client`.
 *
 * Deferring `buildEnd()` until `astro:build:done` keeps one warm compiler alive
 * across every Vite environment in the build and shuts it down cleanly at exit.
 */
export function vanillaExtractIntegration(
  options?: VanillaExtractOptions,
): AstroIntegration {
  const deferredClosers: Array<() => unknown> = [];
  let closed = false;

  const closeAll = async () => {
    if (closed) return;
    closed = true;
    for (const close of deferredClosers) {
      await close();
    }
  };

  return {
    name: "spheres-vanilla-extract",
    hooks: {
      "astro:config:setup"({ updateConfig }) {
        const rawPlugins = [vanillaExtractPlugin(options)].flat();
        const wrapped = rawPlugins.map((plugin) => {
          if (
            !plugin ||
            typeof plugin !== "object" ||
            plugin.name !== "vite-plugin-vanilla-extract" ||
            typeof plugin.buildEnd !== "function"
          ) {
            return plugin;
          }
          const originalBuildEnd = plugin.buildEnd;
          deferredClosers.push(() =>
            (originalBuildEnd as () => unknown).call(plugin),
          );
          return {
            ...plugin,
            buildEnd() {
              // Deferred to `astro:build:done` so multi-environment builds reuse
              // the warm compiler across SSR and client bundles.
            },
          };
        });

        updateConfig({
          vite: {
            plugins: wrapped,
          },
        });
      },
      async "astro:build:done"() {
        await closeAll();
      },
    },
  };
}
