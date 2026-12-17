// Ruleset-agnostic Sphere/Talent/Feat domain interfaces for portable sphere packages.
// Depends solely on `@spheres-wiki/core/contracts/entryPlugin` (zero `@/pf1e/` or `PowerEdition`).
import type {
  CoreBaseEntry,
  CoreBookMeta,
  CoreTagEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";

export type { CoreBookMeta, CoreTagEntry };

export interface SphereTalentCategory {
  readonly label: string;
  readonly tiers?: ReadonlyArray<"base" | "basic" | "advanced" | "feat">;
  readonly tags?: readonly string[];
  readonly excludeTags?: readonly string[];
}

interface SphereSectionDefinition {
  readonly label: string;
  readonly categories?: readonly SphereTalentCategory[];
}

export interface SphereEntryLike extends CoreBaseEntry {
  readonly type: "sphere";
  readonly system: string;
  readonly icon: string;
  readonly categoryDefinitions?: readonly SphereTalentCategory[];
  readonly sectionDefinitions?: readonly SphereSectionDefinition[];
}

export interface TalentEntryLike extends CoreBaseEntry {
  readonly type: "talent";
  readonly sphere: string;
  readonly canonicalSphere?: string;
  readonly dualSphere?: string;
  readonly canonicalDualSphere?: string;
  readonly system: string;
  readonly tier: "base" | "basic" | "advanced";
  readonly hasPrerequisites?: boolean;
}

export interface SphereFeatLike extends CoreBaseEntry {
  readonly type: "feat";
  readonly system: string;
  readonly sphere?: string;
  readonly canonicalSphere?: string;
  readonly category?: string;
  readonly dualSphere?: string;
  readonly canonicalDualSphere?: string;
  readonly summary?: string;
  readonly hasPrerequisites?: boolean;
}
