interface ChangelogEntry {
  readonly date: string;
  readonly title: string;
  readonly summary: string;
  readonly links?: readonly { readonly label: string; readonly href: string }[];
}

export const CHANGELOG_ENTRIES: readonly ChangelogEntry[] = [
  {
    date: "2026-12-20",
    title: "Akashic Mysteries Partner Wiki Scaffold",
    summary:
      "Launched the Akashic Mysteries site shell on @spheres-wiki/core and @spheres-wiki/pf1e with the Loom of the Akashic Record hero, 16-slot Chakra quick-index, 4-pillar semantic color taxonomy, 10 WCAG AA/AAA light and dark themes, and @spheres: cross-wiki link support.",
    links: [
      { label: "Veils & Chakras", href: "/veils/" },
      { label: "Classes & Paths", href: "/classes/" },
      { label: "Veilweaving Rules", href: "/rules/" },
    ],
  },
];
