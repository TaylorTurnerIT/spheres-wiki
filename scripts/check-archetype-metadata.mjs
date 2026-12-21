#!/usr/bin/env node
/**
 * Build-blocking validator for archetype and archetype-feature metadata:
 * referential integrity, system boundaries, claim hygiene, and classOverrides.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CLASS_OVERRIDE_LABELS } from "@spheres-wiki/pf1e/lib/archetypeSwap.ts";
import { resolveClassAttachments } from "@spheres-wiki/pf1e/lib/classAttachments.ts";
import {
  VALID_BAB_PROGRESSIONS,
  VALID_SAVE_PROGRESSIONS,
} from "@spheres-wiki/pf1e/lib/classProgression.ts";
import { ACF_ARCHETYPE_SUFFIX } from "@spheres-wiki/pf1e/lib/pf1eEntryHelpers.ts";
import { parse as parseYaml } from "yaml";
import { buildSpheresEntryStore } from "../sites/spheres/src/spheres/entryStore.ts";
import { normalizeEntryData } from "../sites/spheres/src/spheres/lib/entryNormalization.ts";
import { SPHERES_CROSS_EDITION_FEATURE_ALIASES } from "../sites/spheres/src/spheres/lib/featureAliases.ts";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const contentRoot = path.resolve(scriptDir, "../sites/spheres/src/content");

const VALID_OVERRIDE_KEYS = new Set(Object.keys(CLASS_OVERRIDE_LABELS));

const MALFORMED_PF1E_SLUG_RE =
  /^pf1e-(?:(?:\d+(?:st|nd|rd|th)?(?:-levels?)?|second(?:-level)?|i|ii|iii|iv|v|vi|vii|viii|ix|x|and|or|one|both|either|bonus|abilities|weapons|feats)$|.*(?:normally|counts-as|but-otherwise|treated-as|selected-multiple|granted-by|granted-at|gained-at|selected-for|including-|optionally-|any-one|both-|either-|instances?-|or-\d|sensedanger|sense-danger-sense|maguss|antipaladin-paladins|furry-of-blows|arcane-weaponeers|saturators-|eschew-materials-.*feat|scribe-scroll-bonus-feat|judgement))/;

function readEntryFrontmatter(filePath, relFile, slug) {
  const text = fs.readFileSync(filePath, "utf8");
  const parts = text.split(/^---\r?$/m);
  if (parts.length < 3) return null;
  const entry = {
    ...normalizeEntryData(parseYaml(parts[1]) ?? {}, relFile),
    sourceBook: slug,
  };
  return { entry, body: parts.slice(2).join("---") };
}

function loadBookEntries(slug, bodyByKey) {
  const bookDir = path.join(contentRoot, slug);
  const files = fs.globSync(
    "*/{classes,class-features,archetypes,archetype-features}/**/*.md",
    { cwd: bookDir },
  );
  const entries = [];
  for (const file of files.sort()) {
    const parsed = readEntryFrontmatter(path.join(bookDir, file), file, slug);
    if (!parsed) continue;
    entries.push(parsed.entry);
    if (parsed.entry.type === "archetype-feature") {
      bodyByKey.set(
        `${slug}:${parsed.entry.system}:${parsed.entry.id}`,
        parsed.body,
      );
    }
  }
  return entries;
}

function loadCorpus() {
  const bookMetaMap = new Map();
  const bodyByKey = new Map();
  const books = [];
  for (const slug of fs.readdirSync(contentRoot).sort()) {
    const bookFile = path.join(contentRoot, slug, "_book.yaml");
    if (!fs.existsSync(bookFile)) continue;
    const meta = parseYaml(fs.readFileSync(bookFile, "utf8"));
    bookMetaMap.set(slug, { slug, ...meta });
    books.push({
      ...meta,
      slug,
      sourceBookTitle: meta.title,
      entries: loadBookEntries(slug, bodyByKey),
    });
  }
  const store = buildSpheresEntryStore(books);
  const maps = {
    archetypeMap: store.of("archetype"),
    archetypeFeatureMap: store.of("archetype-feature"),
    classMap: store.of("class"),
    classFeatureMap: store.of("class-feature"),
  };
  return { bookMetaMap, bodyByKey, maps };
}

function allTargetsOf(feature) {
  return [
    ...(feature.replaces ?? []),
    ...(feature.alters ?? []),
    ...(feature.nonExclusiveTargets ?? []),
  ];
}

function checkOverlap(label, replaces, alters, errors) {
  const replaceSet = new Set(replaces);
  for (const id of alters) {
    if (replaceSet.has(id)) {
      errors.push(
        `${label}: target "${id}" listed in both replaces and alters`,
      );
    }
  }
}

function findUnclaimedTargets(nonExclusive, claimed) {
  return nonExclusive.filter((id) => !claimed.has(id));
}

function reportUnclaimedTargets(label, nonExclusive, claimed, errors) {
  for (const id of findUnclaimedTargets(nonExclusive, claimed)) {
    errors.push(
      `${label}: nonExclusiveTargets entry "${id}" is not in replaces or alters`,
    );
  }
}

function checkNonExclusive(label, feature, claimed, errors) {
  const nonExclusive = feature.nonExclusiveTargets;
  if (!Array.isArray(nonExclusive) || nonExclusive.length === 0) return;
  reportUnclaimedTargets(label, nonExclusive, claimed, errors);
  if (feature.mutuallyExclusive === false) {
    errors.push(
      `${label}: cannot combine nonExclusiveTargets with mutuallyExclusive: false`,
    );
  }
}

const OVERRIDE_VALUE_SETS = {
  babProgression: VALID_BAB_PROGRESSIONS,
  fortSaveProgression: VALID_SAVE_PROGRESSIONS,
  refSaveProgression: VALID_SAVE_PROGRESSIONS,
  willSaveProgression: VALID_SAVE_PROGRESSIONS,
};

function checkSingleOverride(label, key, value, errors) {
  if (!VALID_OVERRIDE_KEYS.has(key)) {
    errors.push(`${label}: unsupported classOverrides key "${key}"`);
    return;
  }
  const allowedValues = OVERRIDE_VALUE_SETS[key];
  if (allowedValues && !allowedValues.has(value)) {
    errors.push(`${label}: invalid ${key} override "${value}"`);
  }
}

function checkClassOverrides(label, overrides, errors) {
  for (const [key, value] of Object.entries(overrides ?? {})) {
    checkSingleOverride(label, key, value, errors);
  }
}

function checkPf1eTargets(label, feature, errors) {
  for (const id of allTargetsOf(feature)) {
    if (!id.startsWith("pf1e-")) {
      errors.push(
        `${label}: PF1e feature target "${id}" must start with pf1e-`,
      );
    } else if (MALFORMED_PF1E_SLUG_RE.test(id)) {
      errors.push(`${label}: malformed PF1e target slug "${id}"`);
    }
  }
}

const SUB_ABILITY_REPLACE_RULES = [
  {
    target: "striker-tension",
    pattern: /\breplaces\b[^.]*\btension techniques?\b/i,
    reason:
      "replaces a tension technique; should alter striker-tension-techniques",
  },
  {
    target: "striker-tension-techniques",
    pattern: /\breplaces\b[^.]*\btension techniques?\b/i,
    reason: "replaces specific tension technique(s); should use alters",
  },
  {
    target: "envoy-influence",
    pattern: /\breplaces\b[^.]*\binfluence use\b/i,
    reason: "replaces a single influence use; should use alters",
  },
  {
    target: "bravo-incredible-stunt",
    pattern: /\breplaces\b[^.]*\bincredible stunt\b/i,
    reason: "replaces a single incredible stunt; should use alters",
  },
  {
    target: "thaumaturge-invocations",
    pattern: /\breplaces the\s+(?!invocations\b)[^.]+\binvocations\b/i,
    reason: "replaces specific invocation(s); should use alters",
  },
];

function checkSubAbilityReplaces(label, replaces, body, errors) {
  for (const rule of SUB_ABILITY_REPLACE_RULES) {
    if (replaces.includes(rule.target) && rule.pattern.test(body)) {
      errors.push(`${label}: ${rule.reason} (replaces "${rule.target}")`);
    }
  }
}

function groupClassFeatures(classFeatureMap) {
  const grouped = new Map();
  for (const cf of classFeatureMap.values()) {
    const key = `${cf.system}:${cf.className}`;
    const list = grouped.get(key) ?? [];
    list.push(cf);
    grouped.set(key, list);
  }
  return grouped;
}

function checkAttachedTarget(cls, af, id, baseIds, errors) {
  if (id.startsWith("pf1e-")) {
    errors.push(
      `${cls.system}/${cls.id} (${af.id}): sphere-class feature targets pf1e id "${id}"`,
    );
  } else if (!baseIds.has(id)) {
    errors.push(
      `${cls.system}/${cls.id} (${af.id}): unresolved target "${id}"`,
    );
  }
}

function checkSphereClass(cls, baseFeatures, sources, errors) {
  const baseIds = new Set(baseFeatures.map((f) => f.id));
  const attached = resolveClassAttachments(cls, baseFeatures, sources);
  for (const af of attached.archetypeFeatures) {
    for (const id of allTargetsOf(af)) {
      checkAttachedTarget(cls, af, id, baseIds, errors);
    }
  }
}

function checkSphereClassAttachments(maps, bookMetaMap, errors) {
  const sources = {
    classTraits: [],
    archetypes: [...maps.archetypeMap.values()],
    archetypeFeatures: [...maps.archetypeFeatureMap.values()],
    bookMetaMap,
    featureAliases: SPHERES_CROSS_EDITION_FEATURE_ALIASES,
  };
  const featuresByClass = groupClassFeatures(maps.classFeatureMap);
  for (const cls of maps.classMap.values()) {
    if (cls.system === "pf1e") continue;
    const base = featuresByClass.get(`${cls.system}:${cls.id}`) ?? [];
    checkSphereClass(cls, base, sources, errors);
  }
}

function hasClass(maps, system, classId) {
  return (
    maps.classMap.has(`${system}:${classId}`) ||
    maps.classMap.has(`pf1e:${classId}`)
  );
}

function checkAcfFeature(af, maps, errors) {
  if (!af.archetypeId.endsWith(ACF_ARCHETYPE_SUFFIX)) {
    errors.push(
      `ACF ${af.system}:${af.id}: archetypeId "${af.archetypeId}" must end with ${ACF_ARCHETYPE_SUFFIX}`,
    );
    return;
  }
  const classId = af.archetypeId.slice(0, -ACF_ARCHETYPE_SUFFIX.length);
  if (!hasClass(maps, af.system, classId)) {
    errors.push(`ACF ${af.system}:${af.id}: unknown class "${classId}"`);
  }
}

function isPf1eArchetype(arc, maps) {
  const own = maps.classMap.get(`${arc.system}:${arc.className}`);
  return !own && maps.classMap.has(`pf1e:${arc.className}`);
}

function checkRegularFeature(af, label, maps, errors) {
  const arc = maps.archetypeMap.get(`${af.system}:${af.archetypeId}`);
  if (!arc) {
    errors.push(
      `archetype-feature ${label}: unknown archetypeId "${af.archetypeId}"`,
    );
    return;
  }
  if (isPf1eArchetype(arc, maps)) {
    checkPf1eTargets(label, af, errors);
  }
}

function featureBody(af, bodyByKey) {
  const id = af.canonicalId ?? af.id;
  return bodyByKey.get(`${af.sourceBook}:${af.system}:${id}`) ?? "";
}

function checkFeature(af, maps, bodyByKey, errors) {
  const label = `${af.system}:${af.id}`;
  const replaces = af.replaces ?? [];
  const alters = af.alters ?? [];
  checkOverlap(label, replaces, alters, errors);
  checkNonExclusive(label, af, new Set([...replaces, ...alters]), errors);
  checkClassOverrides(label, af.classOverrides, errors);
  checkSubAbilityReplaces(label, replaces, featureBody(af, bodyByKey), errors);
  if (af.isAlternateClassFeature) {
    checkAcfFeature(af, maps, errors);
  } else {
    checkRegularFeature(af, label, maps, errors);
  }
}

function canonicalClass(arc) {
  return arc.canonicalClassName ?? arc.className;
}

function canonicalId(entry) {
  return entry.canonicalId ?? entry.id;
}

function matchesCompatibleCandidate(candidate, arc, partnerId) {
  if (candidate.system !== arc.system) return false;
  if (canonicalId(candidate) !== partnerId) return false;
  return canonicalClass(candidate) === canonicalClass(arc);
}

function findCompatiblePartner(arc, partnerId, maps) {
  const direct = maps.archetypeMap.get(`${arc.system}:${partnerId}`);
  if (direct) return direct;
  return [...maps.archetypeMap.values()].find((candidate) =>
    matchesCompatibleCandidate(candidate, arc, partnerId),
  );
}

function checkCompatiblePartner(arc, partnerId, maps, errors) {
  const partner = findCompatiblePartner(arc, partnerId, maps);
  if (!partner) {
    errors.push(
      `archetype ${arc.system}:${arc.id}: unknown compatibleWith archetype "${partnerId}"`,
    );
    return;
  }
  const arcClass = canonicalClass(arc);
  const partnerClass = canonicalClass(partner);
  if (partnerClass !== arcClass) {
    errors.push(
      `archetype ${arc.system}:${arc.id}: compatibleWith "${partnerId}" belongs to class "${partnerClass}", not "${arcClass}"`,
    );
  }
}

function checkCompatibleWith(arc, maps, errors) {
  for (const partnerId of arc.compatibleWith ?? []) {
    checkCompatiblePartner(arc, partnerId, maps, errors);
  }
}

function checkReferences(maps, bodyByKey, errors) {
  for (const arc of maps.archetypeMap.values()) {
    if (!hasClass(maps, arc.system, arc.className)) {
      errors.push(
        `archetype ${arc.system}:${arc.id}: unknown className "${arc.className}"`,
      );
    }
    checkCompatibleWith(arc, maps, errors);
  }
  for (const af of maps.archetypeFeatureMap.values()) {
    checkFeature(af, maps, bodyByKey, errors);
  }
}

const { bookMetaMap, bodyByKey, maps } = loadCorpus();
const errors = [];
checkReferences(maps, bodyByKey, errors);
checkSphereClassAttachments(maps, bookMetaMap, errors);

if (errors.length > 0) {
  console.error(
    `Archetype metadata check failed (${errors.length} error(s)):\n${errors
      .slice(0, 50)
      .map((e) => `  - ${e}`)
      .join("\n")}`,
  );
  process.exit(1);
}

console.log(
  `Archetype metadata check passed: ${maps.archetypeMap.size} archetypes, ${maps.archetypeFeatureMap.size} archetype features checked.`,
);
