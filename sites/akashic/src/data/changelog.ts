interface ChangelogLink {
  readonly label: string;
  readonly href: string;
}

interface ChangelogEntry {
  readonly date: string;
  readonly title: string;
  readonly summary: string;
  readonly links: readonly ChangelogLink[];
}

export const CHANGELOG_ENTRIES: readonly ChangelogEntry[] = [
  {
    date: "2026-12-21",
    title: "Library of Metzofitz Expansion & Zodiac Constellations",
    summary:
      "Imported 509 additional OGL-verified entries from cached Library of Metzofitz snapshots (excluding Spheres-Akashic crossover books canonical on spheres.wiki): 72 Zodiac constellations, 269 veils (459 total, unlocking the Storm slot), 63 archetypes (76 total), 101 feats (174 total), and 4 classes (14 total). Added filterable Constellation directory and detail routes, rectangular TagBadge styling, and clean main-column tab border confinement.",
    links: [
      { label: "Constellations", href: "/astral/constellations/" },
      { label: "Veils & Chakras", href: "/veils/" },
      { label: "Storm Slot", href: "/veils/slot/storm/" },
      { label: "Classes", href: "/classes/" },
    ],
  },
  {
    date: "2026-12-21",
    title: "Archived Akashic Mysteries Content & Full Routes",
    summary:
      "Decomposed all 45 archived Akashic Markdown files into 190 veils, 10 classes, 13 archetypes, 73 feats, 35 Radiant Dawn maneuvers, 11 investitures, 6 magic items, and 22 rules and reference articles with live chakra body diagram counts and inline aggregate pages.",
    links: [
      { label: "Veils & Chakras", href: "/veils/" },
      { label: "Classes", href: "/classes/" },
      { label: "Radiant Dawn", href: "/feats/disciplines/radiant-dawn/" },
      { label: "Veil Sets", href: "/astral/sets/" },
    ],
  },
  {
    date: "2026-12-20",
    title: "Akashic Mysteries Partner Wiki Shell Launched",
    summary:
      "Initial launch of the akashic.spheres.wiki partner shell with 16 chakra slot routes, 8 audited light and dark themes, cross-wiki @spheres: links, and full-text search wiring.",
    links: [
      { label: "Veils & Chakras", href: "/veils/" },
      { label: "Veilweaving Rules", href: "/rules/" },
      { label: "Legal & OGL", href: "/legal/" },
    ],
  },
];

const LATEST_ANNOUNCEMENT = CHANGELOG_ENTRIES[0] ?? null;
void LATEST_ANNOUNCEMENT;
