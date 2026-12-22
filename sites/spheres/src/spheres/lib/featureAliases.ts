import type { FeatureAliasMap } from "@spheres-wiki/pf1e/lib/classAttachments";

/** Base class features renamed between editions of the same Spheres class. */
export const SPHERES_CROSS_EDITION_FEATURE_ALIASES: FeatureAliasMap = {
  "hedgewitch-paths": ["hedgewitch-traditions"],
  "hedgewitch-traditions": ["hedgewitch-paths"],
  "hedgewitch-weapon-and-armor-proficiency": [
    "hedgewitch-weapon-and-armor-training",
  ],
  "hedgewitch-weapon-and-armor-training": [
    "hedgewitch-weapon-and-armor-proficiency",
  ],
  "symbiat-danger-sense-ex": ["symbiat-trapsense-ex"],
  "symbiat-trapsense-ex": ["symbiat-danger-sense-ex"],
};
