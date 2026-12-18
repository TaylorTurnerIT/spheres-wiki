/**
 * Deterministic path, frontmatter schema, security, and verifier-verdict guards
 * for `scripts/promote-import-queue.mjs` (#267).
 */
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { findContentSecurityViolations } from "./content-security.mjs";

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const KEBAB_ID_RE = /^[a-z0-9-]+$/;
const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9._-]*$/;
const SAFE_SHA_RE = /^[a-zA-Z0-9._-]+$/;
const VALID_VERDICTS = new Set(["validated", "needs-review"]);
const ALLOWED_VERDICT_KEYS = new Set([
  "slug",
  "archiveSha",
  "verdict",
  "notes",
]);
const MAX_REVIEW_NOTES_LEN = 2000;

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const CONTENT_PREFIXES = ["sites/spheres/src/content/", "src/content/"];

/**
 * Enforce that a promoted entry file lives under `sites/spheres/src/content/`
 * (or legacy `src/content/`), has safe non-hidden path segments, and is a
 * Markdown `.md` file.
 */
export function assertSafePromotedEntryPath(rawRel) {
  const normalized = String(rawRel ?? "").replaceAll("\\", "/");
  if (
    !normalized ||
    normalized.startsWith("/") ||
    path.isAbsolute(normalized)
  ) {
    throw new Error(`Unsafe entry file path "${rawRel}".`);
  }
  const matchedPrefix = CONTENT_PREFIXES.find((prefix) =>
    normalized.startsWith(prefix),
  );
  if (!matchedPrefix) {
    throw new Error(
      `Unsafe entry file path "${rawRel}" (must be inside sites/spheres/src/content/).`,
    );
  }
  const contentRel = normalized.slice(matchedPrefix.length);
  const segments = contentRel.split("/");
  if (
    segments.length < 2 ||
    segments.some((seg) => !SAFE_SEGMENT_RE.test(seg) || seg.includes(".."))
  ) {
    throw new Error(`Unsafe entry file path "${rawRel}".`);
  }
  if (!contentRel.endsWith(".md")) {
    throw new Error(
      `Unsafe entry file path "${rawRel}" (only .md files may be promoted).`,
    );
  }
  return { contentRel, gitPath: normalized };
}

function parseMarkdownFrontmatter(content, gitPath) {
  const match = String(content ?? "").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    throw new Error(`Promoted entry "${gitPath}" is missing YAML frontmatter.`);
  }
  const parsed = parseYaml(match[1]);
  if (!isPlainObject(parsed)) {
    throw new Error(
      `Promoted entry "${gitPath}" has invalid YAML frontmatter.`,
    );
  }
  return parsed;
}

function assertValidFrontmatterFields(fm, gitPath) {
  const fileSlug = path.basename(gitPath, ".md");
  if (typeof fm.id !== "string" || !KEBAB_ID_RE.test(fm.id)) {
    throw new Error(
      `Promoted entry "${gitPath}" has invalid frontmatter id "${String(fm.id)}".`,
    );
  }
  if (fm.id !== fileSlug) {
    throw new Error(
      `Promoted entry "${gitPath}" frontmatter id "${fm.id}" does not match filename "${fileSlug}.md".`,
    );
  }
  if (fm.system !== undefined) {
    throw new Error(
      `Promoted entry "${gitPath}" violates V26 by defining frontmatter.system.`,
    );
  }
  const isTag = gitPath.includes("/tags/");
  const displayName = isTag ? (fm.label ?? fm.name) : fm.name;
  if (typeof displayName !== "string" || !displayName.trim()) {
    throw new Error(
      `Promoted entry "${gitPath}" is missing a non-empty name/label.`,
    );
  }
}

/** Validate frontmatter schema and content security before promoting a `.md` file. */
export function validatePromotedMarkdown(content, gitPath) {
  const fm = parseMarkdownFrontmatter(content, gitPath);
  assertValidFrontmatterFields(fm, gitPath);
  const violations = findContentSecurityViolations(content, gitPath);
  if (violations.length > 0) {
    const names = violations.map((v) => v.name).join(", ");
    throw new Error(
      `Security validation failed for promoted file "${gitPath}": ${names}.`,
    );
  }
}

function isHttpsUrl(rawUrl) {
  try {
    return new URL(rawUrl).protocol === "https:";
  } catch {
    return false;
  }
}

/** Validate `_book.yaml` metadata and security before copying during promotion. */
export function validatePromotedBookYaml(rawYaml, gitBookPath) {
  const violations = findContentSecurityViolations(rawYaml, gitBookPath);
  if (violations.length > 0) {
    const names = violations.map((v) => v.name).join(", ");
    throw new Error(
      `Security validation failed for promoted "${gitBookPath}": ${names}.`,
    );
  }
  const parsed = parseYaml(rawYaml);
  if (!isPlainObject(parsed)) {
    throw new Error(`Invalid YAML object in promoted "${gitBookPath}".`);
  }
  if (typeof parsed.title !== "string" || !parsed.title.trim()) {
    throw new Error(`Promoted "${gitBookPath}" is missing a valid title.`);
  }
  if (typeof parsed.publisher !== "string" || !parsed.publisher.trim()) {
    throw new Error(`Promoted "${gitBookPath}" is missing a valid publisher.`);
  }
  if (
    parsed.buyUrl !== undefined &&
    String(parsed.buyUrl).trim() !== "" &&
    !isHttpsUrl(String(parsed.buyUrl).trim())
  ) {
    throw new Error(
      `Promoted "${gitBookPath}" has non-HTTPS buyUrl "${String(parsed.buyUrl)}".`,
    );
  }
}

/** Reject hidden comments, invisible Unicode, or oversized review notes. */
export function assertCleanReviewNotes(notes) {
  if (typeof notes !== "string") {
    throw new Error("Review notes must be a string.");
  }
  if (notes.length > MAX_REVIEW_NOTES_LEN) {
    throw new Error(
      `Review notes exceed ${MAX_REVIEW_NOTES_LEN} character limit.`,
    );
  }
  const violations = findContentSecurityViolations(notes, "review-notes");
  if (violations.length > 0) {
    const names = violations.map((v) => v.name).join(", ");
    throw new Error(`Review notes failed security validation: ${names}.`);
  }
  return notes.trim();
}

function assertAllowedVerdictKeys(parsed) {
  const unknown = Object.keys(parsed).filter(
    (k) => !ALLOWED_VERDICT_KEYS.has(k),
  );
  if (unknown.length > 0) {
    throw new Error(
      `Verification verdict contains unexpected key(s): ${unknown.join(", ")}.`,
    );
  }
}

function parseOptionalSlug(rawSlug) {
  if (rawSlug === undefined) return null;
  if (
    typeof rawSlug !== "string" ||
    !SAFE_SLUG_RE.test(rawSlug) ||
    rawSlug.includes("..")
  ) {
    throw new Error(`Invalid verification verdict slug "${String(rawSlug)}".`);
  }
  return rawSlug;
}

function parseOptionalArchiveSha(rawSha) {
  if (rawSha === undefined) return null;
  if (typeof rawSha !== "string" || !SAFE_SHA_RE.test(rawSha)) {
    throw new Error(
      `Invalid verification verdict archiveSha "${String(rawSha)}".`,
    );
  }
  return rawSha;
}

/**
 * Parse and strictly validate structured JSON output from an isolated,
 * read-only, toolless LLM verifier: `{ verdict, notes, slug?, archiveSha? }`.
 */
export function parseVerificationVerdict(raw) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!isPlainObject(parsed)) {
    throw new Error("Verification verdict must be a JSON object.");
  }
  assertAllowedVerdictKeys(parsed);
  if (!VALID_VERDICTS.has(parsed.verdict)) {
    throw new Error(
      `Invalid verification verdict "${String(parsed.verdict)}". Expected "validated" or "needs-review".`,
    );
  }
  const notes = assertCleanReviewNotes(parsed.notes);
  if (parsed.verdict === "needs-review" && !notes) {
    throw new Error(
      'Verification verdict "needs-review" requires non-empty notes.',
    );
  }
  return {
    slug: parseOptionalSlug(parsed.slug),
    archiveSha: parseOptionalArchiveSha(parsed.archiveSha),
    verdict: parsed.verdict,
    notes,
  };
}
