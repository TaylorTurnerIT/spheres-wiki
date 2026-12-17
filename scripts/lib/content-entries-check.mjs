/**
 * Portable single-pass content directory validator (Gate C5).
 *
 * Parameterizes `scripts/validate.mjs` so partner wikis reuse the exact YAML,
 * V2 filename/id, V59 hex-prefix, security, duplicate-ID, class-table, markup,
 * and tag integrity checks with site-injected path inference and edition rules.
 */

import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { getMarkdownFilesRecursively } from "./content-files.mjs";
import { findContentSecurityViolations } from "./content-security.mjs";
import { verifyTagRules } from "./tag-validation.mjs";

const DEFAULT_VALID_BOOK_LICENSES = new Set(["ogl-1.0a", "cc-by-4.0"]);

function validateEnumField(value, validValues, fieldName, relPath, errors) {
  if (value === undefined || !validValues) return;
  if (typeof value === "string" && validValues.has(value)) return;
  const expected = [...validValues].map((v) => `"${v}"`).join(", ");
  errors.push(
    `Invalid ${fieldName} "${String(value)}" in ${relPath} — expected one of ${expected}.`,
  );
}

function validateCcByAttribution(
  bookName,
  bookMeta,
  liveSlugs,
  relPath,
  errors,
) {
  if (bookName === "__built-in__") return;
  if (!liveSlugs.has(bookName)) return;
  if (bookMeta?.staged === true) return;
  if (bookMeta?.license !== "cc-by-4.0") return;
  const attribution =
    typeof bookMeta.attribution === "string" ? bookMeta.attribution.trim() : "";
  if (attribution.length > 0) return;
  errors.push(
    `Missing attribution in ${relPath} — live non-staged books with license "cc-by-4.0" require a non-empty attribution.`,
  );
}

function validateEntryEdition(
  edition,
  effectiveSystem,
  validEditions,
  editionSystems,
  relPath,
  errors,
) {
  if (edition === undefined) return;
  const before = errors.length;
  validateEnumField(edition, validEditions, "edition", relPath, errors);
  if (
    errors.length === before &&
    editionSystems &&
    !editionSystems.has(effectiveSystem)
  ) {
    errors.push(
      `Invalid edition "${edition}" in ${relPath} — entry-level edition is not allowed for system "${effectiveSystem ?? "none"}".`,
    );
  }
}

function validateBookYamls(contentDir, options, liveSlugs, errors) {
  const validBookLicenses =
    options.validBookLicenses ?? DEFAULT_VALID_BOOK_LICENSES;
  const bookSystems = new Map();
  const bookDirs = fs
    .readdirSync(contentDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  for (const bookName of bookDirs) {
    const bookPath = path.join(contentDir, bookName, "_book.yaml");
    if (!fs.existsSync(bookPath)) continue;
    try {
      const bookMeta = parseYaml(fs.readFileSync(bookPath, "utf8"));
      if (bookMeta && typeof bookMeta.system === "string") {
        bookSystems.set(bookName, bookMeta.system);
      }
      const relPath = path.relative(contentDir, bookPath);
      validateEnumField(
        bookMeta?.edition,
        options.validEditions,
        "edition",
        relPath,
        errors,
      );
      validateEnumField(
        bookMeta?.license,
        validBookLicenses,
        "license",
        relPath,
        errors,
      );
      validateCcByAttribution(bookName, bookMeta, liveSlugs, relPath, errors);
    } catch (e) {
      errors.push(`Error parsing YAML in ${bookPath}: ${e.message}`);
    }
  }
  return bookSystems;
}

function validateEntryId(
  entryId,
  filePath,
  entryType,
  bookSlug,
  effectiveSystem,
  idMap,
  errors,
) {
  if (!entryId) return;
  const fileSlug = path.basename(filePath, ".md");
  const prefix6 = entryId.slice(0, 6);
  if (
    prefix6.length === 6 &&
    /^[0-9a-fA-F]+$/.test(prefix6) &&
    /[0-9]/.test(prefix6)
  ) {
    errors.push(`V59 Violation: ${filePath} has hex-prefixed ID "${entryId}"`);
  }
  if (entryId !== fileSlug) {
    errors.push(
      `V2 Violation: ${filePath} has ID "${entryId}" but filename is "${fileSlug}.md"`,
    );
  }
  const typeIdKey = `${entryType}:${bookSlug}:${effectiveSystem ?? ""}:${entryId}`;
  const list = idMap.get(typeIdKey) ?? [];
  list.push(filePath);
  idMap.set(typeIdKey, list);
}

function validateSingleFile(
  filePath,
  contentDir,
  bookSystems,
  options,
  idMap,
  tagEntries,
  errors,
) {
  const content = fs.readFileSync(filePath, "utf8");
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    errors.push(`Error: No frontmatter found in ${filePath}`);
    return;
  }

  let frontmatter;
  try {
    frontmatter = parseYaml(match[1]);
  } catch (e) {
    errors.push(`Error parsing YAML in ${filePath}: ${e.message}`);
    return;
  }
  if (!frontmatter) return;

  const relPath = path.relative(contentDir, filePath);
  const bookSlug = relPath.split(path.sep)[0];
  const relPathFromBook = relPath.split(path.sep).slice(1).join(path.sep);
  const inferred = options.inferFromPath(relPathFromBook) ?? {};
  const entryType = frontmatter.type ?? inferred.type;
  const entryId = frontmatter.id ?? inferred.id;
  const effectiveSystem =
    inferred.system ?? frontmatter.system ?? bookSystems.get(bookSlug);

  validateEntryEdition(
    frontmatter.edition,
    effectiveSystem,
    options.validEditions,
    options.editionSystems,
    relPath,
    errors,
  );
  for (const violation of findContentSecurityViolations(content, relPath)) {
    errors.push(`${violation.name} in ${relPath} — ${violation.hint}.`);
  }

  validateEntryId(
    entryId,
    filePath,
    entryType,
    bookSlug,
    effectiveSystem,
    idMap,
    errors,
  );

  tagEntries.push({
    entryType,
    id: entryId,
    label: frontmatter.label ?? frontmatter.name,
    effectiveSystem,
    bookSlug,
    relPath,
    tags: frontmatter.tags,
  });

  if (entryType === "tag") return;

  if (entryType === "class" && options.validateClassTable) {
    errors.push(...options.validateClassTable(frontmatter.classTable, relPath));
  }

  const bodyText = content.substring(match.index + match[0].length);
  for (const rule of options.bodyMarkupRules ?? []) {
    if (rule.re.test(bodyText)) {
      errors.push(`${rule.name} in ${relPath} — ${rule.hint}.`);
    }
  }
}

/**
 * Validate a site's `src/content/` directory with injected path/edition/tag policies.
 *
 * @public
 * @param {string} contentDir
 * @param {{
 *   inferFromPath: (relPathFromBook: string) => { type?: string; id?: string; system?: string };
 *   validEditions?: ReadonlySet<string>;
 *   validBookLicenses?: ReadonlySet<string>;
 *   editionSystems?: ReadonlySet<string>;
 *   builtinTags?: ReadonlySet<string>;
 *   isSyntheticTag?: (tag: string) => boolean;
 *   bodyMarkupRules?: readonly { name: string; re: RegExp; hint: string }[];
 *   tagRuleOptions?: Parameters<typeof verifyTagRules>[1];
 *   validateClassTable?: (classTable: unknown, relPath: string) => readonly string[];
 * }} options
 * @returns {{ passed: boolean; errors: string[]; filesChecked: number; definedTagCount: number; referencedTagCount: number }}
 */
export function verifyContentEntries(contentDir, options) {
  if (!fs.existsSync(contentDir)) {
    return {
      passed: true,
      errors: [],
      filesChecked: 0,
      definedTagCount: 0,
      referencedTagCount: 0,
    };
  }

  const errors = [];
  const allFiles = getMarkdownFilesRecursively(contentDir, {
    skipQuarantine: true,
  });
  const liveSlugs = new Set(
    allFiles.map(
      (filePath) => path.relative(contentDir, filePath).split(path.sep)[0],
    ),
  );
  const bookSystems = validateBookYamls(contentDir, options, liveSlugs, errors);
  const idMap = new Map();
  const tagEntries = [];

  for (const filePath of allFiles) {
    validateSingleFile(
      filePath,
      contentDir,
      bookSystems,
      options,
      idMap,
      tagEntries,
      errors,
    );
  }

  for (const [key, files] of idMap.entries()) {
    if (files.length > 1) {
      const fileList = files
        .map((f) => path.relative(contentDir, f))
        .join(", ");
      errors.push(
        `Error: Duplicate ID "${key}" found in ${files.length} files: [${fileList}]`,
      );
    }
  }

  const builtinTags = options.builtinTags ?? new Set();
  const isSyntheticTag =
    options.isSyntheticTag ?? ((tag) => builtinTags.has(tag));
  const tagResult = verifyTagRules(tagEntries, {
    ...options.tagRuleOptions,
    isSyntheticTag,
  });
  errors.push(...tagResult.errors);

  return {
    passed: errors.length === 0,
    errors,
    filesChecked: allFiles.length,
    definedTagCount: tagResult.definedTags.size,
    referencedTagCount: tagResult.referencedTags.size,
  };
}
