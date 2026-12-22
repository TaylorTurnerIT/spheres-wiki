import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

export const DEFAULT_VERIFY_CONFIG_PATH = "wiki.verify.config.mjs";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

/**
 * Resolve the path to `wiki.verify.config.mjs` from CLI `--config <path>` flags.
 * Falls back to the repo root default when invoked outside the workspace root.
 */
export function resolveVerifyConfigPath(
  argv = process.argv.slice(2),
  cwd = process.cwd(),
  fallbackRoot = REPO_ROOT,
) {
  const { values } = parseArgs({
    args: argv,
    options: {
      config: { type: "string" },
    },
    strict: false,
  });

  if (typeof values.config === "string" && values.config.trim()) {
    return path.resolve(cwd, values.config.trim());
  }

  const cwdDefault = path.resolve(cwd, DEFAULT_VERIFY_CONFIG_PATH);
  if (fs.existsSync(cwdDefault)) return cwdDefault;

  return path.resolve(fallbackRoot, DEFAULT_VERIFY_CONFIG_PATH);
}

/**
 * Load a site's verification config module (`wiki.verify.config.mjs`).
 */
export async function loadVerifyConfig(options = {}) {
  const configPath =
    options.configPath ??
    resolveVerifyConfigPath(options.argv, options.cwd, options.fallbackRoot);
  if (!fs.existsSync(configPath)) {
    throw new Error(`Verification config not found at ${configPath}`);
  }
  const loaded = await import(pathToFileURL(configPath).href);
  return loaded.default ?? loaded;
}

/**
 * Resolve either a static config section object or a lazy factory `(config) => section`.
 */
export async function resolveConfigSection(section, config) {
  if (typeof section === "function") {
    return await section(config);
  }
  return section;
}
