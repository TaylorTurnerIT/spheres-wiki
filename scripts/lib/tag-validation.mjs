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

export function validateUnusedTags(
  definedTagMeta,
  referencedTags,
  builtinBook = BUILT_IN_BOOK,
) {
  const errors = [];
  for (const [id, meta] of definedTagMeta) {
    if (meta.bookSlug === builtinBook) continue;
    if (referencedTags.has(id)) continue;
    errors.push(
      `Unused tag "${id}" defined in ${meta.relPath} — no entry references it. Delete the definition or apply the tag.`,
    );
  }
  return errors;
}

/**
 * Spheres-specific default tag rule options for `verifyTagRules`.
 *
 * @public
 */
export const SPHERES_TAG_RULE_OPTIONS = {
  bannedTagIds: BANNED_TAG_IDS,
  builtinBook: BUILT_IN_BOOK,
  restrictedRules: [
    {
      predicate: ({ entryType, effectiveSystem }) =>
        isPowerTalent(entryType, effectiveSystem),
      disallowedTags: ABILITY_TYPE_TAGS,
      reason: "ability-type tags do not belong on Power talents.",
    },
    {
      predicate: ({ entryType, effectiveSystem }) =>
        isPowerTalent(entryType, effectiveSystem),
      disallowedTags: FEAT_ONLY_TAGS,
      reason: "feat-only tags do not belong on Power talents.",
    },
  ],
};

function checkTagRuleEntry(entry, bannedTagIds, restrictedRules, errors) {
  if (!Array.isArray(entry.tags)) return;
  for (const tag of entry.tags) {
    if (typeof tag !== "string") continue;
    if (bannedTagIds.has(tag)) {
      errors.push(
        `Banned tag "${tag}" in ${entry.relPath} — author, publisher, and citation labels are not content tags.`,
      );
      continue;
    }
    for (const rule of restrictedRules) {
      if (rule.predicate(entry) && rule.disallowedTags.has(tag)) {
        errors.push(
          `Invalid tag "${tag}" in ${entry.relPath} — ${rule.reason}`,
        );
        break;
      }
    }
  }
}

function recordTagDefinition(
  entry,
  bannedTagIds,
  definedTags,
  definedTagMeta,
  errors,
) {
  const id = typeof entry.id === "string" ? entry.id : "";
  definedTags.add(id);
  definedTagMeta.set(id, {
    bookSlug: entry.bookSlug ?? "",
    relPath: entry.relPath,
  });
  if (bannedTagIds.has(id)) {
    errors.push(
      `Banned tag "${id}" in ${entry.relPath} — author, publisher, and citation labels are not content tags.`,
    );
  }
  if (id.startsWith("-") || id.endsWith("-")) {
    errors.push(
      `Invalid tag id "${id}" in ${entry.relPath} — tag ids must not start or end with a hyphen.`,
    );
  }
  errors.push(...tagLabelErrors(entry.label, entry.relPath));
}

function recordEntryTagReferences(entry, referencedTags) {
  if (!Array.isArray(entry.tags)) return;
  for (const tag of entry.tags) {
    if (typeof tag !== "string") continue;
    const list = referencedTags.get(tag) ?? [];
    list.push(entry.relPath);
    referencedTags.set(tag, list);
  }
}

/**
 * Parameterized tag integrity verifier for any site's content entries (Gate C5).
 *
 * @public
 * @param {readonly {
 *   entryType?: string;
 *   id?: string;
 *   label?: string;
 *   effectiveSystem?: string;
 *   bookSlug?: string;
 *   relPath: string;
 *   tags?: readonly string[];
 * }[]} entries
 * @param {{
 *   bannedTagIds?: ReadonlySet<string>;
 *   restrictedRules?: readonly {
 *     predicate: (entry: { entryType?: string; effectiveSystem?: string; bookSlug?: string; relPath: string }) => boolean;
 *     disallowedTags: ReadonlySet<string>;
 *     reason: string;
 *   }[];
 *   builtinBook?: string;
 *   isSyntheticTag?: (tag: string) => boolean;
 * }} [options]
 * @returns {{ passed: boolean; errors: string[]; definedTags: Set<string>; referencedTags: Map<string, string[]> }}
 */
export function verifyTagRules(entries, options = {}) {
  const bannedTagIds = options.bannedTagIds ?? new Set();
  const restrictedRules = options.restrictedRules ?? [];
  const builtinBook = options.builtinBook ?? BUILT_IN_BOOK;
  const isSyntheticTag = options.isSyntheticTag ?? (() => false);

  const errors = [];
  const definedTags = new Set();
  const definedTagMeta = new Map();
  const referencedTags = new Map();

  for (const entry of entries) {
    if (entry.entryType === "tag") {
      recordTagDefinition(
        entry,
        bannedTagIds,
        definedTags,
        definedTagMeta,
        errors,
      );
      continue;
    }
    checkTagRuleEntry(entry, bannedTagIds, restrictedRules, errors);
    recordEntryTagReferences(entry, referencedTags);
  }

  for (const [tag, files] of [...referencedTags.entries()].sort()) {
    if (definedTags.has(tag) || isSyntheticTag(tag)) continue;
    errors.push(
      `Undefined tag "${tag}" referenced in ${files.length} file(s): [${files.join(", ")}]`,
    );
  }

  errors.push(
    ...validateUnusedTags(definedTagMeta, referencedTags, builtinBook),
  );
  return {
    passed: errors.length === 0,
    errors,
    definedTags,
    referencedTags,
  };
}
