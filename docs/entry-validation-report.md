# Per-Entry Wikidot Archive Validation Report

Deterministic single-core comparison of every in-scope item in `docs/wikidot-inventory.json` against its matched Markdown file in `src/content/` and source block in the Wikidot archive. Each entry's machine-readable proof record (`sourceHash`, `entryHash`, `sourceLine`, token recall/precision, changed numbers/negations, and raw markup leaks) is stored in [`docs/entry-validation-proof.jsonl`](./entry-validation-proof.jsonl). Hashes are 16-hex-character SHA-256 digests.

## Executive Summary

| Verdict | Items | Share | Meaning |
|---|---:|---:|---|
| **exact** | 27303 | 89.7% | 100% ordered token match, zero number/negation/markup issues |
| **equivalent** | 769 | 2.5% | 100% rules match after moved frontmatter metadata or structured check |
| **minor-drift** | 888 | 2.9% | >=95% recall (>=90% standalone precision), zero number/negation/markup issues |
| **mismatch** | 1466 | 4.8% | Missing/extra text, changed number/dice/level, changed negation, or raw markup leak |
| **missing** | 1 | 0.0% | No matched file on disk |
| **unlocated** | 1 | 0.0% | Archive source block could not be located cleanly for automated diff |
| **Total evaluated** | **30428** | **100.0%** | Across **998** in-scope Wikidot archive pages |

- **Validated without rule-altering defects (`exact` + `equivalent` + `minor-drift`):** **28960** of **30428** (95.2%).
- **Original Wikidot self-conflicts (`exactOnPage` set):** **1230** `mismatch` and **608** `minor-drift` entries already match another Wikidot archive page `exact`/`equivalent`. Those entries reflect conflicting text between two pages on the original Wikidot site.
- **True repo/converter drift (excluding original-wiki self-conflicts):** **236** `mismatch` (0.8%) and **280** `minor-drift` (0.9%).
- **Coverage boundary:** `docs/wikidot-inventory.json` maps **16207** of **17610** Wikidot-sourced live Markdown files (**17954** total live files in `src/content/`, including **344** non-Wikidot files: `*/tags/*.md`, `*/pf1e/classes/*.md`, and the 4 site editorial articles). The remaining **1403** unreferenced Wikidot-sourced live files remain outside this per-item proof file.

## Mismatch Breakdown by Cause

A single mismatch entry can trigger more than one cause.

| Cause | Entries |
|---|---:|
| Recall below 95% (missing source words) | 1211 |
| Standalone/section precision below 90% (>=5 extra words) | 563 |
| Changed numbers, dice, levels, or signs | 811 |
| Changed or dropped negation / polarity words | 518 |
| Raw Wikidot markup or `*Source:*` leaks in body | 0 |

## Breakdown by Comparison Mode

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `none` | 0 | 0 | 0 | 0 | 1 | 1 | **2** |
| `page-root` | 57 | 280 | 0 | 1 | 0 | 0 | **338** |
| `shared-section` | 9016 | 24 | 72 | 91 | 0 | 0 | **9203** |
| `shared-window` | 2300 | 66 | 135 | 369 | 0 | 0 | **2870** |
| `standalone` | 15930 | 244 | 678 | 991 | 0 | 0 | **17843** |
| `structured` | 0 | 152 | 3 | 14 | 0 | 0 | **169** |
| `trait-container` | 0 | 3 | 0 | 0 | 0 | 0 | **3** |

## Breakdown by System

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `champions` | 2615 | 76 | 25 | 16 | 0 | 0 | **2732** |
| `guile` | 2660 | 44 | 34 | 20 | 0 | 0 | **2758** |
| `might` | 3968 | 34 | 54 | 35 | 0 | 0 | **4091** |
| `multi` | 3200 | 7 | 13 | 16 | 0 | 0 | **3236** |
| `pf1e` | 430 | 9 | 3 | 5 | 0 | 0 | **447** |
| `power` | 14430 | 599 | 759 | 1374 | 1 | 1 | **17164** |

## Breakdown by Category

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `archetype` | 5715 | 417 | 86 | 75 | 0 | 0 | **6293** |
| `bestiary` | 229 | 0 | 6 | 2 | 0 | 0 | **237** |
| `class` | 4015 | 72 | 46 | 110 | 0 | 0 | **4243** |
| `class-options` | 572 | 1 | 2 | 0 | 0 | 0 | **575** |
| `class-subpage` | 37 | 0 | 0 | 1 | 0 | 0 | **38** |
| `example-build` | 15 | 2 | 0 | 1 | 0 | 0 | **18** |
| `fcb` | 93 | 0 | 8 | 8 | 0 | 0 | **109** |
| `feats` | 2266 | 4 | 179 | 230 | 1 | 0 | **2680** |
| `guide` | 98 | 0 | 5 | 3 | 0 | 0 | **106** |
| `items` | 1545 | 3 | 11 | 61 | 0 | 0 | **1620** |
| `oaths` | 63 | 0 | 0 | 0 | 0 | 0 | **63** |
| `other` | 4 | 0 | 0 | 0 | 0 | 0 | **4** |
| `prestige-class` | 266 | 24 | 3 | 12 | 0 | 0 | **305** |
| `races` | 501 | 2 | 3 | 3 | 0 | 0 | **509** |
| `rules` | 3623 | 4 | 116 | 126 | 0 | 1 | **3870** |
| `sphere` | 7439 | 50 | 400 | 764 | 0 | 0 | **8653** |
| `templates` | 98 | 0 | 0 | 0 | 0 | 0 | **98** |
| `traditions` | 724 | 190 | 23 | 70 | 0 | 0 | **1007** |

## Top Pages by Repo/Converter Mismatch Count

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|
| `old-spell-engines` | 19 | `apprentices-first-wand` (recall=0.9138 nums:+1,-1), `basic-wand` (recall=0.8605 nums:+1,-1 neg:+not), `dungeoneers-box` (nums:8 -> 8th) |
| `old-casting-traditions` | 12 | `addled`, `apothecaries`, `ascetics` |
| `old-spheres-archwizard` | 11 | `arcane-servant-su` (recall=0.8704), `archwizardry-ex` (recall=0.8925 nums:2 -> two,1 -> one), `bypass-spell-resistance-ex` (nums:+one) |
| `wands` | 11 | `apprentices-first-wand` (recall=0.9138 nums:+1,-1), `basic-wand` (recall=0.8605 nums:+1,-1 neg:+not), `firefighters-wand` (recall=0.9333 nums:+1,-1) |
| `practitioner-fcb-s` | 8 | `goblin-armiger` (recall=0.944 nums:+1,+3rd neg:+only), `goblin-blacksmith` (recall=0.944 nums:+1,+3rd neg:+only), `goblin-commander` (recall=0.944 nums:+1,+3rd neg:+only) |
| `old-broadcast-blade` | 7 | `blitzing-blade` (nums:+20th,-20), `broadcast` (nums:+2nd,+10), `broadcast-blade` (recall=0.1538) |
| `dissident` | 6 | `defiance-and-harmony` (recall=0.5262 nums:-9,-+1 neg:-instead,-no), `fantasy-and-reality` (recall=0.758 nums:-9,-+1), `light-and-darkness` (recall=0.573 nums:-9,-+1 neg:-unless,-instead) |
| `old-technomancy` | 5 | `harmonic-counter` (recall=0.66 nums:-11), `harmonic-counter` (recall=0.8 nums:-11 neg:+no), `incanter-sphere-specialization` (recall=0.262 nums:1st -> 3rd,-one neg:-cannot,+no) |
| `technomancy` | 5 | `glitch-manipulation` (recall=0.9464 nums:-one,+2), `harmonic-counter` (recall=0.66 nums:-11), `harmonic-counter` (recall=0.8 nums:-11 neg:+no) |
| `incanter` | 4 | `incanter-fey-servant-2-specialization-points` (recall=0.8134), `incanter-sphere-specialization-blood` (recall=0.5142 nums:+1,+2 neg:+not,-without), `incanter-sphere-specialization-fallen-fey` (recall=0.4545 nums:-3rd,+half neg:-only) |
| `old-fey-incarnate` | 4 | `fair-form` (recall=0.7333 nums:+one), `fey-apotheosis-ex` (nums:+one), `fey-incarnate-class-skills` (recall=0.5625) |
| `old-magical-items` | 4 | `cantrips` (nums:+20), `important-note` (recall=0.8767), `intelligent-item-powers` (nums:-1) |
| `herbalism` | 3 | `herbal-package` (recall=0.79 nums:-+2,-1 neg:-instead,-never), `remedy-package` (recall=0.4621 nums:-+2,-+1 neg:-instead), `remedy-talents` |
| `old-alternate-racial-traits` | 3 | `alraun` (recall=0 nums:1st -> half,+first neg:not -> only,without -> no), `cherufe` (recall=0 nums:+two,+one neg:+not,+no), `fenghuang` (recall=0 nums:25 -> one,+two neg:+not,+only) |
| `old-conjuration` | 3 | `guileful-companion` (nums:+one,+half neg:+not,+cannot), `summon` (nums:+1,+2 neg:+only,+not), `unwilling` (nums:+one,+half neg:+not,+cannot) |
| `old-dark` | 3 | `blot-talents` (recall=0.2383 nums:-1,-first neg:-not,-unless), `note-light-and-darkness` (recall=0.5786 nums:-10,-5 neg:-cannot,-without), `shadow-talents` (recall=0.343 nums:-1,-10 neg:-no,-except) |
| `old-death` | 3 | `curse-death` (recall=0.559 nums:-1d6,-twice neg:-not,-except), `dominion` (recall=0.0046 nums:-1,-0 neg:-only,-cannot), `lich-strike-ghost-strike` (recall=0.5541 nums:-2,+1 neg:+instead,+not) |
| `old-dimension-shifter` | 3 | `blink` (recall=0.8537), `dimension-shifter` (recall=0.3284 nums:-2nd,-1st neg:-instead), `ghostly-sight-su` (nums:3rd -> third) |
| `old-wild-magic` | 3 | `wild-magic` (nums:+1,+100 neg:-no,-unless), `wild-magic-core-rules` (nums:+1,+100 neg:-no,-unless), `wild-magic-drawback` (nums:+1,+100 neg:-no,-unless) |
| `warp` | 3 | `divining-beacon` (recall=0.9259), `flash-warp` (neg:-only), `stasis-storage` (recall=0.9417) |
| `alteration` | 2 | `shifting-disguise`, `web-mastery` (recall=0.9333) |
| `beastlord` | 2 | `beastlord` (recall=0.0897 nums:-1st), `beastlord` (recall=0.0769 nums:-1st) |
| `beastmastery` | 2 | `handle-animal` (recall=0.7197 nums:-5,-10 neg:-not,-only), `improved-animal-companion` (neg:+not) |
| `creation` | 2 | `create` (neg:+not), `falling-weapons` (recall=0 neg:-instead,-not) |
| `crimson-dancer` | 2 | `crimson-tempest` (recall=0.5408 nums:-1st,-5th neg:-only,-without), `primeval` (recall=0.5515 nums:-one,-1st neg:-never,-instead) |
| `faction` | 2 | `retainer-package` (nums:+one,++2 neg:+not,+only), `social-clout` (nums:-2,-200) |
| `light` | 2 | `flash-warp` (neg:-only), `lens` (recall=0.89) |
| `old-counterspell-feats` | 2 | `harmonic-counter` (recall=0.781 nums:-11), `harmonic-counter` (recall=0.781 nums:-11) |
| `old-fate` | 2 | `heroism-word` (recall=0.9333 nums:-5th,+5th), `judgment` (recall=0 neg:-only) |
| `old-herculean-scion` | 2 | `domain-power` (nums:meta:-1st), `domain-power-su` (nums:meta:-1st) |

## Original Wikidot Self-Conflicts (Exact on Canonical Page)

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|
| `advanced-talents` | 109 | `adaptation` (exact on protection recall=0.3846 nums:+one), `affix` (exact on telekinesis), `alternate-divinations-advanced` (exact on divination recall=0.6222 nums:-1st,-30 neg:-not,+only) |
| `sphere-focused-feats` | 73 | `alloy-creation` (exact on creation recall=0.5843 nums:+one,-twice neg:-not,+not), `anemic-wounds` (exact on death recall=0.9351), `backdoor-control` (exact on mind) |
| `destruction` | 63 | `adhesive-blast` (exact on old-destruction recall=0.7 nums:-one), `alkali-blast` (exact on old-destruction recall=0.8254 nums:+one neg:+only), `auspicious-admixture` (exact on old-admixture-feats recall=0.918) |
| `casting-traditions` | 54 | `black-spot` (exact on old-casting-traditions neg:+cannot), `caller` (exact on old-casting-traditions recall=0.8689 neg:+not), `circle-of-symbols` (exact on old-casting-traditions recall=0.614 neg:cannot -> not,-cannot) |
| `enhancement` | 40 | `addictive-power` (exact on old-drawback-feats recall=0.9375), `animate-tornado` (exact on dual-sphere-feats recall=0.9161), `animated-arsenal` (exact on old-sphere-focused-feats recall=0.931) |
| `war` | 40 | `aggressive-momentum` (exact on old-war recall=0.9111 nums:three -> 3 neg:-not), `battlefield-tactics` (exact on old-squadron-feats recall=0.9091), `call-to-arms` (exact on old-war recall=0.6531 nums:-one,+second neg:-not,+not) |
| `illusion` | 39 | `aura-engineering` (exact on dual-sphere-feats recall=0.8774), `blur` (exact on old-illusion recall=0.4394 nums:-once neg:-only,-not), `blurred-boundary` (exact on dual-sphere-feats recall=0.9421) |
| `alteration` | 36 | `aberrant-body` (exact on old-alteration recall=0.9453 nums:+1 -> 1,5 -> +5), `bully` (exact on old-alteration recall=0.9011 nums:+5,+10 neg:+not), `cursed-form` (exact on old-sphere-focused-feats recall=0.7683 nums:+5th,-5th neg:-not,-only) |
| `death` | 34 | `anemic-wounds` (exact on old-sphere-focused-feats recall=0.9231), `between-two-worlds` (exact on necrosis-feats nums:-+1), `channeled-detonation` (exact on old-sphere-focused-feats nums:+5th,-5th) |
| `telekinesis` | 31 | `acceleration` (exact on old-telekinesis recall=0.9286), `affix` (exact on advanced-talents recall=0.8393), `astral-affixation` (exact on advanced-talents recall=0.907) |
| `combat-feats` | 30 | `calculated-shot` (exact on old-combat-feats recall=0.7091), `counterspelling-strike` (exact on old-combat-feats recall=0.8704 nums:-+5), `deadly-targeting` (exact on old-sphere-focused-feats recall=0.9412) |
| `fallen-fey` | 30 | `aelfwine` (exact on old-fallen-fey neg:+not), `banish-to-faerie` (exact on old-fallen-fey), `beastward` (exact on old-fallen-fey recall=0.9164) |
| `dark` | 29 | `body-double` (exact on old-sphere-focused-feats recall=0.9195), `clinging-darkness` (exact on old-dark recall=0.75), `dappled-shadows` (exact on old-dark recall=0.8916) |
| `old-technomancy` | 29 | `ai-transformation` (exact on technomancy recall=0.9324 nums:-10th,+10th), `ai-transformation-greater` (exact on technomancy recall=0.2515 nums:-15th,two -> 15th neg:-not,+not), `analyze` (exact on technomancy recall=0.9167 nums:half -> 1,+2) |
| `weather` | 29 | `animate-tornado` (exact on dual-sphere-feats recall=0.9161), `barometric-mantle` (exact on old-weather neg:+instead), `black-ice` (exact on old-weather recall=0.9426) |
| `technomancy` | 28 | `ai-transformation` (exact on old-technomancy recall=0.902 nums:+10th,-10th), `ai-transformation-greater` (exact on old-technomancy recall=0.1277 nums:-15th,-15000 neg:-not,-cannot), `analyze` (exact on old-technomancy recall=0.88 nums:1 -> half,-2) |
| `creation` | 27 | `alchemical-creation` (exact on old-creation recall=0.6937 nums:-5th,+5 neg:-no,-cannot), `costly-creation` (exact on old-advanced-talents recall=0.931), `created-momentum` (exact on old-creation recall=0.3171 nums:-75,-40 neg:-only,-not) |
| `light` | 25 | `beam` (exact on old-light recall=0.6667 nums:+10,+80), `beam-propulsion` (exact on dual-sphere-feats recall=0.8298), `bend-radiance` (exact on old-light nums:1 -> one,+1 -> 5) |
| `dual-sphere-feats` | 20 | `beam-propulsion` (exact on light recall=0.75 nums:-one), `deep-cover` (exact on alteration recall=0.4211 nums:-20 neg:+no), `enhanced-creation` (exact on creation) |
| `life` | 20 | `affliction` (exact on old-life recall=0.2845 nums:-half,-1d6 neg:-no,-cannot), `artificers-healing` (exact on old-technomancy recall=0.7624 neg:-only,-not), `benevolence` (exact on dual-sphere-feats recall=0.9107) |
| `blood` | 19 | `absorb-blood` (exact on old-blood neg:+never,+nor), `bleed` (exact on old-blood recall=0.9298), `blood-potion` (exact on old-sphere-focused-feats recall=0.8308) |
| `conjuration` | 18 | `armory` (exact on companion-feats recall=0.7576), `call-the-departed` (exact on old-conjuration recall=0.7831 nums:-0 neg:-without), `constructed` (exact on old-conjuration recall=0.9359 nums:+one) |
| `squadron-feats` | 18 | `battlefield-tactics` (exact on old-squadron-feats recall=0.9091), `close-formation` (exact on old-squadron-feats recall=0.7879), `focused-fire-tactics` (exact on old-squadron-feats recall=0.8039) |
| `divination` | 17 | `alternate-divinations-advanced` (exact on advanced-talents recall=0.3713 nums:-1st,-one neg:-only,-not), `aura-engineering` (exact on dual-sphere-feats recall=0.8774), `detect-spellcaster` (exact on old-divination recall=0.9 neg:-not) |
| `warp` | 17 | `blink` (exact on old-warp nums:5 -> +5), `cosmologist` (exact on old-sphere-focused-feats recall=0.8889 nums:-15,+15), `create-gap` (exact on old-warp recall=0.552 nums:-1d6,-100 neg:-no) |
| `fate` | 16 | `compel-possessor` (exact on advanced-talents recall=0.8649), `consecrated-ground` (exact on advanced-talents recall=0.9231), `consequences` (exact on old-fate recall=0.8649 nums:-once,-+1) |
| `protection` | 16 | `benevolence` (exact on dual-sphere-feats recall=0.9107), `blurred-boundary` (exact on dual-sphere-feats recall=0.9421), `buttressing` (exact on old-protection nums:twice -> 4) |
| `mind` | 13 | `amnesia` (exact on old-mind recall=0.9417 neg:-no,no -> only), `backdoor-control` (exact on old-sphere-focused-feats recall=0.8358), `esteem` (exact on old-mind recall=0.9342) |
| `nature-2` | 12 | `fan-the-flame` (exact on old-sphere-focused-feats recall=0.7132 nums:+3rd,-3rd), `imbue-with-nature` (exact on old-sphere-focused-feats recall=0.8202), `mage-of-spore-and-fungus` (exact on general-feats recall=0 nums:+1,+0 neg:+instead,+no) |
| `admixture-feats` | 11 | `auspicious-admixture` (exact on old-admixture-feats recall=0.918), `enhancing-admixture` (exact on old-admixture-feats recall=0.8592), `generative-admixture` (exact on destruction recall=0.9082) |
