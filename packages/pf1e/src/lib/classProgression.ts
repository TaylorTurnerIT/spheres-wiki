import { ordinal } from "@spheres-wiki/core/lib/levelLabel";
import type {
  ClassTableData,
  Pf1eClassEntry,
  Pf1eClassFeatureEntry,
} from "../types";

export const VALID_BAB_PROGRESSIONS: ReadonlySet<string> = new Set([
  "full",
  "3/4",
  "half",
]);

export const VALID_SAVE_PROGRESSIONS: ReadonlySet<string> = new Set([
  "good",
  "poor",
]);

export function isPrestigeClass(
  cls: Pick<Pf1eClassEntry, "isPrestige" | "tags">,
): boolean {
  return Boolean(cls.isPrestige || cls.tags?.includes("prestige"));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

function isStringRecord(value: unknown): value is Record<number, string> {
  return (
    isPlainObject(value) &&
    Object.values(value).every((item) => typeof item === "string")
  );
}

function isStringArrayRecord(
  value: unknown,
): value is Record<number, string[]> {
  return isPlainObject(value) && Object.values(value).every(isStringArray);
}

function normalizeClassTableData(value: unknown): ClassTableData | null {
  if (!isPlainObject(value)) return null;
  if (
    !isStringArray(value.extraHeaders) ||
    !isStringRecord(value.specialSource) ||
    !isStringArrayRecord(value.extraRowData)
  ) {
    return null;
  }
  const customSaveHeaders = value.customSaveHeaders;
  const customSaveRows = value.customSaveRows;
  if (customSaveHeaders !== undefined && !isStringArray(customSaveHeaders)) {
    return null;
  }
  if (customSaveRows !== undefined && !isStringArrayRecord(customSaveRows)) {
    return null;
  }
  return {
    extraHeaders: value.extraHeaders,
    specialSource: value.specialSource,
    extraRowData: value.extraRowData,
    ...(customSaveHeaders !== undefined ? { customSaveHeaders } : {}),
    ...(customSaveRows !== undefined ? { customSaveRows } : {}),
  };
}

export function computeBAB(level: number, progression: string): number {
  switch (progression) {
    case "full":
      return level;
    case "3/4":
      return Math.floor(level * 0.75);
    case "half":
      return Math.floor(level * 0.5);
    default:
      return Math.floor(level * 0.75);
  }
}

export function computeSave(
  level: number,
  progression: string,
  isPrestige = false,
): number {
  if (isPrestige) {
    return progression === "good"
      ? Math.floor((level + 1) / 2)
      : Math.floor((level + 1) / 3);
  }
  switch (progression) {
    case "good":
      return 2 + Math.floor(level / 2);
    case "poor":
      return Math.floor(level / 3);
    default:
      return Math.floor(level / 3);
  }
}

export function formatBAB(bab: number): string {
  const attacks: string[] = [];
  let value = bab;
  while (value > 0 && attacks.length < 4) {
    attacks.push(`+${value}`);
    value -= 5;
  }
  return attacks.length > 0 ? attacks.join("/") : "+0";
}

export function formatSave(value: number): string {
  return `+${value}`;
}

export function levelOrdinal(level: number): string {
  return `${level}${ordinal(level)}`;
}

/** Parse and validate `classTable` from either a JSON string (including double-encoded) or an already-parsed object. */
export function parseClassTable(
  raw: ClassTableData | string | undefined,
): ClassTableData | null {
  if (!raw) return null;
  if (typeof raw !== "string") {
    return normalizeClassTableData(raw);
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    const decoded: unknown =
      typeof parsed === "string" ? JSON.parse(parsed) : parsed;
    return normalizeClassTableData(decoded);
  } catch {
    return null;
  }
}

export function buildFeaturesByLevel(
  features: Pf1eClassFeatureEntry[],
): Record<number, { name: string; id: string }[]> {
  const byLevel: Record<number, { name: string; id: string }[]> = {};
  for (const feature of features) {
    const levels = Array.isArray(feature.level)
      ? feature.level
      : [feature.level];
    for (const level of levels) {
      (byLevel[level] ??= []).push({ name: feature.name, id: feature.id });
    }
  }
  return byLevel;
}
