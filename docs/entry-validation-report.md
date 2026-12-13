# Per-Entry Wikidot Archive Validation Report

Deterministic single-core comparison of every in-scope item in `docs/wikidot-inventory.json` against its matched Markdown file in `src/content/` and source block in the Wikidot archive. Each entry's machine-readable proof record (`sourceHash`, `entryHash`, `sourceLine`, token recall/precision, changed numbers/negations, and raw markup leaks) is stored in [`docs/entry-validation-proof.jsonl`](./entry-validation-proof.jsonl). Hashes are 16-hex-character SHA-256 digests.

## Executive Summary

| Verdict | Items | Share | Meaning |
|---|---:|---:|---|
| **exact** | 17920 | 91.5% | 100% ordered token match, zero number/negation/markup issues |
| **equivalent** | 176 | 0.9% | 100% rules match after moved frontmatter metadata or structured check |
| **minor-drift** | 433 | 2.2% | >=95% recall (>=90% standalone precision), zero number/negation/markup issues |
| **mismatch** | 802 | 4.1% | Missing/extra text, changed number/dice/level, changed negation, or raw markup leak |
| **missing** | 12 | 0.1% | No matched file on disk |
| **unlocated** | 251 | 1.3% | Archive source block could not be located cleanly for automated diff |
| **Total evaluated** | **19594** | **100.0%** | Across **709** in-scope Wikidot archive pages |

- **Validated without rule-altering defects (`exact` + `equivalent` + `minor-drift`):** **18529** of **19594** (94.6%).
- **Original Wikidot self-conflicts (`exactOnPage` set):** **268** `mismatch` and **181** `minor-drift` entries already match another Wikidot archive page `exact`/`equivalent`. Those entries reflect conflicting text between two pages on the original Wikidot site.
- **True repo/converter drift (excluding original-wiki self-conflicts):** **534** `mismatch` (2.7%) and **252** `minor-drift` (1.3%).
- **Coverage boundary:** `docs/wikidot-inventory.json` maps **12012** of **16526** live Markdown files in `src/content/`. The remaining **4514** live files (mostly Original Spheres of Power `old-*.txt` counterparts, tag definitions, and multi-edition siblings) are not indexed in `docs/wikidot-inventory.json` and remain outside this per-item proof file.

## Mismatch Breakdown by Cause

A single mismatch entry can trigger more than one cause.

| Cause | Entries |
|---|---:|
| Recall below 95% (missing source words) | 455 |
| Standalone/section precision below 90% (>=5 extra words) | 375 |
| Changed numbers, dice, levels, or signs | 493 |
| Changed or dropped negation / polarity words | 284 |
| Raw Wikidot markup or `*Source:*` leaks in body | 0 |

## Breakdown by Comparison Mode

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `none` | 0 | 0 | 0 | 0 | 12 | 251 | **263** |
| `shared-section` | 6361 | 0 | 70 | 89 | 0 | 0 | **6520** |
| `shared-window` | 508 | 2 | 13 | 99 | 0 | 0 | **622** |
| `standalone` | 11051 | 70 | 347 | 613 | 0 | 0 | **12081** |
| `structured` | 0 | 104 | 3 | 1 | 0 | 0 | **108** |

## Breakdown by System

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `champions` | 2300 | 0 | 23 | 55 | 1 | 22 | **2401** |
| `guile` | 2622 | 0 | 40 | 91 | 0 | 6 | **2759** |
| `might` | 3726 | 3 | 40 | 86 | 3 | 15 | **3873** |
| `multi` | 2302 | 1 | 13 | 12 | 5 | 33 | **2366** |
| `pf1e` | 229 | 0 | 2 | 12 | 0 | 3 | **246** |
| `power` | 6741 | 172 | 315 | 546 | 3 | 172 | **7949** |

## Breakdown by Category

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `archetype` | 3348 | 1 | 78 | 190 | 2 | 141 | **3760** |
| `bestiary` | 171 | 0 | 2 | 3 | 0 | 0 | **176** |
| `class` | 3046 | 0 | 36 | 162 | 2 | 25 | **3271** |
| `class-options` | 360 | 0 | 3 | 3 | 0 | 6 | **372** |
| `class-subpage` | 36 | 0 | 0 | 0 | 0 | 2 | **38** |
| `example-build` | 18 | 0 | 0 | 0 | 0 | 0 | **18** |
| `fcb` | 109 | 0 | 0 | 0 | 0 | 0 | **109** |
| `feats` | 1072 | 0 | 116 | 132 | 0 | 0 | **1320** |
| `guide` | 91 | 0 | 5 | 8 | 0 | 2 | **106** |
| `items` | 907 | 0 | 9 | 28 | 0 | 1 | **945** |
| `oaths` | 63 | 0 | 0 | 0 | 0 | 0 | **63** |
| `other` | 4 | 0 | 0 | 0 | 0 | 0 | **4** |
| `prestige-class` | 144 | 6 | 0 | 8 | 0 | 8 | **166** |
| `races` | 353 | 0 | 4 | 6 | 0 | 1 | **364** |
| `rules` | 2439 | 0 | 83 | 131 | 5 | 55 | **2713** |
| `sphere` | 5153 | 12 | 85 | 130 | 3 | 9 | **5392** |
| `templates` | 54 | 0 | 0 | 1 | 0 | 0 | **55** |
| `traditions` | 552 | 157 | 12 | 0 | 0 | 1 | **722** |

## Top Pages by Repo/Converter Mismatch Count

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|
| `conduit` | 12 | `conduit` (recall=0.8984 nums:-4d6,-10), `conduit-cognizance-evolve-dweomer-augment-comprehension-any-wondrous-item-that-occupies-the-eyes-slot` (recall=0.9286), `conduit-cognizance-protoarcanum-genesis-of-form-mind-or-divination-sphere-or-divination-or-enchantment-spell` (recall=0.8571) |
| `ravener` | 12 | `aberration` (recall=0.2414 nums:-10th,-+4), `animal` (recall=0.2418 nums:-10th,-two neg:-not), `construct` (recall=0.25 nums:-10th,-2 neg:-cannot,-unless) |
| `wands` | 12 | `apprentices-first-wand` (nums:+1,-1), `basic-wand` (nums:+1,-1), `chewstick` (nums:+1,-1) |
| `wraith` | 12 | `casting`, `list-of-haunt-paths` (recall=0 nums:-half,-one neg:-not,-only), `magic-talents` (recall=0.625 nums:3 -> 1) |
| `advanced-talents` | 10 | `anti-magic-aura` (recall=0.9437), `cacaphonic-clap` (recall=0.9315), `costly-creation` (recall=0.9215 nums:-15th,+15th) |
| `mastermind` | 8 | `11th-level` (recall=0.4053 nums:-11th,-two neg:-no), `14th-level` (recall=0.3736 nums:-14th,-one neg:-cannot), `17th-level` (recall=0.4588 nums:-17th,-30 neg:-not) |
| `dissident` | 7 | `defiance-and-harmony` (nums:+one,+4th neg:+no,+not), `dissident` (recall=0.878 nums:-4d6,-10), `fantasy-and-reality` (nums:+one,+4th neg:+except,+not) |
| `technician` | 7 | `technician` (recall=0.7892 nums:-first), `technician-improved-backpack-aided-flight` (recall=0 nums:-1 neg:-instead), `technician-improved-backpack-armor-improvements` (recall=0.85) |
| `agent` | 6 | `agent` (recall=0.8381 nums:-4d6,-10), `agent-agent-conspiracies` (recall=0.3787 nums:-one,-2nd neg:-cannot,-without), `agent-agent-ploys` (recall=0.3681 nums:-one,-1st neg:-cannot,-except) |
| `alchemy` | 6 | `academic-enhancer` (recall=0.6349 nums:+one,+1 neg:+not,+instead), `anesthetic-dosage` (recall=0.5254 nums:+2,twice -> 1 neg:+instead,+cannot), `concentration-aid` (recall=0.5319 nums:+1,-+1 neg:+not,+instead) |
| `courser` | 6 | `courser` (recall=0.6611 nums:meta:-2,meta:-first neg:-without,-not), `courser-fcb-any-race-gain-1-6-of-a-navigation` (nums:+1,+6), `courser-opportunistic-harry` |
| `mageknight` | 6 | `mageknight`, `mageknight-elemental-defense` (recall=0.8095), `mageknight-ensorcelled-defenses` (recall=0.9365) |
| `technomancy` | 6 | `charge-vampirism` (nums:+half,+1 neg:+not), `glitch-manipulation` (recall=0.9464 nums:-one,+2), `harmonic-counter` (recall=0.72 nums:-11 neg:+no) |
| `thaumaturge` | 6 | `master-artisan` (recall=0.8667 nums:+1), `master-of-cosmos` (recall=0.9231), `master-of-death` (recall=0.8919) |
| `using-spheres-of-guile` | 6 | `anger-conditions` (recall=0.2172 nums:--1,--2 neg:-except,-cannot), `disorientation-conditions` (recall=0.1882 nums:-2,--2 neg:-not,-without), `spheres-variants` (nums:+1,+3) |
| `creation` | 5 | `corp-criadhach` (recall=0.6903 nums:-1,-20), `create` (neg:+not), `creation` (recall=0) |
| `dendrite` | 5 | `ancient-echoes`, `dendrite`, `grand-secrets` (nums:+one neg:+instead) |
| `faithful-shepherd` | 5 | `hand-of-the-gods` (nums:+8,+5th), `keep-the-faith` (nums:+3rd), `minister-to-the-faithful` (nums:+9th) |
| `herbalism` | 5 | `herbal-package` (recall=0.79 nums:-+2,-1 neg:-instead,-never), `horticulturist` (nums:+one neg:+only), `natural-sciences` (nums:+one neg:+only) |
| `magical-items` | 5 | `forge-charm`, `item-base-power-creation` (recall=0.8367), `item-base-power-divination` (neg:+instead) |
| `soaring-blade` | 5 | `blade-swarm-requires-armorist-4` (nums:+4), `blade-wheel-requires-armorist-4-orbit` (nums:+4), `commander-on-high-requires-armorist-8` (nums:+8) |
| `sphere-summoner` | 5 | `aspect` (recall=0.7561 neg:-instead), `casting`, `eidolon` (recall=0.3725 nums:-1,-2 neg:-not) |
| `spirit-mender` | 5 | `bound-spirits` (recall=0.9308 nums:+1,+3 neg:+cannot,-only), `casting` (recall=0.9184), `class-skills` (recall=0.9167) |
| `ai-and-mechanoids` | 4 | `mechanoid-upgrade-enclosure` (recall=0.1534 nums:-3,-first neg:-not,-only), `mechanoid-upgrade-innate-prosthetic` (recall=0.7039 nums:-first neg:-never,-unless), `mechanoid-upgrade-passenger-seats` (recall=0.4352 nums:-16 neg:-only,-not) |
| `alternate-racial-traits` | 4 | `catfolk-black-cat`, `kobold-dragons-breath`, `rougarou-spheres-authors-note` (nums:++2) |
| `blacksmith` | 4 | `blacksmith` (recall=0.7305 nums:-first), `blacksmith-acf-skilled-tinkerer` (nums:+first), `blacksmith-crafting-competence` |
| `conscript` | 4 | `conscript` (recall=0.731 nums:-first), `conscript-sphere-barroom` (recall=0.6277 nums:-3rd,-1), `conscript-sphere-gladiator` (recall=0.6017 nums:-3rd,-8th) |
| `crimson-dancer` | 4 | `crimson-dancer`, `crimson-tempest` (recall=0.5345 nums:-1st,-5th neg:-only,-without), `hemolytic-arts` (nums:+once,+10 neg:+unless,+only) |
| `divination` | 4 | `detect-thoughts` (recall=0.5909 nums:-second), `divination` (recall=0.1333 nums:-5 neg:-not), `divination-wild-magic-table` (nums:+1d100) |
| `equipment-sphere` | 4 | `cavalry-ready` (recall=0.7727), `goblin-heritage` (recall=0.8667), `two-handed-combat` (recall=0.8691 nums:-two,-1) |

## Original Wikidot Self-Conflicts (Exact on Canonical Page)

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|
| `advanced-talents` | 106 | `adaptation` (exact on protection recall=0.3846 nums:+one), `affix` (exact on telekinesis), `alternate-divinations-advanced` (exact on divination recall=0.6222 nums:-1st,-30 neg:-not,+only) |
| `sphere-focused-feats` | 74 | `alloy-creation` (exact on creation recall=0.5843 nums:+one,-twice neg:-not,+not), `anemic-wounds` (exact on death recall=0.9351), `backdoor-control` (exact on mind) |
| `dual-sphere-feats` | 21 | `beam-propulsion` (exact on light recall=0.75 nums:-one), `benevolence` (exact on life), `deep-cover` (exact on alteration recall=0.4211 nums:-20 neg:+no) |
| `necrosis-feats` | 5 | `cold-heart` (exact on death nums:++1), `deadened-flesh` (exact on death nums:++1), `hemomancy` (exact on death nums:++1) |
| `combat-feats` | 4 | `energy-snake` (exact on destruction recall=0.9398 nums:-2 neg:-instead), `improved-chain-blast` (exact on destruction recall=0.8816), `perpetual-sphere` (exact on destruction neg:+not) |
| `technomancy` | 4 | `incompatible-energies` (exact on casting-traditions recall=0.1786 nums:+half,+1 neg:+instead,-not), `machine-gremlin` (exact on casting-traditions recall=0.9412), `qlippoth-psionics` (exact on casting-traditions-2) |
| `companion-feats` | 3 | `armory` (exact on conjuration), `hungry` (exact on conjuration recall=0.9216 nums:-10th,+10th), `web-mastery` (exact on alteration recall=0.8506 nums:+twice) |
| `mageknight` | 3 | `mystic-assault` (exact on combat-feats recall=0.5347 nums:-first neg:+not,+nor), `mystic-assault-improved` (exact on combat-feats recall=0.9412), `sphere-focus` (exact on mythic-spheres-3 recall=0.5957 nums:+once,+first neg:-not) |
| `protokinesis-feats` | 3 | `force-shield` (exact on telekinesis recall=0.7123 nums:++1,+5 neg:+except,-not), `kinetic-drift` (exact on telekinesis recall=0.9469 nums:-5th,+5th), `telekinetic-exoskeleton` (exact on telekinesis recall=0.6972 neg:-not) |
| `teamwork-feats` | 3 | `cooperative-reanimate` (exact on death neg:-instead), `cumulative-nimbus` (exact on weather recall=0.9032 nums:-one,5 -> +5), `twilight-adept` (exact on dark nums:+second,+first) |
| `eliciter` | 2 | `dynopathy` (exact on sphere-focused-feats nums:+5th,-5th), `sphere-focus` (exact on mythic-spheres-3 recall=0.5957 nums:+once,+first neg:-not) |
| `fey-adept` | 2 | `shrouding-aegis` (exact on sphere-focused-feats recall=0.9442), `sphere-focus` (exact on mythic-spheres-3 recall=0.5957 nums:+once,+first neg:-not) |
| `general-feats` | 2 | `inspired-learning-improved` (exact on drawback-feats nums:+once), `oneiric-assault` (exact on mythic-spheres-3 recall=0.0116 nums:-10th,two -> 10th neg:neither -> no,-cannot) |
| `magical-items` | 2 | `area-bound` (exact on casting-traditions recall=0.1297 nums:-1,5 -> 20 neg:-only,-without), `capture-spell` (exact on item-creation-feats recall=0.604 nums:-10) |
| `proxy-feats` | 2 | `spell-proxy` (exact on enhancement recall=0.9432), `spell-proxy-extended` (exact on enhancement recall=0.931) |
| `rituals` | 2 | `ritual-master` (exact on ritual-feats recall=0.9048), `spell-dabbler` (exact on ritual-feats recall=0.7373 nums:-10,-1) |
| `soul-weaver` | 2 | `channel-destruction` (exact on channeling-feats nums:+one), `channel-life` (exact on channeling-feats recall=0.4896 neg:-not) |
| `symbiat` | 2 | `psionic-vitality` (exact on sphere-focused-feats recall=0.6038 nums:-1d6), `sphere-focus` (exact on mythic-spheres-3 recall=0.5957 nums:+once,+first neg:-not) |
| `thaumaturge` | 2 | `sphere-focus` (exact on mythic-spheres-3 recall=0.5957 nums:+once,+first neg:-not), `totem-of-the-deepest-curse` (exact on sphere-focused-feats nums:-2) |
| `wraith` | 2 | `extra-wraith-haunt` (exact on extra-feats recall=0.5), `sphere-focus` (exact on mythic-spheres-3 recall=0.5957 nums:+once,+first neg:-not) |
| `admixture-feats` | 1 | `generative-admixture` (exact on destruction recall=0.9082) |
| `alteration` | 1 | `transformation` (exact on general-feats recall=0 nums:+487,+once neg:only -> not) |
| `armorist` | 1 | `sphere-focus` (exact on mythic-spheres-3 recall=0.5957 nums:+once,+first neg:-not) |
| `boxing` | 1 | `unarmed-combatants` (exact on using-spheres-of-might nums:+1,+3) |
| `brute` | 1 | `unarmed-combatants` (exact on using-spheres-of-might nums:+1,+3) |
| `champion-feats` | 1 | `dimensional-athlete` (exact on warp recall=0.7826 neg:-only,-not) |
| `channeling-feats` | 1 | `channeled-detonation` (exact on death recall=0.7931 nums:-30) |
| `conjuration` | 1 | `hedgewitch-familiar` (exact on hedgewitch recall=0.0758 nums:-half,-2 neg:-only) |
| `daredevil` | 1 | `push-through` (exact on body-control recall=0.1563 nums:-1,+one) |
| `elementalist` | 1 | `sphere-focus` (exact on mythic-spheres-3 recall=0.5957 nums:+once,+first neg:-not) |
