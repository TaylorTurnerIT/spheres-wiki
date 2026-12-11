// Tag integrity rules shared by scripts/validate.mjs and unit tests.
// Every function returns an array of error strings. An empty array means valid.

// Author, publisher, and citation labels must never become content tags.
export const BANNED_TAG_IDS = new Set([
  "sm",
  "3pp",
  "apoc",
  "drs",
  "usop",
  "sop",
  "som",
  "sog",
]);

// PF1e ability-type descriptors. They belong on Guile talents and class traits.
export const ABILITY_TYPE_TAGS = new Set([
  "extraordinary",
  "supernatural",
  "spell-like",
]);

// Tags that only describe feats, not Power talents.
export const FEAT_ONLY_TAGS = new Set([
  "combat",
  "mythic",
  "general",
  "champion",
  "practitioner",
  "operative",
  "metamagic",
  "item-creation",
  "teamwork",
  "racial",
  "drawback",
]);

const BUILT_IN_BOOK = "__built-in__";
const LABEL_BAD_CHARS = /[—[\]]/;

function isPowerTalent(entryType, effectiveSystem) {
  return entryType === "talent" && effectiveSystem === "power";
}

function powerTalentTagError(tag, relPath) {
  if (ABILITY_TYPE_TAGS.has(tag)) {
    return `Invalid tag "${tag}" in ${relPath} — ability-type tags do not belong on Power talents.`;
  }
  if (FEAT_ONLY_TAGS.has(tag)) {
    return `Invalid tag "${tag}" in ${relPath} — feat-only tags do not belong on Power talents.`;
  }
  return null;
}

function bannedTagError(tag, relPath) {
  if (!BANNED_TAG_IDS.has(tag)) return null;
  return `Banned tag "${tag}" in ${relPath} — author, publisher, and citation labels are not content tags.`;
}

function tagIdErrors(id, relPath) {
  const errors = [];
  const banned = bannedTagError(id, relPath);
  if (banned) errors.push(banned);
  if (id.startsWith("-") || id.endsWith("-")) {
    errors.push(
      `Invalid tag id "${id}" in ${relPath} — tag ids must not start or end with a hyphen.`,
    );
  }
  return errors;
}

function tagLabelErrors(label, relPath) {
  if (typeof label !== "string") return [];
  const errors = [];
  if (LABEL_BAD_CHARS.test(label)) {
    errors.push(
      `Invalid tag label "${label}" in ${relPath} — labels must not contain em-dashes or brackets.`,
    );
  }
  if (label.trimEnd().endsWith("-")) {
    errors.push(
      `Invalid tag label "${label}" in ${relPath} — labels must not end with a hyphen.`,
    );
  }
  return errors;
}

export function validateTagDefinition({ id, label, relPath }) {
  return [
    ...tagIdErrors(typeof id === "string" ? id : "", relPath),
    ...tagLabelErrors(label, relPath),
  ];
}

export function validateEntryTags({
  entryType,
  effectiveSystem,
  tags,
  relPath,
}) {
  if (!Array.isArray(tags)) return [];
  const powerTalent = isPowerTalent(entryType, effectiveSystem);
  const errors = [];
  for (const tag of tags) {
    if (typeof tag !== "string") continue;
    const error =
      bannedTagError(tag, relPath) ??
      (powerTalent ? powerTalentTagError(tag, relPath) : null);
    if (error) errors.push(error);
  }
  return errors;
}

export function validateUnusedTags(definedTagMeta, referencedTags) {
  const errors = [];
  for (const [id, meta] of definedTagMeta) {
    if (meta.bookSlug === BUILT_IN_BOOK) continue;
    if (referencedTags.has(id)) continue;
    errors.push(
      `Unused tag "${id}" defined in ${meta.relPath} — no entry references it. Delete the definition or apply the tag.`,
    );
  }
  return errors;
}
