# Per-Entry Wikidot Archive Validation Report

Deterministic single-core comparison of every in-scope item in `docs/wikidot-inventory.json` against its matched Markdown file in `src/content/` and source block in the Wikidot archive. Each entry's machine-readable proof record (`sourceHash`, `entryHash`, `sourceLine`, token recall/precision, changed numbers/negations, and raw markup leaks) is stored in [`docs/entry-validation-proof.jsonl`](./entry-validation-proof.jsonl). Hashes are 16-hex-character SHA-256 digests.

## Executive Summary

| Verdict | Items | Share | Meaning |
|---|---:|---:|---|
| **exact** | 27357 | 88.1% | 100% ordered token match, zero number/negation/markup issues |
| **equivalent** | 535 | 1.7% | 100% rules match after moved frontmatter metadata or structured check |
| **minor-drift** | 922 | 3.0% | >=95% recall (>=90% standalone precision), zero number/negation/markup issues |
| **mismatch** | 2145 | 6.9% | Missing/extra text, changed number/dice/level, changed negation, or raw markup leak |
| **missing** | 40 | 0.1% | No matched file on disk |
| **unlocated** | 43 | 0.1% | Archive source block could not be located cleanly for automated diff |
| **Total evaluated** | **31042** | **100.0%** | Across **998** in-scope Wikidot archive pages |

- **Validated without rule-altering defects (`exact` + `equivalent` + `minor-drift`):** **28814** of **31042** (92.8%).
- **Original Wikidot self-conflicts (`exactOnPage` set):** **1526** `mismatch` and **640** `minor-drift` entries already match another Wikidot archive page `exact`/`equivalent`. Those entries reflect conflicting text between two pages on the original Wikidot site.
- **True repo/converter drift (excluding original-wiki self-conflicts):** **619** `mismatch` (2.0%) and **282** `minor-drift` (0.9%).
- **Coverage boundary:** `docs/wikidot-inventory.json` maps **16138** of **16200** Wikidot-sourced live Markdown files (**16542** total live files in `src/content/`, including **342** non-Wikidot files: `*/tags/*.md`, `*/pf1e/classes/*.md`, and the 4 site editorial articles). The remaining **62** unreferenced Wikidot-sourced live files remain outside this per-item proof file.

## Mismatch Breakdown by Cause

A single mismatch entry can trigger more than one cause.

| Cause | Entries |
|---|---:|
| Recall below 95% (missing source words) | 1628 |
| Standalone/section precision below 90% (>=5 extra words) | 976 |
| Changed numbers, dice, levels, or signs | 1310 |
| Changed or dropped negation / polarity words | 921 |
| Raw Wikidot markup or `*Source:*` leaks in body | 0 |

## Breakdown by Comparison Mode

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `none` | 0 | 0 | 0 | 0 | 40 | 43 | **83** |
| `page-root` | 57 | 280 | 0 | 1 | 0 | 0 | **338** |
| `shared-section` | 8880 | 0 | 71 | 170 | 0 | 0 | **9121** |
| `shared-window` | 2516 | 6 | 141 | 493 | 0 | 0 | **3156** |
| `standalone` | 15904 | 105 | 707 | 1430 | 0 | 0 | **18146** |
| `structured` | 0 | 144 | 3 | 51 | 0 | 0 | **198** |

## Breakdown by System

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `champions` | 2629 | 30 | 34 | 47 | 0 | 8 | **2748** |
| `guile` | 2648 | 14 | 34 | 70 | 0 | 0 | **2766** |
| `might` | 3949 | 9 | 50 | 86 | 2 | 6 | **4102** |
| `multi` | 3185 | 3 | 14 | 107 | 6 | 13 | **3328** |
| `pf1e` | 429 | 1 | 3 | 17 | 0 | 0 | **450** |
| `power` | 14517 | 478 | 787 | 1818 | 32 | 16 | **17648** |

## Breakdown by Category

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `archetype` | 5812 | 277 | 84 | 154 | 0 | 14 | **6341** |
| `bestiary` | 228 | 0 | 6 | 3 | 0 | 0 | **237** |
| `class` | 4009 | 35 | 59 | 181 | 24 | 4 | **4312** |
| `class-options` | 571 | 1 | 2 | 4 | 0 | 0 | **578** |
| `class-subpage` | 38 | 0 | 0 | 0 | 0 | 0 | **38** |
| `example-build` | 17 | 0 | 2 | 4 | 0 | 0 | **23** |
| `fcb` | 109 | 0 | 0 | 0 | 0 | 0 | **109** |
| `feats` | 2286 | 0 | 180 | 290 | 0 | 0 | **2756** |
| `guide` | 98 | 0 | 4 | 9 | 0 | 1 | **112** |
| `items` | 1559 | 0 | 17 | 73 | 0 | 3 | **1652** |
| `oaths` | 63 | 0 | 0 | 0 | 0 | 0 | **63** |
| `other` | 4 | 0 | 0 | 0 | 0 | 0 | **4** |
| `prestige-class` | 263 | 15 | 4 | 11 | 0 | 0 | **293** |
| `races` | 502 | 0 | 2 | 2 | 0 | 0 | **506** |
| `rules` | 3602 | 0 | 119 | 257 | 8 | 19 | **4005** |
| `sphere` | 7368 | 23 | 417 | 1030 | 7 | 2 | **8847** |
| `templates` | 98 | 0 | 0 | 0 | 0 | 0 | **98** |
| `traditions` | 730 | 184 | 26 | 127 | 1 | 0 | **1068** |

## Top Pages by Repo/Converter Mismatch Count

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|
| `old-alteration` | 31 | `acid-spit` (recall=0.9286 nums:1 -> +1), `altitude-immunity` (recall=0.8571 nums:1 -> +1), `belated-shift` |
| `casting-traditions-2` | 27 | `addled` (nums:++1,+6), `artificery`, `bardic-magic` (recall=0.3548 nums:meta:-+1 neg:-instead) |
| `nature` | 27 | `acid-rain` (recall=0.6818 neg:-not), `aggravating-vegetation` (recall=0.7862 nums:-10,--4 neg:-not,+not), `air-ball` (recall=0.2019 nums:-200,-20 neg:+not,-only) |
| `old-casting-traditions` | 18 | `addled`, `apothecaries`, `ascetics` |
| `old-mythic-spheres` | 13 | `1st-tier-universal-path-abilities` (nums:+6,+3rd neg:+not,+cannot), `3rd-tier-universal-path-abilities` (nums:+one,+twice neg:+not,+without), `contingency-mythic` (recall=0.1636 nums:-1,-half neg:+not) |
| `conduit` | 11 | `conduit-cognizance-evolve-dweomer-augment-comprehension-any-wondrous-item-that-occupies-the-eyes-slot` (recall=0.9286), `conduit-cognizance-protoarcanum-genesis-of-form-mind-or-divination-sphere-or-divination-or-enchantment-spell` (recall=0.8571), `conduit-concordance-protoarcanum-thaumic-dissolution-mana-nature-or-weather-sphere-a-transmutation-spell-or-possesses-a-universal-aura` (recall=0.9045) |
| `old-wild-magic` | 11 | `cantrip-wild-magic` (nums:+100), `cantrip-wild-magic-table` (nums:+100), `major-event-table` (nums:+100) |
| `advanced-talents` | 9 | `cacaphonic-clap` (recall=0.9315), `costly-creation` (recall=0.9215 nums:-15th,+15th), `extreme-transformation` (recall=0.8627) |
| `old-aristeia-feats` | 9 | `dimensional-pursuit-aristeia` (recall=0.8384 neg:-not), `enduring-aristeia-aristeia` (recall=0.568 nums:+1 neg:-cannot), `heroic-perseverance-aristeia` (recall=0.4844 nums:+1,-one) |
| `marvelous-items-2` | 7 | `blood-bath-minor-artifact` (nums:10th -> 10), `divine-notebook-major-artifact` (nums:22th -> 22,+1), `divine-notebook-major-artifact` (nums:+1) |
| `mastermind` | 7 | `11th-level` (recall=0.4053 nums:-11th,-two neg:-no), `14th-level` (recall=0.3736 nums:-14th,-one neg:-cannot), `17th-level` (recall=0.4588 nums:-17th,-30 neg:-not) |
| `old-magical-items` | 7 | `cantrips` (nums:+20), `important-note` (recall=0.8767), `intelligent-item-alignment` (nums:+1) |
| `technomancy` | 7 | `glitch-manipulation` (recall=0.9464 nums:-one,+2), `harmonic-counter` (recall=0.66 nums:-11), `harmonic-counter` (recall=0.8 nums:-11 neg:+no) |
| `alchemy` | 6 | `academic-enhancer` (recall=0.6349 nums:+one,+1 neg:+not,+instead), `anesthetic-dosage` (recall=0.5254 nums:+2,twice -> 1 neg:+instead,+cannot), `concentration-aid` (recall=0.5319 nums:+1,-+1 neg:+not,+instead) |
| `courser` | 6 | `courser` (recall=0.6611 nums:meta:-first,meta:-one neg:-without,-not), `courser-fcb-any-race-gain-1-6-of-a-navigation` (nums:+1,+6), `courser-opportunistic-harry` |
| `dissident` | 6 | `defiance-and-harmony` (recall=0.5262 nums:-9,-+1 neg:-instead,-no), `fantasy-and-reality` (recall=0.758 nums:-9,-+1), `light-and-darkness` (recall=0.573 nums:-9,-+1 neg:-unless,-instead) |
| `old-marvelous-items` | 6 | `divine-notebook` (nums:+1,+2), `foci-of-the-diviner` (nums:+1), `origami-charm` (recall=0.0958 nums:-19,-17 neg:-not) |
| `old-technomancy` | 6 | `harmonic-counter` (recall=0.66 nums:-11), `harmonic-counter` (recall=0.8 nums:-11 neg:+no), `incanter-sphere-specialization` (recall=0.262 nums:1st -> 3rd,-one neg:-cannot,+no) |
| `using-spheres-of-guile` | 6 | `anger-conditions` (recall=0.2172 nums:--1,--2 neg:-except,-cannot), `disorientation-conditions` (recall=0.1882 nums:-2,--2 neg:-not,-without), `spheres-variants` (nums:+1,+3) |
| `agent` | 5 | `agent-agent-conspiracies` (recall=0.3787 nums:-one,-2nd neg:-cannot,-without), `agent-agent-ploys` (recall=0.3681 nums:-one,-1st neg:-cannot,-except), `agent-conspiracy` (nums:+one,+2nd neg:+cannot,+without) |
| `herbalism` | 5 | `herbal-package` (recall=0.79 nums:-+2,-1 neg:-instead,-never), `horticulturist` (nums:+one neg:+only), `natural-sciences` (nums:+one neg:+only) |
| `incanter` | 5 | `incanter-fey-servant-2-specialization-points` (recall=0.8134), `incanter-sphere-specialization-blood` (recall=0.5142 nums:+1,+2 neg:+not,-without), `incanter-sphere-specialization-fallen-fey` (recall=0.4545 nums:-3rd,+half neg:-only) |
| `old-mind` | 5 | `greater-charm` (recall=0.1818 nums:+two,+one neg:+only,only -> not), `greater-cloud` (recall=0.2439), `lesser-charm` (recall=0.1667 neg:-no,+cannot) |
| `old-shifter` | 5 | `home-in-the-underground-ex-requires-shifter-6` (recall=0 nums:-15), `living-death-su-requires-shifter-14-undead-kin` (recall=0.878 neg:-no), `poison-ex-requires-shifter-6` (recall=0.8451 nums:+first) |
| `warp` | 5 | `divining-beacon` (recall=0.9259), `flash-warp` (neg:-only), `stasis-storage` (recall=0.9417) |
| `blacksmith` | 4 | `blacksmith` (recall=0.7305 nums:-first), `blacksmith-acf-skilled-tinkerer` (nums:+first), `blacksmith-crafting-competence` |
| `divination` | 4 | `detect-thoughts` (recall=0.5909 nums:-second), `divination` (recall=0.1333 nums:-5 neg:-not), `divine` (nums:+1,+1d6 neg:+not,+cannot) |
| `dragoon-class` | 4 | `dragoon-drake-companion` (nums:+one,+first neg:+not,+only), `dragoon-mount` (recall=0.3333 nums:+1st,+one), `dragoon-mount` (recall=0.3333 nums:+1st,+one) |
| `equipment-sphere` | 4 | `cavalry-ready` (recall=0.7727), `goblin-heritage` (recall=0.8667), `two-handed-combat` (recall=0.8691 nums:-two,-1) |
| `kingking` | 4 | `kingking` (recall=0.06 nums:-1,-+0 neg:+not), `kingking-courtier` (neg:+not,+unless), `kingking-noble-assent` (nums:+first) |

## Original Wikidot Self-Conflicts (Exact on Canonical Page)

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|
| `advanced-talents` | 109 | `adaptation` (exact on protection recall=0.3846 nums:+one), `affix` (exact on telekinesis), `alternate-divinations-advanced` (exact on divination recall=0.6222 nums:-1st,-30 neg:-not,+only) |
| `polished-dark` | 94 | `aura-of-mystery` (exact on dark recall=0.3226 neg:-except,cannot -> no), `aura-of-mystery` (exact on old-sphere-focused-feats recall=0.3065 neg:-except,cannot -> no), `black-spot` (exact on old-casting-traditions recall=0.6182 neg:+only,+cannot) |
| `sphere-focused-feats` | 76 | `alloy-creation` (exact on creation recall=0.5843 nums:+one,-twice neg:-not,+not), `anemic-wounds` (exact on death recall=0.9351), `backdoor-control` (exact on mind) |
| `casting-traditions` | 66 | `black-spot` (exact on old-casting-traditions neg:+cannot), `bound-creature` (exact on old-casting-traditions recall=0.6141 nums:+first,100 -> 400 neg:+not,-cannot), `caller` (exact on old-casting-traditions recall=0.8689 neg:+not) |
| `destruction` | 64 | `adhesive-blast` (exact on old-destruction recall=0.7 nums:-one), `alkali-blast` (exact on old-destruction recall=0.8254 nums:+one neg:+only), `auspicious-admixture` (exact on old-admixture-feats recall=0.918) |
| `mythic-spheres-3` | 49 | `advanced-magic-training` (exact on general-feats recall=0.8824 nums:+1 neg:+not), `advanced-tactics` (exact on operative-feats recall=0.2909 nums:+4,+1d4 neg:+instead,+not), `aerial-trip` (exact on practitioner-feats recall=0.2857 nums:++5,+10 neg:+without,-only) |
| `enhancement` | 42 | `addictive-power` (exact on old-drawback-feats recall=0.9375), `alloy-enhancement` (exact on old-sphere-focused-feats recall=0.9492), `animate-tornado` (exact on dual-sphere-feats recall=0.9161) |
| `war` | 41 | `aggressive-momentum` (exact on old-war recall=0.9111 nums:three -> 3 neg:-not), `battlefield-tactics` (exact on old-squadron-feats recall=0.9091), `call-to-arms` (exact on old-war recall=0.6531 nums:-one,+second neg:-not,+not) |
| `alteration` | 38 | `aberrant-body` (exact on old-alteration recall=0.9453 nums:+1 -> 1,5 -> +5), `bully` (exact on old-alteration recall=0.9011 nums:+5,+10 neg:+not), `cursed-form` (exact on old-sphere-focused-feats recall=0.7683 nums:+5th,-5th neg:-not,-only) |
| `illusion` | 38 | `aura-engineering` (exact on dual-sphere-feats recall=0.8774), `blur` (exact on old-illusion recall=0.4394 nums:-once neg:-only,-not), `blurred-boundary` (exact on dual-sphere-feats recall=0.9421) |
| `combat-feats` | 37 | `aligned-attacks` (exact on old-combat-feats nums:+5th,-5th), `calculated-shot` (exact on old-combat-feats recall=0.7091), `counterspelling-strike` (exact on old-combat-feats recall=0.8704 nums:-+5) |
| `death` | 34 | `anemic-wounds` (exact on old-sphere-focused-feats recall=0.9231), `between-two-worlds` (exact on necrosis-feats nums:-+1), `channeled-detonation` (exact on old-sphere-focused-feats nums:+5th,-5th) |
| `nature-2` | 34 | `alloy-creation` (exact on old-sphere-focused-feats recall=0.5843 nums:-one,+twice neg:+not,-not), `alloy-enhancement` (exact on old-sphere-focused-feats recall=0.9492), `alloy-telekinesis` (exact on old-sphere-focused-feats recall=0.9176) |
| `telekinesis` | 32 | `acceleration` (exact on old-telekinesis recall=0.9286), `affix` (exact on advanced-talents recall=0.8393), `alloy-telekinesis` (exact on old-sphere-focused-feats recall=0.9176) |
| `dark` | 30 | `body-double` (exact on old-sphere-focused-feats recall=0.9195), `clinging-darkness` (exact on old-dark recall=0.75), `dappled-shadows` (exact on old-dark recall=0.8916) |
| `fallen-fey` | 30 | `aelfwine` (exact on old-fallen-fey neg:+not), `banish-to-faerie` (exact on old-fallen-fey), `beastward` (exact on old-fallen-fey recall=0.9164) |
| `creation` | 29 | `alchemical-creation` (exact on old-creation recall=0.6937 nums:-5th,+5 neg:-no,-cannot), `alloy-creation` (exact on old-sphere-focused-feats recall=0.5843 nums:-one,+twice neg:+not,-not), `costly-creation` (exact on old-advanced-talents recall=0.931) |
| `weather` | 29 | `animate-tornado` (exact on dual-sphere-feats recall=0.9161), `barometric-mantle` (exact on old-weather neg:+instead), `black-ice` (exact on old-weather recall=0.9426) |
| `light` | 27 | `beam` (exact on old-light recall=0.6667 nums:+10,+80), `beam-propulsion` (exact on dual-sphere-feats recall=0.8298), `bend-radiance` (exact on old-light nums:1 -> one,+1 -> 5) |
| `old-technomancy` | 26 | `ai-transformation` (exact on technomancy recall=0.9324 nums:-10th,+10th), `ai-transformation-greater` (exact on technomancy recall=0.2515 nums:-15th,two -> 15th neg:-not,+not), `analyze` (exact on technomancy recall=0.9167 nums:half -> 1,+2) |
| `general-feats` | 22 | `advanced-magic-training` (exact on mythic-spheres-3 recall=0.1402 nums:-1 neg:-not), `aeolian-flautist` (exact on old-general-feats recall=0.7917), `armorist-trick` (exact on old-general-feats nums:+once) |
| `dual-sphere-feats` | 21 | `beam-propulsion` (exact on light recall=0.75 nums:-one), `benevolence` (exact on life), `deep-cover` (exact on alteration recall=0.4211 nums:-20 neg:+no) |
| `life` | 20 | `affliction` (exact on old-life recall=0.2845 nums:-half,-1d6 neg:-no,-cannot), `artificers-healing` (exact on old-technomancy recall=0.7624 neg:-only,-not), `benevolence` (exact on dual-sphere-feats recall=0.9107) |
| `blood` | 19 | `absorb-blood` (exact on old-blood neg:+never,+nor), `bleed` (exact on old-blood recall=0.9298), `blood-potion` (exact on old-sphere-focused-feats recall=0.8308) |
| `conjuration` | 18 | `armory` (exact on companion-feats recall=0.7576), `call-the-departed` (exact on old-conjuration recall=0.7831 nums:-0 neg:-without), `constructed` (exact on old-conjuration recall=0.9359 nums:+one) |
| `divination` | 18 | `alternate-divinations-advanced` (exact on advanced-talents recall=0.3713 nums:-1st,-one neg:-only,-not), `aura-engineering` (exact on dual-sphere-feats recall=0.8774), `detect-spellcaster` (exact on old-divination recall=0.9 neg:-not) |
| `squadron-feats` | 18 | `battlefield-tactics` (exact on old-squadron-feats recall=0.9091), `close-formation` (exact on old-squadron-feats recall=0.7879), `focused-fire-tactics` (exact on old-squadron-feats recall=0.8039) |
| `technomancy` | 18 | `ai-transformation` (exact on old-technomancy recall=0.902 nums:+10th,-10th), `ai-transformation-greater` (exact on old-technomancy recall=0.1277 nums:-15th,-15000 neg:-not,-cannot), `artificers-healing` (exact on old-technomancy recall=0.7624 neg:-only,-not) |
| `warp` | 18 | `blink` (exact on old-warp nums:5 -> +5), `cosmologist` (exact on old-sphere-focused-feats recall=0.8889 nums:-15,+15), `create-gap` (exact on old-warp recall=0.552 nums:-1d6,-100 neg:-no) |
| `fate` | 16 | `compel-possessor` (exact on advanced-talents recall=0.8649), `consecrated-ground` (exact on advanced-talents recall=0.9231), `consequences` (exact on old-fate recall=0.8649 nums:-once,-+1) |
