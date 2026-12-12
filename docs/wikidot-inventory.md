# Wikidot Archive Master Inventory

This document compares all **1,864** top-level `.txt` pages in the Spheres of Power Wikidot archive against `src/content/` at the last reconciliation (**17,492** Markdown files total: **16,403** live Spheres & PF1e entries + **1,089** staged non-Spheres sibling entries).

The full machine-readable inventory with all 1,864 pages and 20,067 extracted items lives in [`docs/wikidot-inventory.json`](./wikidot-inventory.json).

## Executive Summary

| Metric | Ported | Partial | Missing | Meta / Out-of-Scope | Total |
|---|---:|---:|---:|---:|---:|
| **All archive pages** | 659 | 50 | 0 | 1,155 | **1,864** |
| **Audited shard pages (760)** | 659 | 50 | 0 | 51 | **760** |
| **Extracted Spheres items** | 19,467 | 33 | 113 | 454 | **20,067** |

### How an Item Gets Its Status

- An item is `ported` when it has its own entry, or when the words of its source block are in the files of the same page, owner, or sphere. A name match alone does not mark an item `ported` when the match is a whole page.
- `partial` means that only part of the source block is in the wiki.
- Items marked `evidence: source-text` or `evidence: structured-tradition` are checked again on each run that has the archive.
- An item with its own entry is matched by name. Its text is not compared, so see **Missing Source Paragraphs** for dropped text.

## Rollup by System and Status

| System | Ported | Partial | Missing | Meta | Out-of-Scope | Total Pages |
|---|---:|---:|---:|---:|---:|---:|
| Spheres of Power (`power`) | 290 | 14 | 0 | 1 | 0 | **305** |
| Spheres of Might (`might`) | 119 | 16 | 0 | 1 | 1 | **137** |
| Spheres of Guile (`guile`) | 66 | 9 | 0 | 0 | 1 | **76** |
| Champions of the Spheres (`champions`) | 127 | 9 | 0 | 0 | 0 | **136** |
| PF1e Carrier / Non-Sphere (`pf1e`) | 18 | 0 | 0 | 0 | 0 | **18** |
| Multi-System Spheres (`multi`) | 39 | 2 | 0 | 0 | 0 | **41** |
| Wiki Meta & Templates (`meta`) | 0 | 0 | 0 | 31 | 0 | **31** |
| Non-Spheres Sibling Systems (`out-of-scope`) | 0 | 0 | 0 | 0 | 1,120 | **1,120** |

## Rollup by Content Category

| Category | Ported | Partial | Missing | Meta | Out-of-Scope | Total |
|---|---:|---:|---:|---:|---:|---:|
| `sphere` | 58 | 17 | 0 | 0 | 0 | **75** |
| `class` | 22 | 20 | 0 | 0 | 1 | **43** |
| `class-subpage` | 2 | 0 | 0 | 0 | 1 | **3** |
| `archetype` | 391 | 3 | 0 | 0 | 0 | **394** |
| `prestige-class` | 12 | 3 | 0 | 0 | 1 | **16** |
| `feats` | 32 | 2 | 0 | 0 | 0 | **34** |
| `traditions` | 6 | 1 | 0 | 0 | 0 | **7** |
| `oaths` | 1 | 0 | 0 | 0 | 0 | **1** |
| `rules` | 40 | 3 | 0 | 0 | 1 | **44** |
| `guide` | 12 | 1 | 0 | 0 | 1 | **14** |
| `templates` | 1 | 0 | 0 | 0 | 0 | **1** |
| `items` | 23 | 0 | 0 | 0 | 0 | **23** |
| `class-options` | 27 | 0 | 0 | 0 | 0 | **27** |
| `races` | 4 | 0 | 0 | 0 | 0 | **4** |
| `fcb` | 2 | 0 | 0 | 0 | 0 | **2** |
| `bestiary` | 3 | 0 | 0 | 0 | 0 | **3** |
| `example-build` | 22 | 0 | 0 | 0 | 0 | **22** |
| `other` | 1 | 0 | 0 | 0 | 0 | **1** |
| `meta` | 0 | 0 | 0 | 33 | 0 | **33** |
| `out-of-scope` | 0 | 0 | 0 | 0 | 1,117 | **1,117** |

## Live vs. Staged Content Inventory (`src/content/`)

| System Bucket | Markdown Files | Live Search / Routes |
|---|---:|---|
| `built-in` | 32 | Live Spheres / carrier content |
| `champions` | 1,613 | Live Spheres / carrier content |
| `guile` | 1,916 | Live Spheres / carrier content |
| `might` | 2,803 | Live Spheres / carrier content |
| `neutral` | 2 | Live Spheres / carrier content |
| `pf1e` | 69 | Live Spheres / carrier content |
| `power` | 9,968 | Live Spheres / carrier content |
| **Live subtotal** | **16,403** | Indexed & routed |
| **Staged sibling systems (9 archives)** | **1,089** | Staged only — parked under `#170` (SPEC V92/V94) |
| **Total `src/content/` Markdown files** | **17,492** | Verified by `scripts/validate.mjs` |

## Sample Character Builds (22 of 22 Ported)

All 22 Wikidot example builds are live in `src/content/spheres-of-power-wiki/{system}/articles/` and grouped under **Example Builds** on `/pages/`:

- `assassin-sample-character` (`champions`) — `src/content/spheres-of-power-wiki/champions/articles/assassin-sample-character.md`
- `the-bear-caller` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-bear-caller.md`
- `the-blaster` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-blaster.md`
- `the-classic-mage` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-classic-mage.md`
- `the-culinary-specialist` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-culinary-specialist.md`
- `the-edgewitch` (`champions`) — `src/content/spheres-of-power-wiki/champions/articles/the-edgewitch.md`
- `the-green-witch` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-green-witch.md`
- `the-ice-knight` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-ice-knight.md`
- `the-macgyver` (`champions`) — `src/content/spheres-of-power-wiki/champions/articles/the-macgyver.md`
- `the-master-of-illusions` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-master-of-illusions.md`
- `the-master-of-many-forms` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-master-of-many-forms.md`
- `the-master-thief` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-master-thief.md`
- `the-merry-rider` (`champions`) — `src/content/spheres-of-power-wiki/champions/articles/the-merry-rider.md`
- `the-mind-mage` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-mind-mage.md`
- `the-mountain` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-mountain.md`
- `the-shy-librarian` (`power`) — `src/content/spheres-of-power-wiki/power/articles/the-shy-librarian.md`
- `the-sniper` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-sniper.md`
- `the-unbreakable` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-unbreakable.md`
- `the-veterinarian` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-veterinarian.md`
- `the-walking-hill` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-walking-hill.md`
- `the-wandering-sage` (`champions`) — `src/content/spheres-of-power-wiki/champions/articles/the-wandering-sage.md`
- `the-waterlord` (`might`) — `src/content/spheres-of-power-wiki/might/articles/the-waterlord.md`

## Open Items by Category

Open means `missing` or `partial`. The favored class bonus column counts items whose name or section names a favored class bonus.

| Category | Open Items | Favored Class Bonuses | Other | Pages | Pages (open items) |
|---|---:|---:|---:|---:|---|
| class | 62 | 3 | 59 | 20 | agent (2), armiger (3), blacksmith (3), bravo (1), commander (3), conscript (1), crimson-dancer (18), dissident (1), dragoon-class (4), mastermind (2), prodigy (3), raveler-class (3), reaper (1), scholar (3), sentinel (3), soul-weaver (1), striker (4), technician (4), thaumaturge (1), troubadour (1) |
| sphere | 46 | 0 | 46 | 17 | alchemy (1), alteration (1), artifice (3), barroom (1), creation (1), dark (3), death (2), divination (1), enhancement (10), faction (4), fate (2), herbalism (2), leadership (1), polished-dark (1), technomancy (10), trap (2), vocation (1) |
| out-of-scope | 11 | 0 | 11 | 3 | aegis-customizations (1), akashic-feats (9), sutra-magic (1) |
| rules | 8 | 0 | 8 | 3 | divine-talents (6), inventioneering (1), mythic-spheres-3 (1) |
| archetype | 5 | 0 | 5 | 3 | martial-beast (1), masterwork-chronicler (1), stellar-echo (3) |
| meta | 5 | 0 | 5 | 1 | ultimate-engineering (5) |
| prestige-class | 4 | 0 | 4 | 3 | superintelligence (1), tempestarii (2), waking-sleeper (1) |
| feats | 3 | 0 | 3 | 2 | metamagic-feats (1), reliance (2) |
| traditions | 1 | 0 | 1 | 1 | casting-traditions (1) |
| guide | 1 | 0 | 1 | 1 | using-spheres-of-guile (1) |

## Missing Source Paragraphs

These source paragraphs are in no content file, also where the page or item is `ported`. Tables are not checked. The full list with line numbers is in `text_gaps` in the JSON file.

| Kind | Paragraphs |
|---|---:|
| rules | 244 |
| favored-class | 3 |
| archetype-summary | 209 |
| role-flavor | 22 |
| tradition | 20 |
| level-header | 18 |

| Page with missing rules paragraphs | Category | Paragraphs |
|---|---|---:|
| `mountebank` | class | 21 |
| `faction` | sphere | 20 |
| `divine-talents` | rules | 18 |
| `kingking` | class | 15 |
| `divination` | sphere | 14 |
| `blacksmith` | class | 11 |
| `dragoon-class` | class | 7 |
| `commander` | class | 6 |
| `envoy` | class | 6 |
| `gizmo-feats` | feats | 6 |
| `hedgewitch` | class | 6 |
| `incanter` | class | 5 |
| `raveler-class` | class | 5 |
| `artifice` | sphere | 4 |
| `bravo` | class | 4 |
| `fey-adept` | class | 4 |
| `leadership` | sphere | 4 |
| `technician` | class | 4 |
| `thaumaturge` | class | 4 |
| `champion-feats` | feats | 3 |
| `damnation-feats` | feats | 3 |
| `death` | sphere | 3 |
| `elementalist` | class | 3 |
| `fate` | sphere | 3 |
| `prodigy` | class | 3 |
| `shifter` | class | 3 |
| `striker` | class | 3 |
| `alchemy` | sphere | 2 |
| `armorist` | class | 2 |
| `conscript` | class | 2 |
| `crimson-dancer` | class | 2 |
| `dissident` | class | 2 |
| `drawback-feats` | feats | 2 |
| `eliciter` | class | 2 |
| `enhancement` | sphere | 2 |
| `general-feats` | feats | 2 |
| `herbalism` | sphere | 2 |
| `metamagic-feats` | feats | 2 |
| `practitioner-feats` | feats | 2 |
| `reaper` | class | 2 |
| `scholar` | class | 2 |
| `survivalism` | sphere | 2 |
| `advisor` | class | 1 |
| `agent` | class | 1 |
| `alteration` | sphere | 1 |
| `aristeia-feats` | feats | 1 |
| `armiger` | class | 1 |
| `ascendant-vanguard` | prestige-class | 1 |
| `body-control` | sphere | 1 |
| `brute` | sphere | 1 |
| `card-and-deck-feats` | feats | 1 |
| `creation` | sphere | 1 |
| `dual-sphere-feats` | feats | 1 |
| `illusion` | sphere | 1 |
| `inventioneering` | rules | 1 |
| `nature` | sphere | 1 |
| `necros` | class | 1 |
| `protection` | sphere | 1 |
| `sentinel` | class | 1 |
| `soul-weaver` | class | 1 |
| `spellhacking` | sphere | 1 |
| `sphere-focused-feats` | feats | 1 |
| `squadron-feats` | feats | 1 |
| `subterfuge` | sphere | 1 |
| `technomancy` | sphere | 1 |
| `theurge-feats` | feats | 1 |
| `vocation` | sphere | 1 |
| `wraith` | class | 1 |

## Editions Without an Entry

A page tab for one book defines these names, but only the other book has an entry. The text can differ between the two books.

| Page | Book without an entry | Name | Entry exists in |
|---|---|---|---|
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Compound Hacking [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Lingering Sprite [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Slicer’s Strike [strike] [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Sprite Sustenance [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Broadcast (program) [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Glitch Manipulation (program) [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Relic Manipulation [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Machine Gremlin [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Outmoded Encroachment [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Relic Wielder [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Volatile Sprites [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-of-influence` | Heavy Weapon Training (Discipline) | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Hard-Wired Sprite (Champion) [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-left-behind` | Sacrosanct Firewall (Dual Sphere) [ACS:SLB] | `arcforge-players-compendium` |
| `technomancy` | `arcforge-campaign-setting-spheres-of-influence` | Sprite Targeting | `arcforge-players-compendium` |

## Alternate Book Versions Not Ported

| Page | Book tab | Share of its text in the wiki |
|---|---|---:|
| `bladeshaper` | Gleam of Eternity | 0.8 |
| `mekanikos` | Gleam of Eternity | 0.85 |
| `stellar-shadow` | Gleam of Eternity | 0.81 |

## Items Not Checked Against Text

These items match a whole page, and the archive has no block under their name. They are `partial` when the page has a missing rules paragraph.

| Page | Item | Status |
|---|---|---|
| `about-legendary-talents` | Legendary Talents Overview | ported |
| `ai-and-mechanoids` | Artificial Intelligence Rules | ported |
| `ai-and-mechanoids` | Mechanoid Rules | ported |
| `airship-rules` | Crew Overview & Crew Perks | ported |
| `airship-rules` | Officers & Hiring Help (includes Spheres of Power Classes) | ported |
| `airship-rules` | Loyalty & Loyalty Checks | ported |
| `airship-rules` | Airship Rooms | ported |
| `airship-rules` | Airship Siege Engine & Dirigible Equipment | ported |
| `airship-rules` | Sample Airships (Coaster, Skidder, Falcon, Lantern Fly, Steamclad, Arcania, Goliath) | ported |
| `airship-rules` | Titan Worm Megaform / Titan Worm of the Sand Sea | ported |
| `alteration` | Alteration Wild Magic Table | partial |
| `arbiter` | Watchful Glare Addendum | ported |
| `arcforge-projectionist` | Projectionist | ported |
| `aristeia` | Aristeia (Ultimate / Study and Practice) | ported |
| `beastmastery` | Animal Allies & Special Companion Restriction | ported |
| `blood` | Blood Wild Magic Table | ported |
| `casting-traditions` | Casting Traditions Rules | partial |
| `conjuration` | Conjuration Wild Magic Table | ported |
| `creation` | Creation Wild Magic Table | partial |
| `dark` | Dark Wild Magic Table | ported |
| `death` | Death Wild Magic Table | partial |
| `destruction` | Destruction Wild Magic Table | ported |
| `divination` | Divination Wild Magic Table | partial |
| `divine-talents` | Deific Talents General Rules | partial |
| `dominion` | Dominion Rules | ported |
| `dominion` | Divine Specie Rules | ported |
| `drs-incanter-class-features` | Dark Sphere Specialization (DRS) | ported |
| `drs-prodigy-class-features` | Dark Imbue Sequence (DRS) | ported |
| `equipment-sphere` | Equipment | ported |
| `fallen-fey` | Fallen Fey Wild Magic Table | ported |
| `fate` | Fate Wild Magic Table | partial |
| `forest-lord` | Cryptwoods Rules | ported |
| `how-to-build-a-spherecaster` | What about Equipment? & Other Tips | ported |
| `incantations` | Interrupting Incantations & Special Rules | ported |
| `inventioneering` | Inventioneering Expanded Rules | partial |
| `mythic-spheres` | Mythic Spheres Introduction & Rules Priority | ported |
| `mythic-spheres` | Utility Mythic Path Abilities Progression | ported |
| `mythic-spheres` | Utility Path Abilities: Universal | ported |
| `mythic-spheres` | Utility Path Abilities: Universal (Legendary) | ported |
| `mythic-spheres` | Utility Path Abilities: Archmage (Paizo) | ported |
| `mythic-spheres` | Utility Path Abilities: Archmage (Legendary) | ported |
| `mythic-spheres` | Utility Path Abilities: Champion (Paizo) | ported |
| `mythic-spheres` | Utility Path Abilities: Guardian (Paizo) | ported |
| `mythic-spheres` | Utility Path Abilities: Hierophant (Paizo) | ported |
| `mythic-spheres` | Utility Path Abilities: Marshal (Paizo) | ported |
| `mythic-spheres` | Utility Path Abilities: Trickster (Paizo) | ported |
| `mythic-spheres` | Utility Path Abilities: Trickster (Legendary) | ported |
| `mythic-spheres` | Utility Path Abilities: Bound (Legendary) | ported |
| `mythic-spheres` | Utility Path Abilities: Genius (Legendary) | ported |
| `mythic-spheres` | Utility Path Abilities: Mystic (Legendary) | ported |
| `mythic-spheres` | Utility Path Abilities: Reluctant Hero (Legendary) | ported |
| `mythic-spheres` | Utility Path Abilities: Stranger (Legendary) | ported |
| `mythic-spheres` | Utility Path Abilities: Path of the Villain (Legendary) | ported |
| `mythic-spheres` | Utility Path Abilities: Class-based Utility Mythic Path Abilities (Legendary) | ported |
| `mythos-hunter` | Mythos Hunter (SM—) | ported |
| `phantom-thief-archetype` | Phantom Thief | ported |
| `recharge-sphere-magic` | General Recharge Time & Undercasting | ported |
| `rituals` | Ritual Books & Buying/Selling | ported |
| `rituals` | Adept Dreamwalker | ported |
| `schicksalhand` | Schicksalshand | ported |
| `spellcrafting` | Spellbooks & Mishaps | ported |
| `spellzones` | Spellzone Effects (Negation, Passive, Continual Life, Triggered, Multiple Uses, Restrictions) | ported |
| `spellzones` | Spellzone Weaknesses & Corruptions Table | ported |
| `starfinder-conversion` | Starfinder Terminology Conversion | ported |
| `starfinder-conversion` | Rapid Reflexes (Combat Feat) | ported |
| `techniques` | Techniques Overview | ported |
| `techniques` | Learning Techniques & Multi-Character Techniques | ported |
| `techniques` | Magic Items and Techniques / Talent-Based Magic Item Creation | ported |
| `technomancy` | Wild Magic Table | partial |
| `trap` | Trap Sphere Core Rules | ported |
| `using-polished-spheres` | Polished Advanced Talents Rules | ported |
| `using-polished-spheres` | Incompatible Drawbacks & Constrained Drawbacks (Optional Rule) | ported |
| `using-polished-spheres` | (Dual Sphere) Feats Rules | ported |
| `using-polished-spheres` | Polished [utility] Talent Rules | ported |
| `virtues` | Virtues Rules | ported |
| `warleader-sphere` | Warleader | ported |
| `wild-magic` | Wild Magic Core Rules (Chance, Event, Rolls, Multiple Spheres, Cantrips, Spellcrafting, Item Crafting, Traditional Casting) | ported |

## Remaining Actionable Queues

| Priority Queue | Open Pages | Open Items | Representative Open Slugs |
|---|---:|---:|---|
| **P0: Core Sphere Parity Fixes** | 16 | 36 | `artifice`, `herbalism`, `alchemy`, `barroom`, `dark`, `death`, +10 more |
| **P0: Power Class-Feature Collisions & Gaps** | 2 | 2 | `soul-weaver`, `thaumaturge` |
| **P1: Might, Guile & Champions Classes & Traits** | 18 | 60 | `crimson-dancer`, `dissident`, `dragoon-class`, `prodigy`, `raveler-class`, `reaper`, +12 more |
| **P1: Partial & Missing Feat Categories** | 2 | 3 | `reliance`, `metamagic-feats` |
| **P1: Traditions, Oaths, Traits & Virtues** | 1 | 1 | `casting-traditions` |
| **P2: Core Rules & Subsystems** | 4 | 9 | `divine-talents`, `mythic-spheres-3`, `using-spheres-of-guile`, `inventioneering` |
| **P2: Spheres Class Archetypes** | 0 | 0 | Cleared |
| **P2: PF1e Carrier Archetypes** | 3 | 5 | `masterwork-chronicler`, `stellar-echo`, `martial-beast` |
| **P2: Prestige Classes** | 3 | 4 | `superintelligence`, `waking-sleeper`, `tempestarii` |
| **P3: Items, Races, FCBs, Class Options & Bestiary** | 0 | 0 | Cleared |
| **P3: 3PP & Variant Spheres** | 1 | 10 | `technomancy` |
| **P4: Sample Character Builds** | 0 | 0 | Cleared |

## Parked Roadmap Items

These two roadmap tracks are intentionally parked and tracked in `SPEC.md`:

1. **`#169` — Interactive Build Browser & User Build Uploads (`SPEC.md` T136):** Parked. All 22 Wikidot example builds now ship as static community articles in `spheres-of-power-wiki` under the `Example Builds` topic filter on `/pages/` while respecting `pub:spheres-of-power-wiki-community` publisher visibility in `/preferences/`.
2. **`#170` — Partner Mini-Wikis for Staged Sibling Archives (`SPEC.md` T137, V92/V94):** Parked. All 9 non-Spheres sibling archives are staged under `STAGED_SYSTEMS` in `src/content/` so no archive material is lost, while primary Spheres routes and Pagefind search remain strictly Spheres-only per SPEC V92/V94.

### Staged Non-Spheres Sibling Archives (`#170`)

| Sibling Archive (`STAGED_SYSTEMS`) | Archive Pages | Staged `.md` Files | Status |
|---|---:|---:|---|
| Mythic Rules & Mythic Bestiary (Legendary Games) (`mythic`) | 421 | 394 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Strange Magic (Interjection Games) (`strange-magic`) | 133 | 132 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Cthulhu Mythos (Petersen Games) (`cthulhu-mythos`) | 125 | 124 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Creature Templates / Advanced Bestiary (Green Ronin) (`creature-templates`) | 104 | 103 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Pact Magic (Radiance House) (`pact-magic`) | 100 | 99 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Gonzo (Little Red Goblin Games) (`gonzo`) | 72 | 71 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Other 3PP PF1e Options (Kineticist, Justicar, etc.) (`other-options`) | 65 | 81 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Akashic Mysteries (Dreamscarred Press) (`akashic`) | 43 | 45 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
| Heroes of the Jade Oath (Rite Publishing) (`jade-oath`) | 41 | 40 | Staged in `src/content/`; excluded from live Spheres routes & search (SPEC V92/V94) |
