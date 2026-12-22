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
