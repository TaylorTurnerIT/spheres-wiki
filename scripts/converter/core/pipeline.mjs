/**
 * Strict two-phase validate-before-write & prose-conservation engine.
 *
 * Phase 1 validates frontmatter (V2/V26/V59), all `scripts/validate.mjs` body
 * markup rules, batch ID/path collisions, and token conservation (via
 * `scripts/lib/entry-validation-diff.mjs`) entirely in memory.
 * Phase 2 writes files to disk only when `write: true` and Phase 1 passes.
 */
import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import {
  CONTENT_SECURITY_RULES,
  stripHiddenPromptContent,
} from "../../lib/content-security.mjs";
import { hasHexPrefixId } from "../../lib/entry-id.mjs";
import {
  analyzeTokenDiff,
  tokenizeRules,
} from "../../lib/entry-validation-diff.mjs";
import { BODY_MARKUP_RULES } from "../../lib/wikidot-markup-rules.mjs";
import { SOURCE_ARTIFACT_RULES } from "../sources/normalizedDoc.mjs";
import { VALID_POWER_EDITIONS } from "./edition.mjs";
import { isKnownCitationToken } from "./lexicon.mjs";
import { expandPipeSuperHeadersForDiff, normalizeQuotes } from "./markup.mjs";

const BODY_ARTIFACT_RULES = [...BODY_MARKUP_RULES, ...CONTENT_SECURITY_RULES];

function stripDiffCitations(text) {
  return text.replace(/\s*\[([^\]]+)\]/g, (full, inner) => {
    const parts = inner.split(/[,;/]/).map((p) => p.trim());
    return parts.every((p) => isKnownCitationToken(p)) ? "" : full;
  });
}

function stripSourceBoilerplateForDiff(rawSource) {
  const normalized = stripHiddenPromptContent(
    normalizeQuotes(String(rawSource ?? "")),
  )
    .replace(/\r\n?/g, "\n")
    .replace(/^(?:(?:title|parent|tags):[^\n]*\n)+/i, "")
    .replace(/\[\[module\b[^\]]*\]\][\s\S]*?\[\[\/module\]\]\n?/gi, "")
    .replace(/\[\[html\]\][\s\S]*?\[\[\/html\]\]\n?/gi, "")
    .replace(
      /\[\[div\s+(?:class\s*=\s*"[^"]*noselect|style\s*=\s*"[^"]*float\s*:\s*right)[^\]]*\]\][\s\S]*?\[\[\/div\]\]/gi,
      "",
    )
    .replace(/^\s*\^\^\s*(?:\*{1,2})?Source:[^^\n]*\^\^\s*$/gim, "")
    .replace(/\s*\*\*Source:\*\*\s*(?:\[[^\]]+\]|[^\n]+)$/gim, "");
  return stripDiffCitations(expandPipeSuperHeadersForDiff(normalized));
}

function renderMarkdownDocument(frontmatter, body) {
  const cleanFm = Object.fromEntries(
    Object.entries(frontmatter).filter(([, value]) => value !== undefined),
  );
  const yamlBlock = stringifyYaml(cleanFm).trimEnd();
  return `---\n${yamlBlock}\n---\n\n${body.trim()}\n`;
}

function validateEntryId(id, relPath, errors) {
  if (typeof id !== "string" || !/^[a-z0-9-]+$/.test(id)) {
    errors.push(
      `[${relPath}] Invalid id "${String(id)}" (must be lowercase kebab-case)`,
    );
    return;
  }
  if (hasHexPrefixId(id)) {
    errors.push(`[${relPath}] V59 violation: hex-prefixed id "${id}"`);
  }
  const fileSlug = path.basename(relPath, ".md");
  if (id !== fileSlug) {
    errors.push(
      `[${relPath}] V2 violation: id "${id}" does not match filename "${fileSlug}.md"`,
    );
  }
}

function validateEditionField(edition, relPath, errors) {
  if (edition === undefined) return;
  const segments = relPath.split("/");
  const systemDir = segments.length >= 3 ? segments[1] : null;
  if (!VALID_POWER_EDITIONS.has(edition)) {
    errors.push(`[${relPath}] Invalid frontmatter.edition "${edition}"`);
  } else if (systemDir !== "power") {
    errors.push(
      `[${relPath}] frontmatter.edition "${edition}" is only valid on power entries`,
    );
  }
}

function validateFrontmatter(item, errors) {
  const { relPath, frontmatter } = item;
  if (!frontmatter || typeof frontmatter !== "object") {
    errors.push(`[${relPath}] Missing frontmatter object`);
    return;
  }
  if (frontmatter.system !== undefined) {
    errors.push(
      `[${relPath}] V26 violation: frontmatter must not contain "system" (inferred from path)`,
    );
  }
  validateEntryId(frontmatter.id, relPath, errors);
  validateEditionField(frontmatter.edition, relPath, errors);
  if (typeof frontmatter.name !== "string" || !frontmatter.name.trim()) {
    errors.push(`[${relPath}] Missing or empty frontmatter.name`);
  }
}

/** Return list of body artifact rule names violated in `body`. */
export function findBodyArtifacts(
  body,
  { includeSourceArtifacts = false } = {},
) {
  const rules = includeSourceArtifacts
    ? [...BODY_ARTIFACT_RULES, ...SOURCE_ARTIFACT_RULES]
    : BODY_ARTIFACT_RULES;
  return rules.filter((rule) => rule.re.test(body)).map((rule) => rule.name);
}

function validateBody(item, errors, options = {}) {
  const { relPath, body, allowEmptyBody } = item;
  if (!allowEmptyBody && !body?.trim()) {
    errors.push(`[${relPath}] Converted body is empty`);
    return [];
  }
  const artifacts = findBodyArtifacts(body ?? "", options);
  for (const name of artifacts) {
    errors.push(`[${relPath}] Body artifact rule failed: ${name}`);
  }
  return artifacts;
}

function checkTokenConservation(item, minRecall, warnings) {
  if (!item.sourceBlock) return null;
  const srcTokens = tokenizeRules(
    stripSourceBoilerplateForDiff(item.sourceBlock),
  );
  const tgtTokens = tokenizeRules(item.body ?? "");
  const diff = analyzeTokenDiff(srcTokens, tgtTokens);
  if (diff.recall < minRecall) {
    warnings.push(
      `[${item.relPath}] Low token recall ${(diff.recall * 100).toFixed(1)}% (missing=${diff.missingWords}/${diff.sourceWords})`,
    );
  }
  if (diff.changedNumbers.length > 0) {
    warnings.push(
      `[${item.relPath}] Number drift: ${diff.changedNumbers.join(", ")}`,
    );
  }
  if (diff.changedNegations.length > 0) {
    warnings.push(
      `[${item.relPath}] Negation drift: ${diff.changedNegations.join(", ")}`,
    );
  }
  return diff;
}

function inferCollisionType(normPath) {
  const parts = normPath.split("/");
  if (parts.includes("talents")) return "talent";
  if (parts.includes("feats")) return "feat";
  if (parts.includes("drawbacks")) return "drawback";
  if (parts.includes("boons")) return "boon";
  if (parts.includes("spheres")) return "sphere";
  if (parts.includes("articles")) return "article";
  return "entry";
}

function buildCollisionKey(normPath, item) {
  const parts = normPath.split("/");
  const book = parts[0] ?? "";
  const system = parts[1] ?? "";
  const edition = item.frontmatter?.edition ?? "";
  const type = inferCollisionType(normPath);
  const id = item.frontmatter?.id ?? path.basename(normPath, ".md");
  return `${type}:${book}:${system}:${edition}:${id}`;
}

function detectBatchCollisions(items, errors) {
  const seenPaths = new Set();
  const seenKeys = new Set();
  for (const item of items) {
    const normPath = item.relPath.replaceAll(path.sep, "/");
    if (seenPaths.has(normPath)) {
      errors.push(`[${normPath}] Duplicate planned output path`);
    }
    seenPaths.add(normPath);

    const collisionKey = buildCollisionKey(normPath, item);
    if (seenKeys.has(collisionKey)) {
      errors.push(`[${normPath}] Duplicate batch entry key "${collisionKey}"`);
    }
    seenKeys.add(collisionKey);
  }
}

function readExistingMarkdownDocument(contentDir, relPath) {
  if (!contentDir || !relPath) return null;
  const targetPath = path.join(contentDir, relPath);
  if (!fs.existsSync(targetPath)) return null;
  const raw = fs.readFileSync(targetPath, "utf8");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return null;
  try {
    const fm = parseYaml(match[1]);
    if (!fm || typeof fm !== "object" || Array.isArray(fm)) return null;
    return { raw, fm, body: match[2].trim() };
  } catch {
    return null;
  }
}

function normalizeFrontmatterForCompare(fm) {
  const hasDualSphere =
    typeof fm.dualSphere === "string" && fm.dualSphere.trim().length > 0;
  const entries = [];
  for (const [key, value] of Object.entries(fm)) {
    if (value === undefined || value === null) continue;
    if (key === "tags") {
      const normalizedTags = Array.isArray(value)
        ? [
            ...new Set(
              value
                .filter((tag) => typeof tag === "string" && tag.trim())
                .filter((tag) => !(hasDualSphere && tag === "dual-sphere")),
            ),
          ].sort()
        : [];
      if (normalizedTags.length > 0) entries.push([key, normalizedTags]);
      continue;
    }
    entries.push([key, value]);
  }
  entries.sort(([a], [b]) => a.localeCompare(b));
  return Object.fromEntries(entries);
}

function areBodiesSemanticallyEqual(existingBody, nextBody) {
  if (existingBody.trim() === nextBody.trim()) return true;
  const prevTokens = tokenizeRules(existingBody);
  const nextTokens = tokenizeRules(nextBody);
  if (prevTokens.length !== nextTokens.length) return false;
  for (let i = 0; i < prevTokens.length; i++) {
    if (prevTokens[i] !== nextTokens[i]) return false;
  }
  return true;
}

function mergePreservedFrontmatter(frontmatter, existing) {
  if (
    existing &&
    frontmatter.summary === undefined &&
    typeof existing.fm.summary === "string" &&
    existing.fm.summary.trim()
  ) {
    return { ...frontmatter, summary: existing.fm.summary };
  }
  return frontmatter;
}

function shouldKeepExistingFile(existing, effectiveFm, nextBody, options) {
  if (!existing) return false;
  if (findBodyArtifacts(existing.body, options).length > 0) return false;
  const prevNorm = normalizeFrontmatterForCompare(existing.fm);
  const nextNorm = normalizeFrontmatterForCompare(effectiveFm);
  if (JSON.stringify(prevNorm) !== JSON.stringify(nextNorm)) return false;
  return areBodiesSemanticallyEqual(existing.body, nextBody);
}

function persistFiles(renderedItems, outDir) {
  let written = 0;
  let unchanged = 0;
  for (const item of renderedItems) {
    const targetPath = outDir
      ? path.join(outDir, item.relPath)
      : path.resolve(item.relPath);
    if (
      fs.existsSync(targetPath) &&
      fs.readFileSync(targetPath, "utf8") === item.content
    ) {
      unchanged++;
      continue;
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, item.content, "utf8");
    written++;
  }
  return { written, unchanged };
}

/**
 * Validate planned output items in memory, compute prose conservation metrics,
 * and write to disk only when `write: true` and Phase 1 finds zero errors.
 */
/**
 * Run two-phase validate-before-write conversion pipeline.
 * @param {Array<{ relPath: string, frontmatter: { id: string, name: string, edition?: string, system?: string, tags?: string[], [key: string]: unknown }, body: string, sourceBlock?: string, allowEmptyBody?: boolean }>} items
 * @param {{ write?: boolean, contentDir?: string | null, minRecall?: number, quarantined?: unknown[], includeSourceArtifacts?: boolean }} [options]
 */
export function runConversionPipeline(
  items,
  {
    write = false,
    contentDir = null,
    minRecall = 0.95,
    quarantined = [],
    includeSourceArtifacts = false,
  } = {},
) {
  const errors = [];
  const warnings = [];
  const renderedItems = [];
  const metrics = [];

  detectBatchCollisions(items, errors);

  for (const item of items) {
    validateFrontmatter(item, errors);
    const artifacts = validateBody(item, errors, { includeSourceArtifacts });
    const diff = checkTokenConservation(item, minRecall, warnings);
    const existing = readExistingMarkdownDocument(contentDir, item.relPath);
    const effectiveFrontmatter = mergePreservedFrontmatter(
      item.frontmatter,
      existing,
    );
    const nextBody = item.body ?? "";
    const content = shouldKeepExistingFile(
      existing,
      effectiveFrontmatter,
      nextBody,
      { includeSourceArtifacts },
    )
      ? existing.raw
      : renderMarkdownDocument(effectiveFrontmatter, nextBody);
    renderedItems.push({
      ...item,
      frontmatter: effectiveFrontmatter,
      content,
      artifacts,
      diff,
    });
    if (diff) metrics.push({ relPath: item.relPath, ...diff });
  }

  const ok = errors.length === 0 && quarantined.length === 0;
  const persisted =
    write && errors.length === 0
      ? persistFiles(renderedItems, contentDir)
      : { written: 0, unchanged: 0 };

  return {
    ok,
    errors,
    warnings,
    quarantined,
    planned: renderedItems,
    written: persisted.written,
    unchanged: persisted.unchanged,
    metrics,
  };
}
