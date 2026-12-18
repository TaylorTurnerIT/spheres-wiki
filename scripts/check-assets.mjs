#!/usr/bin/env node
/** Fail early when Git LFS pointer stubs reach Astro's asset pipeline. */
import fs from "node:fs";
import path from "node:path";
import { findLfsPointerAssets } from "@spheres-wiki/core/lib/assetIntegrity.ts";
import { loadVerifyConfig } from "./lib/verify-config.mjs";

const config = await loadVerifyConfig();
const assetsDirs =
  Array.isArray(config.assetsDirs) && config.assetsDirs.length > 0
    ? config.assetsDirs
    : [
        config.assetsDir ??
          path.resolve(config.rootDir, "sites/spheres/src/assets"),
      ];

function findAssetFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...findAssetFiles(fullPath));
    else files.push(fullPath);
  }
  return files;
}

const MAX_LFS_POINTER_BYTES = 512;

const files = assetsDirs.flatMap((dir) => findAssetFiles(dir));
const candidateAssets = files
  .filter((filePath) => fs.statSync(filePath).size <= MAX_LFS_POINTER_BYTES)
  .map((filePath) => ({
    path: path.relative(process.cwd(), filePath),
    contents: fs.readFileSync(filePath, "utf8"),
  }));
const pointers = findLfsPointerAssets(candidateAssets);

if (pointers.length > 0) {
  console.error(
    `Asset integrity failed: ${pointers.length} Git LFS pointer file(s) found.`,
  );
  console.error("Run `git lfs pull` before building the site.");
  for (const pointer of pointers) console.error(`- ${pointer}`);
  process.exit(1);
}

console.log(`Asset integrity passed across ${files.length} files.`);
