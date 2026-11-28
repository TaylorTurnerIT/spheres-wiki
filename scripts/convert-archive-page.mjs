#!/usr/bin/env node
/**
 * Deterministic CLI wrapper to convert one Wikidot archive `.txt` file into
 * a validated Markdown entry using `scripts/lib/wikidot-archive.mjs`.
 *
 * Usage:
 *   bun scripts/convert-archive-page.mjs --input <src.txt> --output <dest.md> --name "Title" [--id slug]
 */
import fs from "node:fs";
import path from "node:path";
import {
  convertArchiveBody,
  formatArchiveEntry,
  slugifyArchiveId,
} from "./lib/wikidot-archive.mjs";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!key.startsWith("--")) continue;
    args[key.slice(2)] = argv[i + 1];
    i++;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!args.input || !args.output || !args.name) {
  console.error(
    "Usage: bun scripts/convert-archive-page.mjs --input <src.txt> --output <dest.md> --name <title> [--id <slug>]",
  );
  process.exit(1);
}

const raw = fs.readFileSync(args.input, "utf8");
const id = args.id ?? slugifyArchiveId(path.basename(args.output, ".md"));
const body = convertArchiveBody(raw);
const markdown = formatArchiveEntry({ id, name: args.name, body });

fs.mkdirSync(path.dirname(args.output), { recursive: true });
fs.writeFileSync(args.output, markdown, "utf8");
console.log(`Converted ${args.input} -> ${args.output} (${id})`);
