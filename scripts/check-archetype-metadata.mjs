#!/usr/bin/env node
/**
 * Build-blocking validator for archetype and archetype-feature metadata:
 * referential integrity, system boundaries, claim hygiene, and classOverrides.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { resolveClassAttachments } from "../src/lib/classAttachments.ts";
import { normalizeEntryData } from "../src/lib/entryNormalization.ts";
import { buildResolvedMaps } from "../src/lib/resolveEntries.ts";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const contentRoot = path.resolve(scriptDir, "../src/content");

const ACF_SUFFIX = "-alternate-class-features";
const VALID_OVERRIDE_KEYS = new Set([
  "alignment",
  "hitDie",
  "startingWealth",
  "classSkills",
  "skillRanks",
  "babProgression",
  "fortSaveProgression",
  "refSaveProgression",
  "willSaveProgression",
  "savingThrows",
]);
const VALID_BAB = new Set(["full", "3/4", "half"]);
const VALID_SAVE = new Set(["good", "poor"]);

function readEntryFrontmatter(filePath, relFile, slug) {
  const text = fs.readFileSync(filePath, "utf8");
  const parts = text.split(/^---\r?$/m);
  if (parts.length < 3) return null;
  return {
    ...normalizeEntryData(parseYaml(parts[1]) ?? {}, relFile),
    sourceBook: slug,
  };
}

function loadBookEntries(slug) {
  const bookDir = path.join(contentRoot, slug);
  const files = fs.globSync(
    "*/{classes,class-features,archetypes,archetype-features}/**/*.md",
    { cwd: bookDir },
  );
  return files
    .sort()
    .map((file) => readEntryFrontmatter(path.join(bookDir, file), file, slug))
    .filter(Boolean);
}

function loadCorpus() {
  const bookMetaMap = new Map();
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
      entries: loadBookEntries(slug),
    });
  }
  return { bookMetaMap, maps: buildResolvedMaps(books) };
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
  babProgression: VALID_BAB,
  fortSaveProgression: VALID_SAVE,
  refSaveProgression: VALID_SAVE,
  willSaveProgression: VALID_SAVE,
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
  if (!af.archetypeId.endsWith(ACF_SUFFIX)) {
    errors.push(
      `ACF ${af.system}:${af.id}: archetypeId "${af.archetypeId}" must end with ${ACF_SUFFIX}`,
    );
    return;
  }
  const classId = af.archetypeId.slice(0, -ACF_SUFFIX.length);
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

function checkFeature(af, maps, errors) {
  const label = `${af.system}:${af.id}`;
  const replaces = af.replaces ?? [];
  const alters = af.alters ?? [];
  checkOverlap(label, replaces, alters, errors);
  checkNonExclusive(label, af, new Set([...replaces, ...alters]), errors);
  checkClassOverrides(label, af.classOverrides, errors);
  if (af.isAlternateClassFeature) {
    checkAcfFeature(af, maps, errors);
  } else {
    checkRegularFeature(af, label, maps, errors);
  }
}

function checkReferences(maps, errors) {
  for (const arc of maps.archetypeMap.values()) {
    if (!hasClass(maps, arc.system, arc.className)) {
      errors.push(
        `archetype ${arc.system}:${arc.id}: unknown className "${arc.className}"`,
      );
    }
  }
  for (const af of maps.archetypeFeatureMap.values()) {
    checkFeature(af, maps, errors);
  }
}

const { bookMetaMap, maps } = loadCorpus();
const errors = [];
checkReferences(maps, errors);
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
