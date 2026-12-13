import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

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
    // tests at once. CI keeps the default of one worker per core.
    maxWorkers: process.env.CI ? undefined : 4,
  },
});
