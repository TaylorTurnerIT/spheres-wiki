# Akashic Mysteries LoM Import & Quarantine Report

Generated offline by `scripts/import-akashic-lom.mjs` from cached Library of Metzofitz MediaWiki snapshots.
Only entries matching a **verified verbatim OGL Section 15 notice** in `sites/spheres/src/content/__built-in__/articles/legal.md`, with `warnings.length === 0` and zero `SOURCE_ARTIFACT_RULES` violations, were imported.

## Summary

| Metric | Count |
| --- | --- |
| Existing curated PR 2 entries (preserved untouched) | 360 |
| Total LoM snapshots scanned | 2162 |
| Newly imported verified entries | 509 |
| Skipped (already present from PR 2) | 265 |
| Quarantined | 1388 |

## Breakdown by Type

| Namespace | Scanned | Imported | Skipped (PR 2) | Quarantined |
| --- | ---: | ---: | ---: | ---: |
| constellations | 129 | 72 | 0 | 57 |
| veils | 1264 | 269 | 190 | 805 |
| archetypes | 222 | 63 | 12 | 147 |
| feats | 502 | 101 | 55 | 346 |
| classes | 45 | 4 | 8 | 33 |

## Newly Imported Entries by Book

| Book Slug | Imported Count |
| --- | ---: |
| `akashic-realms-volume-1-emperors-einherjar` | 40 |
| `studio-m-february-2021-compilation` | 33 |
| `studio-m-january-2021-compilation` | 33 |
| `the-soulforge-spirit-of-a-hero` | 27 |
| `stormbound-renewed-focus` | 26 |
| `stormbound-pathfinder-compatible` | 25 |
| `studio-m-june-2021-compilation` | 24 |
| `akashic-tales-tokusatsu` | 21 |
| `akasha-reshaped-path-of-enlightenment` | 20 |
| `eldritch-essences-promethean` | 20 |
| `studio-m-april-2021-compilation` | 20 |
| `akashic-tales-servants-of-the-loa` | 19 |
| `studio-m-september-2021-compilation` | 16 |
| `akasha-reshaped-psionic-essence` | 15 |
| `akashic-realms-volume-2-the-quiet-lands` | 15 |
| `studio-m-november-2021-compilation` | 15 |
| `divergent-paths-rajah` | 14 |
| `studio-m-may-2021-compilation` | 14 |
| `classes-of-the-lost-spheres-zodiac` | 13 |
| `city-of-seven-seraphs` | 12 |
| `akashic-tales-reds-peril` | 9 |
| `studio-m-july-2021-compilation` | 9 |
| `akashic-classes-transcendent` | 8 |
| `akashic-tales-relics-of-atlantis` | 8 |
| `studio-m-march-2021-compilation` | 8 |
| `arcforge-players-compendium` | 7 |
| `the-fisherking` | 7 |
| `akashic-tales-horrible-horsemen` | 6 |
| `akashic-tales-spiders-stories` | 6 |
| `akashic-tales-hallow-icons` | 3 |
| `arcforge-technology-expanded` | 3 |
| `classes-of-the-lost-spheres-spellweaver` | 3 |
| `akasha-reshaped-moon-and-tides` | 2 |
| `akashic-classes-kheshig` | 2 |
| `akashic-tales-gifts-of-winter-pageantry` | 2 |
| `akashic-mysteries` | 1 |
| `april-augmented-2017` | 1 |
| `april-tools-day` | 1 |
| `the-book-of-many-things-campaign-exclusive-content` | 1 |

## Quarantined Books & Entries

| Source Book | Count | Namespaces | Quarantine Reason |
| --- | ---: | --- | --- |
| Akasha Retold — Veils of History | 133 | veils: 133 | Missing verbatim Section 15 OGL notice |
| Akasha Retold — Veils of Mystery | 81 | veils: 81 | Missing verbatim Section 15 OGL notice |
| Akasha Retold — Expanded Core | 55 | veils: 8, archetypes: 13, feats: 34 | Missing verbatim Section 15 OGL notice |
| Akasha Retold — Advanced Core | 48 | archetypes: 8, feats: 40 | Missing verbatim Section 15 OGL notice |
| Akasha Retold — Rajah Retold | 43 | veils: 25, archetypes: 1, feats: 16, classes: 1 | Missing verbatim Section 15 OGL notice |
| Whispers of Immortality | 42 | veils: 32, archetypes: 2, feats: 8 | Missing verbatim Section 15 OGL notice |
| Expanded Akasha: Variant Arsenal | 40 | veils: 40 | Missing verbatim Section 15 OGL notice |
| The Tome of Veils | 40 | veils: 40 | Missing verbatim Section 15 OGL notice |
| Akashic Spheres Unleashed | 39 | veils: 30, archetypes: 9 | Canonical on spheres.wiki (Spheres-Akashic crossover) |
| Spheres of Akasha | 32 | veils: 28, archetypes: 3, classes: 1 | Canonical on spheres.wiki (Spheres-Akashic crossover) |
| Akasha Retold — Titles of Providence | 30 | veils: 30 | Missing verbatim Section 15 OGL notice |
| Expanded Akasha: Spirits and Magic | 30 | veils: 15, archetypes: 5, feats: 10 | Missing verbatim Section 15 OGL notice |
| Expanded Akasha: Variant Arsenal 2 | 29 | veils: 29 | Missing verbatim Section 15 OGL notice |
| Shards of Power | 28 | veils: 3, archetypes: 3, feats: 22 | Missing verbatim Section 15 OGL notice |
| Akasha RE:build — CyberAkasha | 27 | veils: 16, archetypes: 3, feats: 8 | Missing verbatim Section 15 OGL notice |
| Akashic Archives | 27 | veils: 16, archetypes: 6, feats: 5 | Missing verbatim Section 15 OGL notice |
| Akasha Retold — Sphereshaping Retold | 25 | veils: 22, archetypes: 1, feats: 1, classes: 1 | Missing verbatim Section 15 OGL notice |
| Akashic Tales: Astradhari's Panoply | 22 | constellations: 13, archetypes: 2, feats: 6, classes: 1 | Missing verbatim Section 15 OGL notice |
| Eldritch Akasha — Dreams of the Void | 22 | veils: 9, feats: 13 | Missing verbatim Section 15 OGL notice |
| Psikasha Expanded — Intrusive Thoughts | 21 | veils: 9, archetypes: 3, feats: 9 | Missing verbatim Section 15 OGL notice |
| Echoes of Magic — What Is Spoken | 20 | veils: 18, feats: 2 | Missing verbatim Section 15 OGL notice |
| Akasha Retold — Mysteries and Trinities | 19 | archetypes: 1, feats: 13, classes: 5 | Missing verbatim Section 15 OGL notice |
| Expanded Akasha: Combatants and Corruption | 19 | veils: 12, feats: 7 | Missing verbatim Section 15 OGL notice |
| Mysterious Classes: Universal Zodiac | 19 | constellations: 12, feats: 5, classes: 2 | Missing verbatim Section 15 OGL notice |
| Akashic Spheres — Guileful Veils | 18 | veils: 18 | Canonical on spheres.wiki (Spheres-Akashic crossover) |
| Echoes of Magic — Those Who Listen | 18 | archetypes: 9, feats: 8, classes: 1 | Missing verbatim Section 15 OGL notice |
| The Scribe's Archive | 18 | veils: 15, feats: 3 | Missing verbatim Section 15 OGL notice |
| Eldritch Akasha — Whispers of the Old Ones | 17 | constellations: 3, veils: 9, feats: 5 | Missing verbatim Section 15 OGL notice |
| Expanded Akasha — Corrupted Souls | 17 | veils: 16, archetypes: 1 | Missing verbatim Section 15 OGL notice |
| Akashic Spheres Expanded | 16 | veils: 13, archetypes: 2, feats: 1 | Canonical on spheres.wiki (Spheres-Akashic crossover) |
| Akashic Horrors — Cursed Fates | 15 | veils: 10, archetypes: 1, feats: 4 | Missing verbatim Section 15 OGL notice |
| Akashic Horrors — Domains of the Dead | 15 | veils: 13, feats: 2 | Missing verbatim Section 15 OGL notice |
| Eldritch Akasha — Lost Esoteries | 15 | veils: 6, feats: 9 | Missing verbatim Section 15 OGL notice |
| Apocryphal Akasha: Umbra Cosmology | 14 | constellations: 13, feats: 1 | Missing verbatim Section 15 OGL notice |
| Expanded Akasha — Power of the Aspects - Part I | 14 | veils: 10, archetypes: 3, feats: 1 | Missing verbatim Section 15 OGL notice |
| Studio M— December 2020 Compilation | 14 | veils: 10, archetypes: 4 | Missing verbatim Section 15 OGL notice |
| Akasha Retold — Expanded Options | 13 | archetypes: 13 | Missing verbatim Section 15 OGL notice |
| Akashic Horrors — Corvid's Coterie | 13 | veils: 8, archetypes: 1, feats: 4 | Missing verbatim Section 15 OGL notice |
| Akasha Retold: Daevic | 12 | veils: 9, feats: 2, classes: 1 | Missing verbatim Section 15 OGL notice |
| Akashic Horrors | 12 | veils: 8, feats: 4 | Missing verbatim Section 15 OGL notice |
| Hopes and Feasts - Recipe for Success | 12 | constellations: 2, feats: 8, classes: 2 | Missing verbatim Section 15 OGL notice |
| Akasha RE:build — Creation and Conjuration | 11 | veils: 4, archetypes: 4, feats: 3 | Missing verbatim Section 15 OGL notice |
| Akashic Constructs — RE:build | 11 | veils: 1, archetypes: 5, feats: 5 | Missing verbatim Section 15 OGL notice |
| Akashic Expansions: Tai Lin | 11 | archetypes: 4, feats: 7 | Missing verbatim Section 15 OGL notice |
| Akashic Staples | 11 | feats: 11 | Missing verbatim Section 15 OGL notice |
| The Tome of Storms | 11 | veils: 9, feats: 2 | Missing verbatim Section 15 OGL notice |
| Akasha Retold — Nexus Expanded | 10 | feats: 10 | Missing verbatim Section 15 OGL notice |
| Eldritch Akasha — Obsessions of Mortality | 10 | veils: 10 | Missing verbatim Section 15 OGL notice |
| Akasha Retold — Rajah Expanded | 9 | veils: 1, feats: 8 | Missing verbatim Section 15 OGL notice |
| Apocryphal Akasha: Celestial Cartomancy | 9 | constellations: 5, feats: 4 | Missing verbatim Section 15 OGL notice |
| Apocryphal Akasha: Fabled Archetypes | 9 | archetypes: 7, feats: 2 | Missing verbatim Section 15 OGL notice |
| Expanded Akasha — Esoteric Ascendance | 9 | veils: 2, archetypes: 3, feats: 4 | Missing verbatim Section 15 OGL notice |
| Races of Obscura - El'in and Mosslings | 8 | veils: 3, feats: 5 | Missing verbatim Section 15 OGL notice |
| Studio M— October 2021 Compilation | 8 | veils: 6, archetypes: 1, feats: 1 | Missing verbatim Section 15 OGL notice |
| Ultimate Veilweaving Sphere | 7 | archetypes: 4, feats: 3 | Missing verbatim Section 15 OGL notice |
| Akashic Horrors — Grisly Fates | 6 | veils: 6 | Missing verbatim Section 15 OGL notice |
| Apocryphal Akasha: Ex Miscellanea | 6 | constellations: 3, archetypes: 2, feats: 1 | Missing verbatim Section 15 OGL notice |
| Apocryphal Akasha: Eternal Triad | 5 | constellations: 3, archetypes: 1, feats: 1 | Missing verbatim Section 15 OGL notice |
| Expanded Akasha — Timely Cunning | 5 | veils: 5 | Missing verbatim Section 15 OGL notice |
| Mysterious Classes: Aghori | 5 | archetypes: 2, feats: 2, classes: 1 | Missing verbatim Section 15 OGL notice |
| The Soulforge: Content Compendium | 5 | veils: 5 | Missing verbatim Section 15 OGL notice |
| (none) | 4 | veils: 3, feats: 1 | Missing verbatim Section 15 OGL notice |
| Apocryphal Akasha: Fable Ponies / Poison | 4 | archetypes: 1, feats: 3 | Missing verbatim Section 15 OGL notice |
| Apocryphal Disciplines — Intoxicating Petal | 4 | veils: 2, archetypes: 1, feats: 1 | Missing verbatim Section 15 OGL notice |
| Living Veils Retold | 4 | feats: 4 | Missing verbatim Section 15 OGL notice |
| Races of Obscura - Araenae and Living Veils | 4 | veils: 1, feats: 3 | Missing verbatim Section 15 OGL notice |
| Species Archive: Flowerfolk & Fey | 4 | archetypes: 2, feats: 2 | Missing verbatim Section 15 OGL notice |
| Spellweaver Retold — Expanded Studies | 4 | archetypes: 4 | Missing verbatim Section 15 OGL notice |
| Akasha Retold — Philosophies of Light and Dark | 3 | archetypes: 2, feats: 1 | Missing verbatim Section 15 OGL notice |
| Akasha Retold — Spellweaver | 3 | veils: 1, archetypes: 1, classes: 1 | Missing verbatim Section 15 OGL notice |
| April Augmented: 2018 | 3 | veils: 1, feats: 2 | Missing verbatim Section 15 OGL notice |
| Mysterious Classes: Biomancer | 3 | constellations: 1, feats: 1, classes: 1 | Missing verbatim Section 15 OGL notice |
| Pactbound (PF1e) | 3 | archetypes: 2, classes: 1 | Missing verbatim Section 15 OGL notice |
| Species Archive: Fable Beast | 3 | feats: 3 | Missing verbatim Section 15 OGL notice |
| The Pale Theologian - Lord of Life and Death | 3 | archetypes: 3 | Missing verbatim Section 15 OGL notice |
| Apocryphal Akasha: Meta-Akasha | 2 | constellations: 1, veils: 1 | Missing verbatim Section 15 OGL notice |
| Arcforge Players Compendium | 2 | classes: 2 | Unparsed {{Class Table}} template warning |
| Esoteric Organizations: The Onmyōdō Bureau | 2 | archetypes: 1, feats: 1 | Missing verbatim Section 15 OGL notice |
| Mysterious Classes: Mysteriarch | 2 | feats: 1, classes: 1 | Missing verbatim Section 15 OGL notice |
| Akasha Reshaped: Huay | 1 | classes: 1 | Unparsed {{Class Table}} template warning |
| Akasha Reshaped: Psionic Essence | 1 | classes: 1 | Unparsed {{Class Table}} template warning |
| Akashic Classes: Kheshig | 1 | classes: 1 | Unparsed {{Class Table}} template warning |
| Akashic Classes: Transcendent | 1 | classes: 1 | Unparsed {{Class Table}} template warning |
| Akashic Classes: Volur | 1 | classes: 1 | Unparsed {{Class Table}} template warning |
| Akashic Tales: Servants of the Loa | 1 | classes: 1 | Unparsed {{Class Table}} template warning |
| Apocryphal Akasha: Ophiuchus | 1 | constellations: 1 | Missing verbatim Section 15 OGL notice |
| Between Heaven and Hell: Fēngdū | 1 | archetypes: 1 | Missing verbatim Section 15 OGL notice |
| Breath of Life: The Artificer | 1 | archetypes: 1 | Missing verbatim Section 15 OGL notice |
| Card Casting 2: Counters and Control | 1 | veils: 1 | Non-standard chakra slot (special/see text) |
| Classes of the Lost Spheres: Spellweaver | 1 | classes: 1 | Unparsed {{Class Table}} template warning |
| Eldritch Essences: Promethean | 1 | classes: 1 | Unparsed {{Class Table}} template warning |
| Esoteric Organizations: Mistress Saint's School | 1 | feats: 1 | Missing verbatim Section 15 OGL notice |
| Esoteric Organizations: The Order of the Shroud | 1 | feats: 1 | Missing verbatim Section 15 OGL notice |
| Expanded Akasha: Pantheon of Souls | 1 | feats: 1 | Missing verbatim Section 15 OGL notice |
| Legendary Classes: Sagitta Stellaris | 1 | veils: 1 | Missing verbatim Section 15 OGL notice |
| Legendary Mediums | 1 | archetypes: 1 | Missing verbatim Section 15 OGL notice |
| Stormbound: Renewed Focus | 1 | classes: 1 | Unparsed {{Class Table}} template warning |
| Studio M— January 2021 Compilation | 1 | veils: 1 | Unparsed template or table warning |
| The Fisherking | 1 | classes: 1 | Unparsed {{Class Table}} template warning |
| The Soulforge: Spirit of a Hero | 1 | classes: 1 | Unparsed {{Class Table}} template warning |
