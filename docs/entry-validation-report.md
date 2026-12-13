# Per-Entry Wikidot Archive Validation Report

Deterministic single-core comparison of every in-scope item in `docs/wikidot-inventory.json` against its matched Markdown file in `src/content/` and source block in the Wikidot archive. Each entry's machine-readable proof record (`sourceHash`, `entryHash`, `sourceLine`, token recall/precision, changed numbers/negations, and raw markup leaks) is stored in [`docs/entry-validation-proof.jsonl`](./entry-validation-proof.jsonl). Hashes are 16-hex-character SHA-256 digests.

## Executive Summary

| Verdict | Items | Share | Meaning |
|---|---:|---:|---|
| **exact** | 17836 | 91.0% | 100% ordered token match, zero number/negation/markup issues |
| **equivalent** | 163 | 0.8% | 100% rules match after moved frontmatter metadata or structured check |
| **minor-drift** | 433 | 2.2% | >=95% recall (>=90% standalone precision), zero number/negation/markup issues |
| **mismatch** | 901 | 4.6% | Missing/extra text, changed number/dice/level, changed negation, or raw markup leak |
| **missing** | 12 | 0.1% | No matched file on disk |
| **unlocated** | 251 | 1.3% | Archive source block could not be located cleanly for automated diff |
| **Total evaluated** | **19596** | **100.0%** | Across **709** in-scope Wikidot archive pages |

- **Validated without rule-altering defects (`exact` + `equivalent` + `minor-drift`):** **18432** of **19596** (94.1%).
- **Original Wikidot self-conflicts (`exactOnPage` set):** **271** `mismatch` and **181** `minor-drift` entries already match another Wikidot archive page `exact`/`equivalent`. Those entries reflect conflicting text between two pages on the original Wikidot site.
- **True repo/converter drift (excluding original-wiki self-conflicts):** **630** `mismatch` (3.2%) and **252** `minor-drift` (1.3%).
- **Coverage boundary:** `docs/wikidot-inventory.json` maps **12008** of **16486** live Markdown files in `src/content/`. The remaining **4478** live files (mostly Original Spheres of Power `old-*.txt` counterparts, tag definitions, and multi-edition siblings) are not indexed in `docs/wikidot-inventory.json` and remain outside this per-item proof file.

## Mismatch Breakdown by Cause

A single mismatch entry can trigger more than one cause.

| Cause | Entries |
|---|---:|
| Recall below 95% (missing source words) | 521 |
| Standalone/section precision below 90% (>=5 extra words) | 408 |
| Changed numbers, dice, levels, or signs | 549 |
| Changed or dropped negation / polarity words | 325 |
| Raw Wikidot markup or `*Source:*` leaks in body | 0 |

## Breakdown by Comparison Mode

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `none` | 0 | 0 | 0 | 0 | 12 | 251 | **263** |
| `shared-section` | 6359 | 0 | 71 | 94 | 0 | 0 | **6524** |
| `shared-window` | 506 | 2 | 12 | 105 | 0 | 0 | **625** |
| `standalone` | 10971 | 68 | 350 | 702 | 0 | 0 | **12091** |
| `structured` | 0 | 93 | 0 | 0 | 0 | 0 | **93** |

## Breakdown by System

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `champions` | 2295 | 0 | 23 | 60 | 1 | 22 | **2401** |
| `guile` | 2619 | 0 | 40 | 94 | 0 | 6 | **2759** |
| `might` | 3713 | 3 | 39 | 100 | 3 | 15 | **3873** |
| `multi` | 2302 | 1 | 13 | 12 | 5 | 33 | **2366** |
| `pf1e` | 229 | 0 | 2 | 12 | 0 | 3 | **246** |
| `power` | 6678 | 159 | 316 | 623 | 3 | 172 | **7951** |

## Breakdown by Category

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `archetype` | 3335 | 1 | 76 | 205 | 2 | 141 | **3760** |
| `bestiary` | 171 | 0 | 2 | 3 | 0 | 0 | **176** |
| `class` | 3010 | 0 | 41 | 195 | 2 | 25 | **3273** |
| `class-options` | 360 | 0 | 3 | 3 | 0 | 6 | **372** |
| `class-subpage` | 36 | 0 | 0 | 0 | 0 | 2 | **38** |
| `example-build` | 18 | 0 | 0 | 0 | 0 | 0 | **18** |
| `fcb` | 109 | 0 | 0 | 0 | 0 | 0 | **109** |
| `feats` | 1071 | 0 | 116 | 133 | 0 | 0 | **1320** |
| `guide` | 90 | 0 | 5 | 9 | 0 | 2 | **106** |
| `items` | 907 | 0 | 9 | 28 | 0 | 1 | **945** |
| `oaths` | 63 | 0 | 0 | 0 | 0 | 0 | **63** |
| `other` | 4 | 0 | 0 | 0 | 0 | 0 | **4** |
| `prestige-class` | 144 | 6 | 0 | 8 | 0 | 8 | **166** |
| `races` | 353 | 0 | 4 | 6 | 0 | 1 | **364** |
| `rules` | 2438 | 0 | 83 | 132 | 5 | 55 | **2713** |
| `sphere` | 5142 | 12 | 85 | 141 | 3 | 9 | **5392** |
| `templates` | 54 | 0 | 0 | 1 | 0 | 0 | **55** |
| `traditions` | 531 | 144 | 9 | 37 | 0 | 1 | **722** |

## Top Pages by Repo/Converter Mismatch Count

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|
| `casting-traditions` | 22 | `alternate-aegis`, `caller`, `circle-of-symbols` |
| `hedgewitch` | 19 | `hedgewitch`, `hedgewitch-path-academia` (recall=0.3927 nums:+one,-1), `hedgewitch-path-astrology` (recall=0.7604 nums:-one,+one) |
| `eliciter` | 16 | `eliciter`, `eliciter-emotion-apathy` (recall=0.8634 nums:+1 neg:+only,+instead), `eliciter-emotion-aversion` (recall=0.92) |
| `casting-traditions-2` | 15 | `alchemist` (recall=0 nums:-+1), `apothecary` (recall=0.6585 nums:-+1,-six), `bardic-magic` (recall=0.7176 nums:-+1) |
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
| `equipment-sphere` | 5 | `cavalry-ready` (recall=0.7727), `firearm-proficiency`, `goblin-heritage` (recall=0.8667) |
| `faction` | 5 | `optional-detailed-statistics` (recall=0.6844 nums:-1,-+1), `requisition` (recall=0.4297 nums:-one,-500 neg:-not,-except), `retainer-package` (nums:+one,++2 neg:+not,+only) |
| `faithful-shepherd` | 5 | `hand-of-the-gods` (nums:+8,+5th), `keep-the-faith` (nums:+3rd), `minister-to-the-faithful` (nums:+9th) |
| `herbalism` | 5 | `herbal-package` (recall=0.79 nums:-+2,-1 neg:-instead,-never), `horticulturist` (nums:+one neg:+only), `natural-sciences` (nums:+one neg:+only) |
| `magical-items` | 5 | `forge-charm`, `item-base-power-creation` (recall=0.8367), `item-base-power-divination` (neg:+instead) |
| `soaring-blade` | 5 | `blade-swarm-requires-armorist-4` (nums:+4), `blade-wheel-requires-armorist-4-orbit` (nums:+4), `commander-on-high-requires-armorist-8` (nums:+8) |
| `sphere-summoner` | 5 | `aspect` (recall=0.7561 neg:-instead), `casting`, `eidolon` (recall=0.3725 nums:-1,-2 neg:-not) |
| `spirit-mender` | 5 | `bound-spirits` (recall=0.9308 nums:+1,+3 neg:+cannot,-only), `casting` (recall=0.9184), `class-skills` (recall=0.9167) |
| `ai-and-mechanoids` | 4 | `mechanoid-upgrade-enclosure` (recall=0.1534 nums:-3,-first neg:-not,-only), `mechanoid-upgrade-innate-prosthetic` (recall=0.7039 nums:-first neg:-never,-unless), `mechanoid-upgrade-passenger-seats` (recall=0.4352 nums:-16 neg:-only,-not) |

## Original Wikidot Self-Conflicts (Exact on Canonical Page)

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|
| `advanced-talents` | 106 | `adaptation` (exact on protection recall=0.3846 nums:+one), `affix` (exact on telekinesis), `alternate-divinations-advanced` (exact on divination recall=0.6222 nums:-1st,-30 neg:-not,+only) |
| `sphere-focused-feats` | 71 | `alloy-creation` (exact on creation recall=0.5843 nums:+one,-twice neg:-not,+not), `anemic-wounds` (exact on death recall=0.9351), `backdoor-control` (exact on mind) |
| `dual-sphere-feats` | 19 | `beam-propulsion` (exact on light recall=0.75 nums:-one), `benevolence` (exact on life), `deep-cover` (exact on alteration recall=0.4211 nums:-20 neg:+no) |
| `necrosis-feats` | 5 | `cold-heart` (exact on death nums:++1), `deadened-flesh` (exact on death nums:++1), `hemomancy` (exact on death nums:++1) |
| `combat-feats` | 4 | `energy-snake` (exact on destruction recall=0.9398 nums:-2 neg:-instead), `improved-chain-blast` (exact on destruction recall=0.8816), `perpetual-sphere` (exact on destruction neg:+not) |
| `technomancy` | 4 | `incompatible-energies` (exact on casting-traditions recall=0.1786 nums:+half,+1 neg:+instead,-not), `machine-gremlin` (exact on casting-traditions recall=0.9412), `qlippoth-psionics` (exact on casting-traditions-2 recall=0) |
| `companion-feats` | 3 | `armory` (exact on conjuration), `hungry` (exact on conjuration recall=0.9216 nums:-10th,+10th), `web-mastery` (exact on alteration recall=0.8506 nums:+twice) |
| `mageknight` | 3 | `mystic-assault` (exact on combat-feats recall=0.5347 nums:-first neg:+not,+nor), `mystic-assault-improved` (exact on combat-feats recall=0.9412), `sphere-focus` (exact on mythic-spheres-3 recall=0.5957 nums:+once,+first neg:-not) |
| `protokinesis-feats` | 3 | `force-shield` (exact on telekinesis recall=0.7123 nums:++1,+5 neg:+except,-not), `kinetic-drift` (exact on telekinesis recall=0.9469 nums:-5th,+5th), `telekinetic-exoskeleton` (exact on telekinesis recall=0.6972 neg:-not) |
| `teamwork-feats` | 3 | `cooperative-reanimate` (exact on death neg:-instead), `cumulative-nimbus` (exact on weather recall=0.9032 nums:-one,5 -> +5), `twilight-adept` (exact on dark nums:+second,+first) |
| `eliciter` | 2 | `dynopathy` (exact on sphere-focused-feats nums:+5th,-5th), `sphere-focus` (exact on mythic-spheres-3 recall=0.5957 nums:+once,+first neg:-not) |
| `fey-adept` | 2 | `shrouding-aegis` (exact on sphere-focused-feats recall=0.9442), `sphere-focus` (exact on mythic-spheres-3 recall=0.5957 nums:+once,+first neg:-not) |
| `general-feats` | 2 | `inspired-learning-improved` (exact on drawback-feats nums:+once), `oneiric-assault` (exact on mythic-spheres-3 recall=0.0116 nums:-10th,two -> 10th neg:neither -> no,-cannot) |
| `magical-items` | 2 | `area-bound` (exact on casting-traditions recall=0.1297 nums:-1,5 -> 20 neg:-only,-without), `capture-spell` (exact on item-creation-feats recall=0.604 nums:-10) |
| `nocturnus` | 2 | `whisper-of-night-cripple` (exact on enhancement recall=0.1098 nums:-6th,-one), `whisper-of-night-disorient` (exact on mana recall=0.1667 nums:-2nd,-one) |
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
