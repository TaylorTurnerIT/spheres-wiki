#!/usr/bin/env node
// Post-build audit: verify that rendered <main> regions never skip heading levels
// (e.g., h1 -> h3 or h2 -> h4).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIST_DIR = path.resolve(__dirname, "../dist");

const MAIN_RE = /<main\b[^>]*>([\s\S]*?)<\/main>/i;
const IGNORED_BLOCKS_RE = /<(script|style|template|svg)\b[\s\S]*?<\/\1>/gi;
const HEADING_RE = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
const TAG_RE = /<[^>]+>/g;

function walkHtmlFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkHtmlFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      out.push(full);
    }
  }
  return out;
}

function stripTags(html) {
  return html.replace(TAG_RE, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

function inspectMainHeadings(html) {
  const mainMatch = html.match(MAIN_RE);
  if (!mainMatch) return [];
  const cleanMain = mainMatch[1].replace(IGNORED_BLOCKS_RE, "");
  const issues = [];
  let prev = 0;

  for (const match of cleanMain.matchAll(HEADING_RE)) {
    const depth = Number(match[1]);
    const label = stripTags(match[2]);
    if (prev === 0 && depth !== 1) {
      issues.push(`starts at h${depth} ("${label}") instead of h1`);
    } else if (prev > 0 && depth > prev + 1) {
      issues.push(`h${prev} -> h${depth} ("${label}")`);
    }
    prev = depth;
  }

  return issues;
}

function auditDistHeadings(distDir = DEFAULT_DIST_DIR) {
  if (!fs.existsSync(distDir)) {
    throw new Error(`dist directory not found: ${distDir}`);
  }
  const files = walkHtmlFiles(distDir);
  const failures = [];
  let mainPagesChecked = 0;

  for (const fullPath of files) {
    const html = fs.readFileSync(fullPath, "utf-8");
    if (!MAIN_RE.test(html)) continue;
    mainPagesChecked += 1;
    const issues = inspectMainHeadings(html);
    if (issues.length > 0) {
      const relPath = path
        .relative(distDir, fullPath)
        .replaceAll(path.sep, "/");
      failures.push({ relPath, issues });
    }
  }

  return { filesScanned: files.length, mainPagesChecked, failures };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const result = auditDistHeadings();
  if (result.failures.length > 0) {
    console.error(
      `Heading hierarchy audit found ${result.failures.length} page(s) with skipped levels:`,
    );
    for (const { relPath, issues } of result.failures.slice(0, 25)) {
      console.error(`  ${relPath}: ${issues.join("; ")}`);
    }
    process.exit(1);
  }
  console.log(
    `Heading hierarchy audit passed across ${result.mainPagesChecked} pages (${result.filesScanned} HTML files scanned).`,
  );
}
