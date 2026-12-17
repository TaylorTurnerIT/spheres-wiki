import { ordinal } from "@spheres-wiki/core/lib/levelLabel";
import type { Pf1eClassEntry, Pf1eClassFeatureEntry } from "@/pf1e/types";

export function isPrestigeClass(
  cls: Pick<Pf1eClassEntry, "isPrestige" | "tags">,
): boolean {
  return Boolean(cls.isPrestige || cls.tags?.includes("prestige"));
}

type ParsedClassTable = {
  extraHeaders: string[];
  specialSource: Record<number, string>;
  extraRowData: Record<number, string[]>;
  customSaveHeaders?: string[];
  customSaveRows?: Record<number, string[]>;
};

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

export function parseClassTable(
  raw: string | undefined,
): ParsedClassTable | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "string") return JSON.parse(parsed);
    return parsed as ParsedClassTable;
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
