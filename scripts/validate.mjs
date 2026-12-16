#!/usr/bin/env node
// Single-pass validation: v2 consistency (id matches filename) + tag integrity.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { inferFromPath } from "../src/spheres/lib/inferFromPath.ts";
import { validateClassTable } from "./lib/class-table-validation.mjs";
import { getMarkdownFilesRecursively } from "./lib/content-files.mjs";
import { findContentSecurityViolations } from "./lib/content-security.mjs";
import {
  validateEntryTags,
  validateTagDefinition,
  validateUnusedTags,
} from "./lib/tag-validation.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const contentDir = path.resolve(__dirname, "../src/content");

const BUILTIN_TAGS = new Set([
  "extraordinary",
  "supernatural",
  "spell-like",
  "advanced",
  "sphere",
]);

function isSyntheticTag(tag) {
  return BUILTIN_TAGS.has(tag) || tag.endsWith("-sphere");
}

const BODY_MARKUP_RULES = [
  {
    name: "Body setext heading",
    re: /^[^\r\n]*\S[^\r\n]*\r?\n[ \t]*(?:---|===)[ \t]*$/m,
    hint: "insert a blank line before --- or === if <hr> is intended",
  },
  {
    name: "Wikidot table delimiter",
    re: /\|\|~/,
    hint: "convert Wikidot ||~ table markup to a Markdown GFM table",
  },
  {
    name: "Split GFM table fragment",
    re: /\|\s*\r?\n(?:\s*\r?\n)+\s*\|/,
    hint: "merge continuation rows into the preceding Markdown table",
  },
  {
    name: "Wikidot italic markup",
    re: /(?:^|[^:/a-zA-Z0-9])\/\/[^\s/][^/\n]+\/\//,
    hint: "replace //text// with Markdown *text*",
  },
  {
    name: "Wikidot superscript markup",
    re: /\^\^[^\s^][^\n^]*\^\^/,
    hint: "replace ^^text^^ with <sup>text</sup>",
  },
  {
    name: "Wikidot bracket link",
    re: /\[\[\[[^\]]+\]\]\]/,
    hint: "replace [[[...]]] with a Markdown link or plain text",
  },
  {
    name: "Wikidot underline markup",
    re: /__[^_\n]{2,80}__/,
    hint: "replace __text__ with standard Markdown emphasis",
  },
  {
    name: "Unparsed Wikidot include tag",
    re: /<INCLUDED-PAGE\b/i,
    hint: "remove raw converter <INCLUDED-PAGE ...> tags",
  },
  {
    name: "Concatenated Markdown heading",
    re: /[^\n#>\s]#{2,6} [^\s#]/,
    hint: "separate headings from preceding text with a blank line",
  },
  {
    name: "Wikidot tilde horizontal rule",
    re: /^~{4,}[ \t]*$/m,
    hint: "remove stray Wikidot ~~~~ dividers or replace with ---",
  },
  {
    name: "Wikidot 4+ dash horizontal rule",
    re: /^-{4,}[ \t]*$/m,
    hint: "remove stray Wikidot ----/----- dividers or replace with ---",
  },
  {
    name: "Wikidot plus heading",
    re: /^\+{1,6}\*? \S/m,
    hint: "convert Wikidot + heading markup to Markdown # headings or remove leftover nav",
  },
  {
    name: "Raw HTML <sup> note or source",
    re: /<sup>\s*(?:\*\*)?(?:Wiki Note|Note|Clarification|Source):/i,
    hint: "replace raw HTML <sup> note/source wrappers with plain Markdown",
  },
  {
    name: "Stray Wikidot citation bracket",
    re: /\[(?:Apoc|SUE|Alienist HB|DRS|LG|SM—|RW HB|LotS|SA:BG|CotS|SoG|Jester's HB|3PP)[^\]]*\]/,
    hint: "remove leftover Wikidot inline book citation tags",
  },
  {
    name: "Wikidot block tag",
    re: /\[\[(?:collapsible|note|div|tabview|toc)\b/i,
    hint: "replace Wikidot [[collapsible]]/[[note]]/[[div]]/[[tabview]]/[[toc]] blocks with standard Markdown or HTML <details>",
  },
  {
    name: "Wikidot hex color prefix",
    re: /##[0-9a-fA-F]{6}\|/,
    hint: "remove stray Wikidot ##RRGGBB| color prefix",
  },
  {
    name: "Wikidot trailing line break",
    re: /[ \t]_[ \t]*$/m,
    hint: "remove Wikidot trailing _ line-break marker",
  },
  {
    name: "Glued bold label",
    re: /\*\*[^*\n]+:\*\*[A-Za-z]/,
    hint: "insert a space after bold label colons before following text",
  },
  {
    name: "Glued GFM table",
    re: /^\*\*[^\n]+\*\*\r?\n\|[^\n]+\|\r?\n\|[\s:|-]+\|/m,
    hint: "insert a blank line between table caption and Markdown table header",
  },
];

const VALID_POWER_EDITIONS = new Set(["polished", "ultimate", "original"]);

function validateEditionField(edition, relPath) {
  if (edition === undefined) return false;
  if (typeof edition === "string" && VALID_POWER_EDITIONS.has(edition)) {
    return false;
  }
  console.error(
    `Invalid edition "${String(edition)}" in ${relPath} — expected "polished", "ultimate" or "original".`,
  );
  return true;
}

function validateEntryEditionSystem(edition, effectiveSystem, relPath) {
  if (effectiveSystem === "power") return false;
  console.error(
    `Invalid edition "${edition}" in ${relPath} — entry-level edition is only allowed for system "power" (got "${effectiveSystem ?? "none"}").`,
  );
  return true;
}

function validateEntryEdition(edition, effectiveSystem, relPath) {
  if (edition === undefined) return false;
  return (
    validateEditionField(edition, relPath) ||
    validateEntryEditionSystem(edition, effectiveSystem, relPath)
  );
}

function recordBookSystem(bookMeta, bookName, bookSystems) {
  if (bookMeta && typeof bookMeta.system === "string") {
    bookSystems.set(bookName, bookMeta.system);
  }
}

function validateBookYamlFile(dir, bookName, bookSystems) {
  const bookPath = path.join(dir, bookName, "_book.yaml");
  if (!fs.existsSync(bookPath)) return false;
  try {
    const bookMeta = parseYaml(fs.readFileSync(bookPath, "utf8"));
    recordBookSystem(bookMeta, bookName, bookSystems);
    return validateEditionField(
      bookMeta?.edition,
      path.relative(dir, bookPath),
    );
  } catch (e) {
    console.error(`Error parsing YAML in ${bookPath}: ${e.message}`);
    return true;
  }
}

function validateBookYamls(dir) {
  const bookSystems = new Map();
  const bookDirs = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const failed = bookDirs.reduce(
    (acc, name) => validateBookYamlFile(dir, name, bookSystems) || acc,
    false,
  );
  return { failed, bookSystems };
}

function reportErrors(errors) {
  for (const error of errors) console.error(error);
  return errors.length > 0;
}

function validateBodyMarkup(bodyText, relPath) {
  let failed = false;
  for (const rule of BODY_MARKUP_RULES) {
    if (!rule.re.test(bodyText)) continue;
    console.error(`${rule.name} in ${relPath} — ${rule.hint}.`);
    failed = true;
  }
  return failed;
}

function validateContentSecurity(fullContent, relPath) {
  const violations = findContentSecurityViolations(fullContent, relPath);
  for (const violation of violations) {
    console.error(`${violation.name} in ${relPath} — ${violation.hint}.`);
  }
  return violations.length > 0;
}

if (!fs.existsSync(contentDir)) {
  console.log("Content directory does not exist.");
  process.exit(0);
}

const allFiles = getMarkdownFilesRecursively(contentDir, {
  skipQuarantine: true,
});
const definedTags = new Set();
const definedTagMeta = new Map(); // tagId -> { bookSlug, relPath }
const referencedTags = new Map(); // tagId -> [filePaths]
const idMap = new Map(); // id -> [filePaths]
const { failed: bookYamlFailed, bookSystems } = validateBookYamls(contentDir);
let hasError = bookYamlFailed;

for (const filePath of allFiles) {
  const content = fs.readFileSync(filePath, "utf8");
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);

  if (!match) {
    console.error(`Error: No frontmatter found in ${filePath}`);
    hasError = true;
    continue;
  }

  let frontmatter;
  try {
    frontmatter = parseYaml(match[1]);
  } catch (e) {
    console.error(`Error parsing YAML in ${filePath}: ${e.message}`);
    hasError = true;
    continue;
  }

  if (!frontmatter) continue;

  // Resolve type and id: prefer frontmatter (legacy), fall back to path inference.
  const relPath = path.relative(contentDir, filePath);
  const bookSlug = relPath.split(path.sep)[0];
  const relPathFromBook = relPath.split(path.sep).slice(1).join(path.sep);
  const inferred = inferFromPath(relPathFromBook);
  const entryType = frontmatter.type ?? inferred.type;
  const entryId = frontmatter.id ?? inferred.id;
  const effectiveSystem =
    inferred.system ?? frontmatter.system ?? bookSystems.get(bookSlug);

  if (validateEntryEdition(frontmatter.edition, effectiveSystem, relPath)) {
    hasError = true;
  }
  if (validateContentSecurity(content, relPath)) {
    hasError = true;
  }

  // v2 check: resolved id must match filename
  const fileSlug = path.basename(filePath, ".md");
  if (entryId) {
    // V59: reject hex-prefix slugs (Wikidot color code artifacts like 993300).
    // Require at least one digit in the first 6 chars to avoid false positives on
    // a-f-only words like "deadcaller" or "beefsteak".
    const prefix6 = entryId.slice(0, 6);
    if (
      prefix6.length === 6 &&
      /^[0-9a-fA-F]+$/.test(prefix6) &&
      /[0-9]/.test(prefix6)
    ) {
      console.error(
        `V59 Violation: ${filePath} has hex-prefixed ID "${entryId}"`,
      );
      hasError = true;
    }
    if (entryId !== fileSlug) {
      console.error(
        `V2 Violation: ${filePath} has ID "${entryId}" but filename is "${fileSlug}.md"`,
      );
      hasError = true;
    }

    // Book+type+system-scoped ID uniqueness: same entry ID in different books or systems is valid.
    const typeIdKey = `${entryType}:${bookSlug}:${effectiveSystem ?? ""}:${entryId}`;
    if (!idMap.has(typeIdKey)) idMap.set(typeIdKey, []);
    idMap.get(typeIdKey).push(filePath);
  }

  // tag checks
  if (entryType === "tag") {
    definedTags.add(entryId);
    definedTagMeta.set(entryId, { bookSlug, relPath });
    if (
      reportErrors(
        validateTagDefinition({
          id: entryId,
          label: frontmatter.label ?? frontmatter.name,
          relPath,
        }),
      )
    ) {
      hasError = true;
    }
    continue;
  }

  if (entryType === "class") {
    for (const tableError of validateClassTable(
      frontmatter.classTable,
      relPath,
    )) {
      console.error(tableError);
      hasError = true;
    }
  }

  const fmEnd = match.index + match[0].length;
  const bodyText = content.substring(fmEnd);
  if (validateBodyMarkup(bodyText, relPath)) {
    hasError = true;
  }

  const tags = frontmatter.tags;
  if (!Array.isArray(tags)) continue;

  if (
    reportErrors(
      validateEntryTags({ entryType, effectiveSystem, tags, relPath }),
    )
  ) {
    hasError = true;
  }

  for (const tag of tags) {
    if (typeof tag !== "string") continue;
    if (!referencedTags.has(tag)) referencedTags.set(tag, []);
    referencedTags.get(tag).push(filePath);
  }
}

for (const [key, files] of idMap.entries()) {
  if (files.length > 1) {
    const fileList = files.map((f) => path.relative(contentDir, f)).join(", ");
    console.error(
      `Error: Duplicate ID "${key}" found in ${files.length} files: [${fileList}]`,
    );
    hasError = true;
  }
}

for (const [tag, files] of [...referencedTags.entries()].sort()) {
  if (definedTags.has(tag) || isSyntheticTag(tag)) continue;
  const fileList = files.map((f) => path.relative(contentDir, f)).join(", ");
  console.error(
    `Undefined tag "${tag}" referenced in ${files.length} file(s): [${fileList}]`,
  );
  hasError = true;
}

if (reportErrors(validateUnusedTags(definedTagMeta, referencedTags))) {
  hasError = true;
}

if (hasError) {
  console.error("\nValidation FAILED.");
  process.exit(1);
} else {
  console.log(
    `Validation passed. ${allFiles.length} files checked, ${definedTags.size} tags defined, ${referencedTags.size} unique tags referenced.`,
  );
  process.exit(0);
}
