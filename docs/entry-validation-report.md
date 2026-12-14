# Per-Entry Wikidot Archive Validation Report

Deterministic single-core comparison of every in-scope item in `docs/wikidot-inventory.json` against its matched Markdown file in `src/content/` and source block in the Wikidot archive. Each entry's machine-readable proof record (`sourceHash`, `entryHash`, `sourceLine`, token recall/precision, changed numbers/negations, and raw markup leaks) is stored in [`docs/entry-validation-proof.jsonl`](./entry-validation-proof.jsonl). Hashes are 16-hex-character SHA-256 digests.

## Executive Summary

| Verdict | Items | Share | Meaning |
|---|---:|---:|---|
| **exact** | 18295 | 93.4% | 100% ordered token match, zero number/negation/markup issues |
| **equivalent** | 303 | 1.5% | 100% rules match after moved frontmatter metadata or structured check |
| **minor-drift** | 393 | 2.0% | >=95% recall (>=90% standalone precision), zero number/negation/markup issues |
| **mismatch** | 587 | 3.0% | Missing/extra text, changed number/dice/level, changed negation, or raw markup leak |
| **missing** | 10 | 0.1% | No matched file on disk |
| **unlocated** | 3 | 0.0% | Archive source block could not be located cleanly for automated diff |
| **Total evaluated** | **19591** | **100.0%** | Across **709** in-scope Wikidot archive pages |

- **Validated without rule-altering defects (`exact` + `equivalent` + `minor-drift`):** **18991** of **19591** (96.9%).
- **Original Wikidot self-conflicts (`exactOnPage` set):** **237** `mismatch` and **159** `minor-drift` entries already match another Wikidot archive page `exact`/`equivalent`. Those entries reflect conflicting text between two pages on the original Wikidot site.
- **True repo/converter drift (excluding original-wiki self-conflicts):** **350** `mismatch` (1.8%) and **234** `minor-drift` (1.2%).
- **Coverage boundary:** `docs/wikidot-inventory.json` maps **12080** of **16200** Wikidot-sourced live Markdown files (**16542** total live files in `src/content/`, including **342** non-Wikidot files: `*/tags/*.md`, `*/pf1e/classes/*.md`, and the 4 site editorial articles). The remaining **4120** unindexed Wikidot-sourced live files (mostly Original Spheres of Power `old-*.txt` counterparts and multi-edition siblings) remain outside this per-item proof file.

## Mismatch Breakdown by Cause

A single mismatch entry can trigger more than one cause.

| Cause | Entries |
|---|---:|
| Recall below 95% (missing source words) | 342 |
| Standalone/section precision below 90% (>=5 extra words) | 333 |
| Changed numbers, dice, levels, or signs | 382 |
| Changed or dropped negation / polarity words | 254 |
| Raw Wikidot markup or `*Source:*` leaks in body | 0 |

## Breakdown by Comparison Mode

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `none` | 0 | 0 | 0 | 0 | 10 | 3 | **13** |
| `page-root` | 5 | 102 | 0 | 0 | 0 | 0 | **107** |
| `shared-section` | 6587 | 0 | 48 | 58 | 0 | 0 | **6693** |
| `shared-window` | 402 | 2 | 13 | 53 | 0 | 0 | **470** |
| `standalone` | 11301 | 95 | 329 | 475 | 0 | 0 | **12200** |
| `structured` | 0 | 104 | 3 | 1 | 0 | 0 | **108** |

## Breakdown by System

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `champions` | 2308 | 19 | 31 | 42 | 0 | 0 | **2400** |
| `guile` | 2643 | 14 | 34 | 68 | 0 | 0 | **2759** |
| `might` | 3753 | 6 | 41 | 70 | 2 | 0 | **3872** |
| `multi` | 2336 | 3 | 13 | 8 | 6 | 0 | **2366** |
| `pf1e` | 233 | 1 | 2 | 10 | 0 | 0 | **246** |
| `power` | 7022 | 260 | 272 | 389 | 2 | 3 | **7948** |

## Breakdown by Category

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `archetype` | 3502 | 99 | 42 | 115 | 0 | 0 | **3758** |
| `bestiary` | 172 | 0 | 2 | 2 | 0 | 0 | **176** |
| `class` | 3097 | 25 | 36 | 110 | 2 | 0 | **3270** |
| `class-options` | 363 | 1 | 4 | 4 | 0 | 0 | **372** |
| `class-subpage` | 38 | 0 | 0 | 0 | 0 | 0 | **38** |
| `example-build` | 15 | 0 | 2 | 1 | 0 | 0 | **18** |
| `fcb` | 109 | 0 | 0 | 0 | 0 | 0 | **109** |
| `feats` | 1075 | 0 | 116 | 129 | 0 | 0 | **1320** |
| `guide` | 94 | 0 | 5 | 7 | 0 | 0 | **106** |
| `items` | 923 | 0 | 9 | 13 | 0 | 0 | **945** |
| `oaths` | 63 | 0 | 0 | 0 | 0 | 0 | **63** |
| `other` | 4 | 0 | 0 | 0 | 0 | 0 | **4** |
| `prestige-class` | 150 | 9 | 1 | 6 | 0 | 0 | **166** |
| `races` | 358 | 0 | 3 | 3 | 0 | 0 | **364** |
| `rules` | 2533 | 0 | 72 | 99 | 6 | 3 | **2713** |
| `sphere` | 5192 | 12 | 88 | 98 | 2 | 0 | **5392** |
| `templates` | 55 | 0 | 0 | 0 | 0 | 0 | **55** |
| `traditions` | 552 | 157 | 13 | 0 | 0 | 0 | **722** |

## Top Pages by Repo/Converter Mismatch Count

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|
| `conduit` | 11 | `conduit-cognizance-evolve-dweomer-augment-comprehension-any-wondrous-item-that-occupies-the-eyes-slot` (recall=0.9286), `conduit-cognizance-protoarcanum-genesis-of-form-mind-or-divination-sphere-or-divination-or-enchantment-spell` (recall=0.8571), `conduit-concordance-protoarcanum-thaumic-dissolution-mana-nature-or-weather-sphere-a-transmutation-spell-or-possesses-a-universal-aura` (recall=0.9045) |
| `advanced-talents` | 9 | `cacaphonic-clap` (recall=0.9315), `costly-creation` (recall=0.9215 nums:-15th,+15th), `extreme-transformation` (recall=0.8627) |
| `mastermind` | 7 | `11th-level` (recall=0.4053 nums:-11th,-two neg:-no), `14th-level` (recall=0.3736 nums:-14th,-one neg:-cannot), `17th-level` (recall=0.4588 nums:-17th,-30 neg:-not) |
| `alchemy` | 6 | `academic-enhancer` (recall=0.6349 nums:+one,+1 neg:+not,+instead), `anesthetic-dosage` (recall=0.5254 nums:+2,twice -> 1 neg:+instead,+cannot), `concentration-aid` (recall=0.5319 nums:+1,-+1 neg:+not,+instead) |
| `courser` | 6 | `courser` (recall=0.6611 nums:meta:-first,meta:-one neg:-without,-not), `courser-fcb-any-race-gain-1-6-of-a-navigation` (nums:+1,+6), `courser-opportunistic-harry` |
| `dissident` | 6 | `defiance-and-harmony` (recall=0.5262 nums:-9,-+1 neg:-instead,-no), `fantasy-and-reality` (recall=0.758 nums:-9,-+1), `light-and-darkness` (recall=0.573 nums:-9,-+1 neg:-unless,-instead) |
| `technomancy` | 6 | `divine-techonology` (nums:+1,+one neg:+without), `glitch-manipulation` (recall=0.9464 nums:-one,+2), `harmonic-counter` (recall=0.72 nums:-11 neg:+no) |
| `thaumaturge` | 6 | `master-artisan` (recall=0.8667 nums:+1), `master-of-cosmos` (recall=0.9231), `master-of-death` (recall=0.8919) |
| `using-spheres-of-guile` | 6 | `anger-conditions` (recall=0.2172 nums:--1,--2 neg:-except,-cannot), `disorientation-conditions` (recall=0.1882 nums:-2,--2 neg:-not,-without), `spheres-variants` (nums:+1,+3) |
| `agent` | 5 | `agent-agent-conspiracies` (recall=0.3787 nums:-one,-2nd neg:-cannot,-without), `agent-agent-ploys` (recall=0.3681 nums:-one,-1st neg:-cannot,-except), `agent-conspiracy` (nums:+one,+2nd neg:+cannot,+without) |
| `dendrite` | 5 | `ancient-echoes`, `dendrite`, `grand-secrets` (nums:+one neg:+instead) |
| `herbalism` | 5 | `herbal-package` (recall=0.79 nums:-+2,-1 neg:-instead,-never), `horticulturist` (nums:+one neg:+only), `natural-sciences` (nums:+one neg:+only) |
| `blacksmith` | 4 | `blacksmith` (recall=0.7305 nums:-first), `blacksmith-acf-skilled-tinkerer` (nums:+first), `blacksmith-crafting-competence` |
| `equipment-sphere` | 4 | `cavalry-ready` (recall=0.7727), `goblin-heritage` (recall=0.8667), `two-handed-combat` (recall=0.8691 nums:-two,-1) |
| `kingking` | 4 | `kingking` (recall=0.06 nums:-1,-+0 neg:+not), `kingking-courtier` (neg:+not,+unless), `kingking-noble-assent` (nums:+first) |
| `magical-items` | 4 | `item-base-power-creation` (recall=0.8367), `item-base-power-divination` (neg:+instead), `item-base-power-enhancement` (nums:1 -> +1) |
| `pactmage` | 4 | `celestial-pact` (nums:+2nd,++1), `infernal-pact` (nums:+2nd,+1), `pactmage` |
| `venator` | 4 | `blended-training` (recall=0.931), `harrying-traps` (recall=0.9286), `tandem-harry` (recall=0.9481) |
| `armiger` | 3 | `armiger` (recall=0.5465 nums:-first), `armiger-technical-fluidity`, `armiger-technical-variety` |
| `commander` | 3 | `commander` (recall=0.6855 nums:-first), `commander-advanced-tactician`, `commander-logistic-specialty` (nums:+one neg:+only) |
| `conscript` | 3 | `conscript` (recall=0.731 nums:-first), `conscript-sphere-barroom` (recall=0.6277 nums:-3rd,-1), `conscript-sphere-gladiator` (recall=0.6017 nums:-3rd,-8th) |
| `creation` | 3 | `corp-criadhach` (recall=0.6963 nums:-1,-20), `create` (neg:+not), `falling-weapons` (recall=0 neg:-instead,-not) |
| `crimson-dancer` | 3 | `crimson-tempest` (recall=0.5345 nums:-1st,-5th neg:-only,-without), `hemolytic-arts` (nums:+once,+10 neg:+unless,+only), `primeval` (recall=0.5445 nums:-one,-1st neg:-never,-instead) |
| `divination` | 3 | `detect-thoughts` (recall=0.5909 nums:-second), `divination` (recall=0.1333 nums:-5 neg:-not), `divine` (nums:+1,+1d6 neg:+not,+cannot) |
| `faction` | 3 | `retainer-package` (nums:+one,++2 neg:+not,+only), `social-clout` (nums:-2,-200), `the-faction-sphere-and-wealth` (nums:+one,+500 neg:+not,+except) |
| `fallen-fey` | 3 | `fallen-fey` (nums:+one,+1d6 neg:+never,+unless), `fey-link` (nums:+one,+1 neg:+not,+only), `nature-connection` (recall=0 nums:-+1,-one) |
| `fey-adept` | 3 | `create-reality` (recall=0.7802 nums:-1,-two neg:-not,-without), `shadowmark` (recall=0.877), `shadowstuff` (recall=0.3606 nums:-1,-5th neg:-except,-only) |
| `necros` | 3 | `necros-advanced-fleshcraft-ex` (recall=0.1101 nums:-1,-30 neg:-only,-not), `necros-corpse-puppet-ex` (nums:+1st,+2 neg:+not,+cannot), `necros-fleshcraft-ex` (recall=0.3522 nums:-20,-4 neg:-only,-not) |
| `super-soldier` | 3 | `exploit-opening-ex` (nums:+one), `personal-battery-use-powered-rage-1-battery` (nums:+17th,+2 neg:+instead), `super-soldier` (recall=0.5926) |
| `technician` | 3 | `technician` (recall=0.7892 nums:-first), `technician-improved-suit` (nums:+one,+1 neg:+cannot,+only), `technician-list-of-technical-insights` (nums:+one,++1 neg:+unless,+only) |

## Original Wikidot Self-Conflicts (Exact on Canonical Page)

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|
| `advanced-talents` | 78 | `affix` (exact on telekinesis), `alternate-divinations-advanced` (exact on divination recall=0.6222 nums:-1st,-30 neg:-not,+only), `antimagic-aegis` (exact on enhancement nums:+1st) |
| `sphere-focused-feats` | 73 | `alloy-creation` (exact on creation recall=0.5843 nums:+one,-twice neg:-not,+not), `anemic-wounds` (exact on death recall=0.9351), `backdoor-control` (exact on mind) |
| `dual-sphere-feats` | 21 | `beam-propulsion` (exact on light recall=0.75 nums:-one), `benevolence` (exact on life), `deep-cover` (exact on alteration recall=0.4211 nums:-20 neg:+no) |
| `technomancy` | 6 | `hard-wired-sprite` (exact on gizmo-feats recall=0.7416), `heavy-weapon-training` (exact on equipment-sphere recall=0.5714), `incompatible-energies` (exact on casting-traditions recall=0.1786 nums:+half,+1 neg:+instead,-not) |
| `necrosis-feats` | 5 | `cold-heart` (exact on death nums:++1), `deadened-flesh` (exact on death nums:++1), `hemomancy` (exact on death nums:++1) |
| `combat-feats` | 4 | `energy-snake` (exact on destruction nums:2 -> 1,-1 neg:-instead), `improved-chain-blast` (exact on destruction recall=0.8816), `perpetual-sphere` (exact on destruction neg:+not) |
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
| `elementalist` | 1 | `sphere-focus` (exact on mythic-spheres-3 recall=0.5957 nums:+once,+first neg:-not) |
| `equipment` | 1 | `lightning-rod` (exact on weather recall=0.1158 nums:-50,-2 neg:-not,-instead) |
