import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const isCi = Boolean(
  process.env.CI && process.env.CI !== "false" && process.env.CI !== "0",
);

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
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
