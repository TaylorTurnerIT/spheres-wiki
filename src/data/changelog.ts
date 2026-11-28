/**
 * Curated changelog for `/recent-changes/` and the site announcement banner (#49).
 * Add new entries at the top of `CHANGELOG_ENTRIES` when shipping notable content
 * additions or rules corrections. `LATEST_ANNOUNCEMENT` derives from the top entry
 * so the announcement banner and `/recent-changes/` stay synchronized.
 */
export interface ChangelogLink {
  label: string;
  href: string;
}

export interface ChangelogEntry {
  date: string;
  title: string;
  summary: string;
  bannerText?: string;
  links: ChangelogLink[];
}

export const CHANGELOG_ENTRIES: readonly ChangelogEntry[] = [
  {
    date: "2026-11-27",
    title:
      "Full 64-Sphere Parity (Bear & Technomancy), 13 Core Classes, Guides & Content Filtering",
    bannerText:
      "Added Bear & Technomancy spheres (64/64 sphere parity), 13 Might/Guile/Champions core classes, getting-started guides, and live content preference filtering",
    summary:
      "Added the Bear sphere (28 talents) and Technomancy sphere (34 talents), 24 missing Spheres of Power talents, and 16 Power sphere feats to reach full 64-sphere Wikidot parity. Imported all 13 Might, Guile, and Champions core classes with 193 class features, published 9 Might/Guile/Champions getting-started guides and tradition pages, and wired saved content preferences across search, feats, tags, and sphere listings.",
    links: [
      { label: "Bear Sphere", href: "/power/bear/" },
      { label: "Technomancy Sphere", href: "/power/technomancy/" },
      { label: "Spheres of Might", href: "/might/" },
      { label: "Champions of the Spheres", href: "/champions/" },
      { label: "Content Preferences", href: "/preferences/" },
    ],
  },
  {
    date: "2026-11-27",
    title:
      "Baron's Imposing Mausoleum & Diamond Spheres: Erudition & Esoterica",
    bannerText:
      "Added 51 Guile & Might talents (Baron's Imposing Mausoleum, Diamond Spheres: Erudition & Esoterica) · Restored Sniper/Scoundrel/Faction/Incanter rules",
    summary:
      "Added 28 Spheres of Guile talents and 23 Spheres of Might talents from Baron's Imposing Mausoleum and Diamond Spheres: Erudition & Esoterica, plus the Mutagen tag, Survivalism Dredge/Harvest packages, Leadership Troop Subtype appendix, and Warleader's Dispiriting Roar.",
    links: [
      { label: "Spheres of Guile", href: "/guile/" },
      { label: "Spheres of Might", href: "/might/" },
      { label: "Investigation Sphere", href: "/guile/investigation/" },
      { label: "Alchemy Sphere", href: "/might/alchemy/" },
    ],
  },
  {
    date: "2026-11-27",
    title:
      "Power Non-Talent Cleanup, Incanter Specializations & Core Rule Restorations",
    summary:
      "Reclassified 64 non-talent prose entries and companion archetypes out of Spheres of Power talent listings (#41), removed the duplicate Fallen Fey Seasons talent (#22), split all 25 Incanter sphere specializations plus 3 sub-specializations into standalone traits, and restored Resource Budgets (Faction), Deadly Shot (Sniper), Swift Hands and Marked Target (Scoundrel), Forge Charm footnote 1, and Table: Structure (Warp).",
    links: [
      { label: "Incanter Class", href: "/power/classes/incanter/" },
      { label: "Conjuration Sphere", href: "/power/conjuration/" },
      { label: "Sniper Sphere", href: "/might/sniper/" },
      { label: "Scoundrel Sphere", href: "/might/scoundrel/" },
      { label: "Faction Sphere", href: "/guile/faction/" },
    ],
  },
  {
    date: "2026-11-27",
    title: "Cross-System Markdown Formatting & Validator Hardening",
    summary:
      "Audited all 6,098 Power, Might, and Guile entries for Wikidot conversion residue, broken tables, raw HTML wrappers, and typos; fixed over 250 content files and added 14 permanent body-markup validator rules.",
    links: [
      { label: "Spheres of Power", href: "/power/" },
      { label: "Casting Traditions", href: "/power/casting-traditions/" },
      { label: "Feats Directory", href: "/feats/" },
    ],
  },
  {
    date: "2026-10-03",
    title: "Production Readiness, Themes & Navigation Polish",
    summary:
      "Added Light, Dark Parchment, and Dark Night themes, responsive sidebar accessibility, tag-intersection pagination, client error recovery, and base-path-aware 404 handling.",
    links: [
      { label: "Search", href: "/search/" },
      { label: "Tags Directory", href: "/tags/" },
      { label: "Preferences", href: "/preferences/" },
    ],
  },
] as const;

export const LATEST_ANNOUNCEMENT: string | null =
  CHANGELOG_ENTRIES[0]?.bannerText ?? CHANGELOG_ENTRIES[0]?.title ?? null;
