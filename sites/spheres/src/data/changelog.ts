/**
 * Curated changelog for `/recent-changes/` and the site announcement banner (#49).
 * Add new entries at the top of `CHANGELOG_ENTRIES` when shipping notable content
 * additions or rules corrections. `LATEST_ANNOUNCEMENT` derives from the top entry
 * so the announcement banner and `/recent-changes/` stay synchronized.
 */
interface ChangelogLink {
  label: string;
  href: string;
}

interface ChangelogEntry {
  date: string;
  title: string;
  summary: string;
  bannerText?: string;
  links: ChangelogLink[];
}

export const CHANGELOG_ENTRIES: readonly ChangelogEntry[] = [
  {
    date: "2026-12-20",
    title: "Distinct Author's Note and Wiki Note Callouts",
    bannerText:
      "Author's Notes and Wiki Notes now render as visually distinct callout blocks across all entries and articles",
    summary:
      "Added a dedicated callout presentation for Author's Notes (solid active-system accent rule with feather icon) and Wiki Notes (neutral dashed editorial slip with bookmark icon) so publisher clarifications stay clearly separated from third-party wiki notes across every theme. Also added a Wiki Note on Nomad Shamans linking the unreprinted Restricted Enhancement drawback from The Enhancer's Handbook.",
    links: [
      {
        label: "Primal Blast (Author's Note)",
        href: "/power/feats/nature/primal-blast/",
      },
      {
        label: "Nomad Shamans (Wiki Note)",
        href: "/power/casting-traditions/traditions/nomad-shamans/",
      },
      {
        label: "Legal & Icon Attribution",
        href: "/legal/",
      },
    ],
  },
  {
    date: "2026-12-18",
    title: "Google Search Console Disclosure in Privacy Policy",
    bannerText:
      "Updated the Privacy Policy to disclose aggregated Google Search Console reporting alongside our zero on-site tracking policy",
    summary:
      "Added a Google Search Console section to the Privacy Policy explaining that Spheres Wiki reviews aggregated, non-personally-identifiable search metrics from Google Search while running zero on-site analytics scripts, tracking pixels, or tracking cookies. Updated the About page and site spec invariants to match.",
    links: [
      {
        label: "Privacy Policy",
        href: "/privacy/",
      },
      {
        label: "About",
        href: "/about/",
      },
    ],
  },
  {
    date: "2026-12-17",
    title: "Unified Search Page with Expandable Talent Cards",
    bannerText:
      "Search now matches the index page controls and uses canonical expandable EntryCards with summaries, source books, and in-place previews",
    summary:
      "Unified the Search page header, search bar, filter row, sort controls, and active filter bar with the wiki index pages while replacing custom result rows with canonical collapsible EntryCards. Every search result now shows its source book, clickable tag badges, summary or highlighted excerpt preview, and expands in place to display the full entry rules without leaving search.",
    links: [
      {
        label: "Search",
        href: "/search/",
      },
      {
        label: "Feats Index",
        href: "/feats/",
      },
    ],
  },
  {
    date: "2026-12-17",
    title:
      "Custom Medallions for Bear, Technomancy, Veilweaving, Pilot, Tinker & Occultism",
    bannerText:
      "Added custom sphere medallions for Bear, Technomancy, Veilweaving, Pilot, Tinker, and Occultism",
    summary:
      "Replaced the remaining six placeholder vector sphere icons with bespoke circular medallion artwork for Bear, Technomancy, Veilweaving, Pilot, Tinker, and Occultism across system index pages, search results, and sphere headers.",
    links: [
      { label: "Bear", href: "/power/bear/" },
      { label: "Technomancy", href: "/power/technomancy/" },
      { label: "Veilweaving", href: "/power/veilweaving/" },
      { label: "Pilot", href: "/might/pilot/" },
      { label: "Tinker", href: "/might/tinker/" },
      { label: "Occultism", href: "/guile/occultism/" },
    ],
  },
  {
    date: "2026-12-17",
    title: "Complete Audited Summaries Across All Wiki Entries",
    bannerText:
      "Every talent, feat, archetype, casting tradition, article, and class feature now has a concise, mechanics-audited summary",
    summary:
      "Completed 100% summary and description coverage across all 19,061 player-facing entries (5,489 talents, 3,994 archetype features, 2,105 feats, 2,048 class traits, 1,421 reference articles, 1,196 magic items, 1,013 class features, 751 archetypes, 414 drawbacks, 271 tags, 149 casting traditions, 93 spheres, 78 Spheres classes, and 39 boons), audited existing feat summaries for truncated or inaccurate entries, and wired explicit frontmatter summaries ahead of automatic body extraction across browse tables, sphere pages, and detail pages.",
    links: [
      {
        label: "Feats Index",
        href: "/feats/",
      },
      {
        label: "Archetypes Index",
        href: "/archetypes/",
      },
      {
        label: "All Pages",
        href: "/pages/",
      },
      {
        label: "Casting Traditions",
        href: "/power/casting-traditions/",
      },
    ],
  },
  {
    date: "2026-12-16",
    title: "Local Recent & Pinned Quick-Jump Bar and Quick-Search History",
    bannerText:
      "Jump straight back to recent and pinned spheres, classes, and talents below search or via / and Cmd+K",
    summary:
      "Added a local-only Quick-Jump bar below the Home and Search bars showing your top 2–6 pinned and recently visited pages based on screen width, plus an empty-query Pinned & Recent list inside Quick-Search (opened with click, /, or Cmd+K) with pin/unpin toggles, Clear control, and full keyboard navigation. All history stays in browser localStorage with zero tracking.",
    links: [
      { label: "Home Search", href: "/" },
      { label: "Full Search", href: "/search/" },
      { label: "Privacy Policy", href: "/privacy/" },
    ],
  },
  {
    date: "2026-12-16",
    title: "Neutral Publisher Browsing, 6 Core Books & Reading Scale Controls",
    bannerText:
      "Updated Preferences with reading scale reset and neutral publisher filters, and grouped Store books directly by publisher",
    summary:
      "Removed Official/Third-Party publisher tier headers from the Store in favor of direct neutral publisher sections alongside all six Core Books (including Spheres of Origin and Legends of the Spheres). Updated Preferences reading text and entry-card scaling (85%–125%) with a dedicated 100% reset control, scaled tags and section headings, and cross-subdomain cookie sync.",
    links: [
      {
        label: "Preferences",
        href: "/preferences/",
      },
      {
        label: "Store",
        href: "/store/",
      },
    ],
  },
  {
    date: "2026-12-15",
    title: "Shareable Custom Casting Tradition Links & Preview",
    bannerText:
      "Share custom Casting Traditions with a compact link so players can preview, save, edit, or export them",
    summary:
      "Added compact, reversible shareable links for custom Casting Traditions built in the Casting Tradition Builder, plus optional GM notes. Opening a shared link displays a dedicated preview page with summary stats, linked drawback and boon rules, one-click Save to My Traditions, Open in Builder, and Markdown or JSON export — kept entirely client-side inside the URL fragment.",
    links: [
      {
        label: "Casting Tradition Builder",
        href: "/power/casting-traditions/#builder",
      },
      {
        label: "Shared Tradition Preview",
        href: "/power/casting-traditions/share/",
      },
    ],
  },
  {
    date: "2026-12-15",
    title: "Standalone Shareable Pages for Casting Traditions & Class Features",
    bannerText:
      "Every Casting Tradition drawback, boon, tradition, class feature, and archetype feature now has its own shareable detail page",
    summary:
      "Added 5,609 standalone detail pages so individual abilities can be shared directly without linking to whole category or class pages: 602 Casting Traditions entries (414 drawbacks, 149 traditions, 39 boons — indexed in search) plus 5,007 class features, archetype features, and alternate class features (linked from class and archetype pages and excluded from search clutter).",
    links: [
      {
        label: "Draining Casting",
        href: "/power/casting-traditions/drawbacks/draining-casting/",
      },
      {
        label: "Easy Focus",
        href: "/power/casting-traditions/boons/easy-focus/",
      },
      {
        label: "Traditional Magic",
        href: "/power/casting-traditions/traditions/traditional-magic/",
      },
      {
        label: "Bestial Trait (Shifter)",
        href: "/power/classes/shifter/features/shifter-bestial-trait/",
      },
      {
        label: "Combat Training (Martial Elementalist)",
        href: "/power/classes/elementalist/martial-elementalist/martial-elementalist-combat-training/",
      },
      {
        label: "Skilled Tinkerer (Blacksmith ACF)",
        href: "/might/classes/blacksmith/alternate-class-features/skilled-tinkerer/",
      },
    ],
  },
  {
    date: "2026-12-14",
    title: "Wikidot Parity Burndown: Missing Entries & Rules Fixes",
    bannerText:
      "Achieved 100% Wikidot Spheres coverage: restored 6 carrier archetypes, 3 Braggart archetypes, 10 feats, 5 class magic items, and Purring rules",
    summary:
      "Reached 100% coverage across all 1,234 in-scope Wikidot archive pages (0 missing, 0 partial) by adding Oneiric Assault, Cecaelia, Wraith Appendix, the 6 Kineticist/Akashic carrier archetypes, 8 Braggart combat feats and 3 Braggart archetypes (Cheer Sergeant, Foreboding Renegade, Unyielding Contender), 2 Barista feats, 5 Savant/Warden magic items, full Purring Feats rules, Guile Skill Leverage tables, Associated Feats, Author's Notes, and feat-category tag rules.",
    links: [
      {
        label: "Oneiric Assault",
        href: "/power/feats/general/oneiric-assault/",
      },
      { label: "Cecaelia", href: "/power/articles/cecaelia/" },
      { label: "Scion Archetype", href: "/power/classes/kineticist/scion/" },
      { label: "Sipahi Archetype", href: "/might/classes/guru/sipahi/" },
      { label: "Technician Class", href: "/might/classes/technician/" },
      { label: "Courser Class", href: "/guile/classes/courser/" },
      {
        label: "Using Spheres of Guile",
        href: "/guile/articles/using-spheres-of-guile/",
      },
    ],
  },
  {
    date: "2026-12-14",
    title: "Opt-In Unverified Imports Queue",
    bannerText:
      "Added an opt-in Import Queue preview and Preferences toggle for newly synced Wikidot pages",
    summary:
      "Added the opt-in Show unverified auto-imports toggle on Preferences and the /import-queue/ preview viewer for newly synced Wikidot pages awaiting verification, along with header and in-page update indicators when enabled. Off by default with zero network requests for default visitors.",
    links: [
      { label: "Preferences", href: "/preferences/" },
      { label: "Unverified Imports", href: "/import-queue/" },
    ],
  },
  {
    date: "2026-12-14",
    title: "Wikidot Archive Backfill: 234 Pages, 9 Books & New Classes",
    bannerText:
      "Added 234 Wikidot archive pages across 9 new source books, including Braggart, Savant, Warden, Sphereshaper, and Operative guide updates",
    summary:
      "Imported 234 missing and updated Spheres pages from the Wikidot archive backfill across 9 newly cataloged source books, adding the Braggart, Savant, Warden, and Sphereshaper classes alongside expanded archetypes, feats, magic items, bestiary rules, and the full How to Build an Operative guide.",
    links: [
      { label: "Braggart Class", href: "/might/classes/braggart/" },
      { label: "Savant Class", href: "/might/classes/savant/" },
      { label: "Warden Class", href: "/power/classes/warden/" },
      {
        label: "How to Build an Operative",
        href: "/guile/articles/how-to-build-an-operative/",
      },
    ],
  },
  {
    date: "2026-12-14",
    title: "Pre-Release Hardening: Automated OGL, Tiered Store & Original FCBs",
    bannerText:
      "Polished edition by default, tiered Store publishers, Original Power FCB tables, and search/builder accessibility updates",
    summary:
      "Automated Open Game License Section 15 notices across commercial books, added Official/Third-Party publisher grouping and missing-cover fallbacks on /store/, and ported all 12 Original Spheres of Power Favored Class Bonus tables. Fixed search type filters, Casting Tradition Builder state/focus handling, touch tooltip dismissal, print layout CSS, and social preview metadata.",
    links: [
      { label: "Store", href: "/store/" },
      { label: "Legal & OGL", href: "/legal/" },
      { label: "Search", href: "/search/" },
      { label: "Casting Traditions", href: "/power/casting-traditions/" },
    ],
  },
  {
    date: "2026-12-13",
    title: "v2 System Landing Pages, Theme-Adaptive Hero & Sphere Medallions",
    bannerText:
      "New theme-adaptive homepage hero, angled book-cover system banners, Wild Magic hub, and unified browse tables",
    summary:
      "Introduced the theme-adaptive Shaded Sculpted homepage hero banner and upgraded vector system orbs (#208, #226, #228), replaced system banners with full-bleed angled book-cover collages and v2 Indexes and Rules & Subsystems panels (#210, #214, #218, #225), and grouped sphere Wild Magic tables on the Wild Magic hub (#225). Replaced placeholder sphere sprites with Game-Icons medallions and per-system fallback emblems (#205, #207, #211).",
    links: [
      { label: "Home", href: "/" },
      { label: "Spheres of Power", href: "/power/" },
      { label: "Wild Magic Hub", href: "/power/articles/wild-magic/" },
      { label: "Legal & OGL", href: "/legal/" },
    ],
  },
  {
    date: "2026-12-13",
    title: "Magic Item Statblocks, Unified Browse Tables & Site-Wide UI Polish",
    summary:
      "Formatted magic item statblocks with category auto-tags and bonus pricing tooltips (#216, #220), added entry detail summary rails (#220), and unified /pages/, /archetypes/, /prestige-classes/, and /tags/ onto shared filterable browse tables with dedicated catalog columns (#217, #236). Defaulted sphere talent cards to expanded with a persisted view preference (#206), added realtime Theme Builder updates and the Cyan Dark Night Power accent (#212, #215), and shipped UI and font-loading polish passes (#219, #221–#224, #227, #237).",
    links: [
      { label: "Magic Items Index", href: "/magic-items/" },
      { label: "Pages Directory", href: "/pages/" },
      { label: "Prestige Classes", href: "/prestige-classes/" },
      { label: "Preferences", href: "/preferences/" },
    ],
  },
  {
    date: "2026-12-13",
    title: "99.6% Live Wikidot Parity & USoP Class/Tradition Fixes",
    summary:
      "Added missing Ultimate Spheres of Power Eliciter and Hedgewitch class traits and aligned Tinker (#200), resolved Wraith, Ravener, and Casting Traditions validation drift (#203, #204), and expanded automated archive validation to 99.6% live Wikidot-sourced coverage across multi-edition siblings and sub-items (#198, #199, #201, #230, #235).",
    links: [
      { label: "Eliciter Class", href: "/power/classes/eliciter/" },
      { label: "Hedgewitch Class", href: "/power/classes/hedgewitch/" },
      { label: "Casting Traditions", href: "/power/casting-traditions/" },
    ],
  },
  {
    date: "2026-12-12",
    title: "Archetype Selector and Prerequisite Link Fixes",
    summary:
      'The archetype selector on class pages now applies every feature of an archetype, and keeps a base feature that the archetype replaces at certain levels only. The progression table and page outline now follow each selection (#191). Prerequisite lists written as "A, B, or C" now link every talent.',
    links: [
      { label: "Archetypes Index", href: "/archetypes/" },
      { label: "Tech Sphere", href: "/might/tech/" },
    ],
  },
  {
    date: "2026-12-12",
    title: "Tech Sphere (Might), Gleam of Eternity & Reliance Rules",
    summary:
      "Ported the Spheres of Might Tech sphere with 103 talents, 2 feats, 4 rules articles, and 7 descriptor tags (#182), added the 12 Gleam of Eternity archetype variants (#185), and imported the Reliance optional rules, 20 missing feats, and Versatile Channeler (#180, #195). Restored missing Wikidot source wording and parity entries across sphere pages (#184, #192, #193).",
    links: [
      { label: "Tech Sphere", href: "/might/tech/" },
      {
        label: "Projectionist (Gleam of Eternity)",
        href: "/champions/classes/voyager/arcforge-projectionist-gleam-of-eternity/",
      },
      { label: "Reliance Rules", href: "/guile/articles/reliance/" },
      {
        label: "Versatile Channeler",
        href: "/power/feats/channeling/versatile-channeler/",
      },
    ],
  },
  {
    date: "2026-12-12",
    title: "Favored Class Bonuses, Class Parity Options & Unified Tooltips",
    summary:
      "Added Favored Class Bonuses tables to class pages alongside 23 per-class FCO articles and 32 practitioner bonuses (#179, #190), ported missing class equipment, archetypes, alternate class features, and proficiency features (#186, #187, #189), split Inspired Inventor features into separate entries (#181), fixed prestige-class formatting (#178), and parsed cardinal level phrases in class progression (#197). Restored prominent home sphere logos, concise edition descriptions, and unified site tooltips (#176, #177).",
    links: [
      { label: "Archetypes Index", href: "/archetypes/" },
      { label: "Prestige Classes", href: "/prestige-classes/" },
      { label: "Home", href: "/" },
      { label: "Preferences", href: "/preferences/" },
    ],
  },
  {
    date: "2026-12-11",
    title:
      "Three-Way Power Editions (Polished, Ultimate, Original) & Full Original Conversion",
    summary:
      "Made Polished the default Spheres of Power reading mode with three-way edition switching across Power spheres, classes, archetypes, feats, casting traditions, magic items, and articles (#149, #153, #163, #171, #172). Converted the Polished Dark sphere and DRS Defiant Magic (#173), and completed Waves 3–6 of Original Spheres of Power across spheres, advanced talents, feats, traditions, classes, archetypes, and guides (#144, #146–#148, #150–#152, #154, #156–#162, #164, #171).",
    links: [
      { label: "Dark Sphere (Polished)", href: "/power/dark/" },
      { label: "Dark Sphere (Ultimate)", href: "/power/dark-usop/" },
      { label: "Dark Sphere (Original)", href: "/power/dark-sop/" },
      {
        label: "Using Spheres of Power (Original)",
        href: "/power/articles/using-spheres-of-power-sop/",
      },
      { label: "Preferences", href: "/preferences/" },
    ],
  },
  {
    date: "2026-12-11",
    title:
      "Magic Items Directory (/magic-items/), Pilot Sphere & 22 Example Builds",
    summary:
      "Launched magic items as a first-class entry type with the searchable, price-sortable /magic-items/ catalog, item detail pages, and rules-article item lists across 15 rules articles and Original Spheres of Power (#165–#167). Ported the Spheres of Might Pilot sphere (36 talents) and 22 example character builds (#174), and purged 13 invalid Power tags (#168).",
    links: [
      { label: "Magic Items Index", href: "/magic-items/" },
      { label: "Pilot Sphere", href: "/might/pilot/" },
      { label: "Pages Directory", href: "/pages/" },
      { label: "Tags Directory", href: "/tags/" },
    ],
  },
  {
    date: "2026-12-10",
    title: "21-Theme Picker, Interactive Theme Builder & Original SoP Launch",
    summary:
      "Launched the header Theme Picker dialog, expanded the built-in light and dark theme registry to 21 themes, and added the live custom Theme Builder on /preferences/ (#134, #135, #137, #138). Introduced Original Spheres of Power multi-edition support with mutually exclusive Ultimate vs. Original switching, home RefCard edition filtering, and Wave 1–2 spheres (#139–#142).",
    links: [
      { label: "Preferences & Theme Builder", href: "/preferences/" },
      { label: "Home", href: "/" },
      { label: "Spheres of Power", href: "/power/" },
    ],
  },
  {
    date: "2026-12-10",
    title:
      "Prestige Classes Index, Recent Changes RSS Feed & Navigation Polish",
    summary:
      "Added the /prestige-classes/ directory and per-system prestige sections (#124), launched the /rss.xml changelog feed and BreadcrumbList JSON-LD (#123), and redesigned /preferences/ with neutral publisher filtering and text-scale controls (#126). Updated the Store showcase to display all six core books with DriveThruRPG affiliate links (#143, #145), compacted the home Champions and Indexes layout (#130), and added mobile A–Z feat scrubbing, summary-mode sphere cards, and responsive navigation polish (#127–#129, #131, #132).",
    links: [
      { label: "Prestige Classes", href: "/prestige-classes/" },
      { label: "Recent Changes RSS", href: "/rss.xml" },
      { label: "Sourcebook Store", href: "/store/" },
      { label: "Feats Directory", href: "/feats/" },
    ],
  },
  {
    date: "2026-12-06",
    title: "Sphere & Index Page Cleanup and Data-Driven Metadata Refactor",
    bannerText:
      "Redesigned sphere pages, added the /pages/ articles & prestige classes directory, and streamlined sphere and index pages",
    summary:
      "Removed arbitrary inventory, facet, and section counts across sphere pages, /pages/, /archetypes/, /tags/, and search listings (#112). Moved class subtitles and descriptions into content frontmatter and consolidated system, publisher, and article-route metadata into shared configuration (#113).",
    links: [
      { label: "Spheres of Power", href: "/power/" },
      { label: "Pages Directory", href: "/pages/" },
      { label: "Archetypes Index", href: "/archetypes/" },
      { label: "Tags Directory", href: "/tags/" },
    ],
  },
  {
    date: "2026-12-02",
    title: "Sphere Page UI/UX Redesign",
    summary:
      "Redesigned sphere detail pages with a folio masthead, interactive search, tier, tag, and book workbench filtering, collapsible entry cards with Copy link and Copy text actions, contextual Sphere Drawbacks and Paired Spheres right-rail panels, a derived has-prerequisites tag, and responsive mobile outlines (#111).",
    links: [
      { label: "Alteration Sphere", href: "/power/alteration/" },
      { label: "Alchemy Sphere", href: "/might/alchemy/" },
      { label: "Investigation Sphere", href: "/guile/investigation/" },
    ],
  },
  {
    date: "2026-11-30",
    title: "Articles & Prestige Classes Directory (/pages/)",
    summary:
      "Added the /pages/ directory as a searchable, filterable index for Spheres articles and prestige classes across all systems, and wired it into the sidebar and footer navigation (#103).",
    links: [
      { label: "Pages Directory", href: "/pages/" },
      { label: "Bokor Prestige Class", href: "/power/classes/bokor/" },
      { label: "Search", href: "/search/" },
    ],
  },
  {
    date: "2026-11-28",
    title: "Nine-Round Content Audit & Validator Hardening",
    summary:
      "Completed nine audit rounds across the catalog to resolve Markdown, raw HTML, Wikidot residue, doubled-word typo, unbalanced-parenthesis, and prerequisite auto-linking defects (#94–#102). Repaired 7 class progression tables and misleveled features, deduplicated Guile feats, and added permanent classTable, HTML integrity, and details/summary validator guards.",
    links: [
      { label: "Spheres of Power", href: "/power/" },
      { label: "Spheres of Guile", href: "/guile/" },
      { label: "Feats Directory", href: "/feats/" },
    ],
  },
  {
    date: "2026-11-28",
    title:
      "PF1e Carrier Classes, Conversion Archetypes, Prestige Classes & Staged Sibling Collections",
    summary:
      "Ported 53 PF1e carrier classes, 29 sphere conversion archetypes, 15 Spheres prestige classes, 15 missing base classes, Renowned Warrior, and all remaining PF1e and third-party carrier archetypes (#84, #86, #91). Excluded prestige classes from base class rosters (#93) and converted 1,122 sibling-system archive pages into staged collections (#87).",
    links: [
      { label: "Archetypes Index", href: "/archetypes/" },
      { label: "Pages Directory", href: "/pages/" },
      {
        label: "Renowned Warrior",
        href: "/might/classes/renowned-warrior/",
      },
      { label: "Dissident Class", href: "/champions/classes/dissident/" },
    ],
  },
  {
    date: "2026-11-27",
    title:
      "3PP Spheres, Core Rules Articles, Wild Magic & Core Class Archetypes",
    summary:
      "Ported the 3PP Tinker, Occultism, and Veilweaving spheres, Aristeia feats, 22 Power Wild Magic tables, 39 core rules articles, 110 Power class archetypes with 492 features, and Might, Guile, and Champions core class archetypes (#79, #80, #85). Reorganized Power class features per class, fixed archive-audit tier and duplicate defects, and compiled the Wikidot archive master inventory (#81–#83).",
    links: [
      { label: "Tinker Sphere", href: "/might/tinker/" },
      { label: "Occultism Sphere", href: "/guile/occultism/" },
      { label: "Veilweaving Sphere", href: "/power/veilweaving/" },
      { label: "Wild Magic", href: "/power/articles/wild-magic/" },
      { label: "Archetypes Index", href: "/archetypes/" },
    ],
  },
  {
    date: "2026-11-27",
    title: "Traditions, Drawbacks, Boons, Oaths, 714 Class Traits & 127 Feats",
    summary:
      "Ported missing traditions, drawbacks, boons, and oaths across all four systems (#76), added 127 missing Might, Guile, and Champions feats from the Wikidot archive (#77), and imported 714 selectable class traits across Might, Guile, and Champions core classes (#78).",
    links: [
      { label: "Casting Traditions", href: "/power/casting-traditions/" },
      {
        label: "Martial Traditions",
        href: "/might/articles/martial-traditions/",
      },
      { label: "Trade Traditions", href: "/guile/articles/trade-traditions/" },
      { label: "Oaths", href: "/champions/articles/oaths/" },
      { label: "Feats Directory", href: "/feats/" },
    ],
  },
  {
    date: "2026-11-27",
    title:
      "Full 64-Sphere Parity (Bear & Technomancy), 13 Core Classes, Guides & Content Filtering",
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
  {
    date: "2026-09-18",
    title: "Homepage Redesign, Categorized Quick-Search & Dark Mode Themes",
    summary:
      "Redesigned the homepage hero and sticky header search scroll transition, added a categorized quick-search panel with parchment styling, and introduced Light, Dark Parchment, and Dark Night theme variants with header layout tokens (#31–#34). Earlier performance remediation (#25, #27, #28) bounded large feat and tag catalog pages, moved search manifests to fetched JSON, and fixed Lighthouse layout shifts and base-path checks.",
    links: [
      { label: "Home", href: "/" },
      { label: "Search", href: "/search/" },
      { label: "Tags Directory", href: "/tags/" },
    ],
  },
  {
    date: "2026-08-30",
    title: "Fallen Fey Setting Application & Wild Magic Table Restoration",
    summary:
      "Restored the missing Fallen Fey Setting Application chapter and Fallen Fey Wild Magic d100 table, and normalized 132 double-parenthesis package tags across 106 content files.",
    links: [
      {
        label: "Fallen Fey: Setting Application",
        href: "/power/articles/fallen-fey-setting-application/",
      },
      { label: "Fallen Fey Sphere", href: "/power/fallen-fey/" },
    ],
  },
  {
    date: "2026-07-07",
    title:
      "Search-First Feats Directory (/feats/) & Codebase Cohesion Refactor",
    summary:
      "Rebuilt /feats/ as a search-first browse catalog with TomSelect facet filters, debounced search, URL state sync, and 1,286 batch-injected feat summaries. Standardized named-entry cards and detail pages on shared EntryCard and EntryDetailPage primitives, unified Champions routes (#11), and added the check-idioms build guard.",
    links: [
      { label: "Feats Directory", href: "/feats/" },
      { label: "Champions of the Spheres", href: "/champions/" },
      { label: "Alteration Sphere", href: "/power/alteration/" },
    ],
  },
  {
    date: "2026-06-19",
    title: "Casting Tradition Builder, Article TOC Scroll-Spy & Quality Gates",
    summary:
      "Added the interactive Casting Tradition builder with structured variant traditions, drawback and boon lists, and saved tradition persistence, alongside article Table of Contents scroll-spy, a scroll-to-top button, and the Preferences content-filtering page. Adopted Bun, Biome, Fallow, and Astro type checking in the build pipeline.",
    links: [
      { label: "Casting Traditions", href: "/power/casting-traditions/" },
      { label: "Preferences", href: "/preferences/" },
      {
        label: "Using Spheres of Power",
        href: "/power/using-spheres-of-power/",
      },
    ],
  },
  {
    date: "2026-06-12",
    title:
      "Spheres of Might & Guile Sphere Catalogs, Class Rework & @entry Auto-Linking",
    summary:
      "Imported 23 Spheres of Might spheres and all 15 Spheres of Guile spheres via deterministic Wikidot parsers, alongside unified [system] routes, reworked class progression tables and alternate class features, and DriveThruRPG sourcebook metadata. Added remarkEntryLinks for automatic @entry cross-linking across Markdown bodies.",
    links: [
      { label: "Spheres of Might", href: "/might/" },
      { label: "Spheres of Guile", href: "/guile/" },
      { label: "Athletics Sphere", href: "/might/athletics/" },
      { label: "Navigation Sphere", href: "/guile/navigation/" },
    ],
  },
  {
    date: "2026-05-30",
    title:
      "Astro 6 Upgrade, 23 Power Spheres, 20 Classes, Search & Sourcebook Store",
    summary:
      "Upgraded to Astro 6 with the Content Layer API (#2), generated all 23 Spheres of Power sphere pages (1,740 talent and feat files) and 20 classes with 282 archetypes, and added the full Search page with system, type, sphere, and tag filters. Launched Sourcebook Store carousels (#3) plus the Archetypes, Community Resources, Contact, and Privacy pages.",
    links: [
      { label: "Spheres of Power", href: "/power/" },
      { label: "Sourcebook Store", href: "/store/" },
      { label: "Archetypes Index", href: "/archetypes/" },
      { label: "Privacy Policy", href: "/privacy/" },
    ],
  },
  {
    date: "2026-05-15",
    title:
      "First-Class Tags, Dual-Sphere Support & Hierarchical Sphere Sections",
    summary:
      "Introduced first-class tag entries, priority-sorted TagBadge components with hover tooltips, /tags/ index and detail pages, and native dualSphere cross-sphere support. Added hierarchical sectionDefinitions categorization and a sticky scroll-driven Table of Contents on sphere pages.",
    links: [
      { label: "Tags Directory", href: "/tags/" },
      { label: "Alteration Sphere", href: "/power/alteration/" },
    ],
  },
  {
    date: "2026-05-12",
    title:
      "Initial Spheres Wiki Launch, Per-Book Content Engine & Pagefind Search",
    summary:
      "Initialized the Astro static wiki on 2026-04-30 with the Spheres of Power, Might, Guile, and Champions design tokens, errata patch resolution, and three-column layout. Migrated content into per-book GFM collections with /power/, /might/, and /guile/ routes, configured GitHub Pages deployment, and launched Pagefind search and the Alteration sphere.",
    links: [
      { label: "Home", href: "/" },
      { label: "About", href: "/about/" },
      { label: "Legal & OGL", href: "/legal/" },
      { label: "Spheres of Power", href: "/power/" },
    ],
  },
] as const;

export const LATEST_ANNOUNCEMENT: string | null =
  CHANGELOG_ENTRIES[0]?.bannerText ?? CHANGELOG_ENTRIES[0]?.title ?? null;
