# Per-Entry Wikidot Archive Validation Report

Deterministic single-core comparison of every in-scope item in `docs/wikidot-inventory.json` against its matched Markdown file in `src/content/` and source block in the Wikidot archive. Each entry's machine-readable proof record (`sourceHash`, `entryHash`, `sourceLine`, token recall/precision, changed numbers/negations, and raw markup leaks) is stored in [`docs/entry-validation-proof.jsonl`](./entry-validation-proof.jsonl). Hashes are 16-hex-character SHA-256 digests.

## Executive Summary

| Verdict | Items | Share | Meaning |
|---|---:|---:|---|
| **exact** | 17496 | 89.3% | 100% ordered token match, zero number/negation/markup issues |
| **equivalent** | 163 | 0.8% | 100% rules match after moved frontmatter metadata or structured check |
| **minor-drift** | 497 | 2.5% | >=95% recall (>=90% standalone precision), zero number/negation/markup issues |
| **mismatch** | 1177 | 6.0% | Missing/extra text, changed number/dice/level, changed negation, or raw markup leak |
| **missing** | 12 | 0.1% | No matched file on disk |
| **unlocated** | 251 | 1.3% | Archive source block could not be located cleanly for automated diff |
| **Total evaluated** | **19596** | **100.0%** | Across **709** in-scope Wikidot archive pages |

- **Validated without rule-altering defects (`exact` + `equivalent` + `minor-drift`):** **18156** of **19596** (92.7%).
- **Flagged for inspection (`mismatch`):** **1177** (6.0%).
- **Coverage boundary:** `docs/wikidot-inventory.json` maps **11966** of **16486** live Markdown files in `src/content/`. The remaining **4520** live files (mostly Original Spheres of Power `old-*.txt` counterparts, tag definitions, and multi-edition siblings) are not indexed in `docs/wikidot-inventory.json` and remain outside this per-item proof file.

## Mismatch Breakdown by Cause

A single mismatch entry can trigger more than one cause.

| Cause | Entries |
|---|---:|
| Recall below 95% (missing source words) | 729 |
| Standalone/section precision below 90% (>=5 extra words) | 524 |
| Changed numbers, dice, levels, or signs | 749 |
| Changed or dropped negation / polarity words | 383 |
| Raw Wikidot markup or `*Source:*` leaks in body | 0 |

## Breakdown by Comparison Mode

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `none` | 0 | 0 | 0 | 0 | 12 | 251 | **263** |
| `shared-section` | 6341 | 0 | 71 | 119 | 0 | 0 | **6531** |
| `shared-window` | 510 | 2 | 12 | 116 | 0 | 0 | **640** |
| `standalone` | 10645 | 68 | 414 | 942 | 0 | 0 | **12069** |
| `structured` | 0 | 93 | 0 | 0 | 0 | 0 | **93** |

## Breakdown by System

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `champions` | 2295 | 0 | 23 | 60 | 1 | 22 | **2401** |
| `guile` | 2619 | 0 | 40 | 94 | 0 | 6 | **2759** |
| `might` | 3713 | 3 | 39 | 100 | 3 | 15 | **3873** |
| `multi` | 2302 | 1 | 13 | 12 | 5 | 33 | **2366** |
| `pf1e` | 229 | 0 | 2 | 12 | 0 | 3 | **246** |
| `power` | 6338 | 159 | 380 | 899 | 3 | 172 | **7951** |

## Breakdown by Category

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `archetype` | 3341 | 1 | 77 | 198 | 2 | 141 | **3760** |
| `bestiary` | 171 | 0 | 2 | 3 | 0 | 0 | **176** |
| `class` | 2946 | 0 | 64 | 236 | 2 | 25 | **3273** |
| `class-options` | 361 | 0 | 2 | 3 | 0 | 6 | **372** |
| `class-subpage` | 36 | 0 | 0 | 0 | 0 | 2 | **38** |
| `example-build` | 18 | 0 | 0 | 0 | 0 | 0 | **18** |
| `fcb` | 109 | 0 | 0 | 0 | 0 | 0 | **109** |
| `feats` | 1071 | 0 | 116 | 133 | 0 | 0 | **1320** |
| `guide` | 90 | 0 | 5 | 9 | 0 | 2 | **106** |
| `items` | 673 | 0 | 48 | 223 | 0 | 1 | **945** |
| `oaths` | 63 | 0 | 0 | 0 | 0 | 0 | **63** |
| `other` | 4 | 0 | 0 | 0 | 0 | 0 | **4** |
| `prestige-class` | 144 | 6 | 0 | 8 | 0 | 8 | **166** |
| `races` | 353 | 0 | 4 | 6 | 0 | 1 | **364** |
| `rules` | 2438 | 0 | 83 | 132 | 5 | 55 | **2713** |
| `sphere` | 5093 | 12 | 88 | 187 | 3 | 9 | **5392** |
| `templates` | 54 | 0 | 0 | 1 | 0 | 0 | **55** |
| `traditions` | 531 | 144 | 8 | 38 | 0 | 1 | **722** |

## Top Pages by Mismatch Count

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|
| `advanced-talents` | 116 | `adaptation` (recall=0.3846 nums:+one), `affix`, `alternate-divinations-advanced` (recall=0.6222 nums:-1st,-30 neg:-not,+only) |
| `sphere-focused-feats` | 75 | `alloy-creation` (recall=0.5843 nums:+one,-twice neg:-not,+not), `anemic-wounds` (recall=0.9351), `backdoor-control` |
| `old-divination` | 49 | `blindfolded-oracle` (recall=0.9455 nums:-30), `detect-faetouched` (recall=0.6923), `detect-loyalties` (neg:+not) |
| `compounds` | 43 | `acorn-of-pummeling-branches` (recall=0.3623 nums:2nd -> 3,-3rd), `break-enchantment-potion` (recall=0.844), `brew-of-the-dungeoneer` (recall=0.9432 nums:4th -> 4) |
| `weapons` | 43 | `arcing` (nums:+5th,++1), `avalanche` (recall=0.9146 nums:+7th,++1), `blade-of-the-inspiring-herald` (recall=0.7733 nums:-14th,-98000) |
| `implements` | 28 | `abjuring` (recall=0.8429 nums:-10th), `aggressive` (recall=0.8333 nums:+8th,++1), `aiming` (recall=0.5507 nums:+5,++1) |
| `eliciter` | 24 | `casting`, `convincing-ex` (nums:+10 neg:+not,+instead), `dynopathy` (nums:+5th,-5th) |
| `casting-traditions` | 23 | `alternate-aegis`, `caller`, `circle-of-symbols` |
| `apparatuses` | 22 | `animate-wand-bracers` (recall=0.9375 nums:5th -> 5,2100 -> 2200), `arcane-orrery` (nums:10th -> 10), `bludgeoners-rod` (recall=0.9324 nums:36305 -> 36000) |
| `armor` | 22 | `aegis-of-sakura` (recall=0.8207 nums:-2nd,-2500 neg:+cannot,+not), `anti-ballistic` (nums:++1,meta:-5th), `anti-spell` (recall=0.9412 nums:++2,meta:-5th) |
| `hedgewitch` | 22 | `casting` (nums:+1st,+once neg:+cannot), `hedgewitch`, `hedgewitch-path-academia` (recall=0.3927 nums:+one,-1) |
| `dual-sphere-feats` | 21 | `beam-propulsion` (recall=0.75 nums:-one), `benevolence`, `deep-cover` (recall=0.4211 nums:-20 neg:+no) |
| `charms` | 18 | `academy-uniform` (recall=0.8945 nums:+10,+1st), `aegis-ring` (recall=0.9369 nums:8000 -> 8,-1), `clear-gem` (recall=0.8455 neg:-only,-not) |
| `casting-traditions-2` | 15 | `alchemist` (recall=0 nums:-+1), `apothecary` (recall=0.6585 nums:-+1,-six), `bardic-magic` (recall=0.7176 nums:-+1) |
| `marvelous-items` | 15 | `amulet-of-primal-protection` (recall=0.9211 nums:-3150,-0), `amulet-of-the-revealing-eye` (nums:3rd -> 3), `banner-of-the-warlord` (nums:10th -> 10,-0) |
| `wraith` | 14 | `casting`, `extra-wraith-haunt` (recall=0.5), `list-of-haunt-paths` (recall=0 nums:-half,-one neg:-not,-only) |
| `conduit` | 12 | `conduit` (recall=0.8984 nums:-4d6,-10), `conduit-cognizance-evolve-dweomer-augment-comprehension-any-wondrous-item-that-occupies-the-eyes-slot` (recall=0.9286), `conduit-cognizance-protoarcanum-genesis-of-form-mind-or-divination-sphere-or-divination-or-enchantment-spell` (recall=0.8571) |
| `ravener` | 12 | `aberration` (recall=0.2414 nums:-10th,-+4), `animal` (recall=0.2418 nums:-10th,-two neg:-not), `construct` (recall=0.25 nums:-10th,-2 neg:-cannot,-unless) |
| `wands` | 12 | `apprentices-first-wand` (nums:+1,-1), `basic-wand` (nums:+1,-1), `chewstick` (nums:+1,-1) |
| `thaumaturge` | 11 | `casting` (nums:+1st,+once neg:+cannot), `invocations` (recall=0.8085 nums:-1,-2 neg:-cannot), `magic-talents` (recall=0.9474) |
| `armorist` | 10 | `armorist`, `arsenal-trick` (nums:2nd -> second), `bound-equipment-su` (recall=0.0371 nums:-+1,-3 neg:-not,-only) |
| `marvelous-items-2` | 10 | `blood-bath-minor-artifact` (nums:10th -> 10), `divine-notebook-major-artifact` (nums:22th -> 22,+1), `ring-of-multiple-personalities-minor-artifact` (nums:15th -> 15) |
| `technomancy` | 10 | `charge-vampirism` (nums:+half,+1 neg:+not), `glitch-manipulation` (recall=0.9464 nums:-one,+2), `harmonic-counter` (recall=0.72 nums:-11 neg:+no) |
| `mageknight` | 9 | `mageknight`, `mageknight-elemental-defense` (recall=0.8095), `mageknight-ensorcelled-defenses` (recall=0.9365) |
| `shifter` | 9 | `bestial-trait` (nums:2 -> 4), `casting`, `enhanced-physicality-ex` (recall=0.8333) |
| `symbiat` | 9 | `casting`, `lingering-link` (recall=0.475 nums:-one neg:-not), `magic-talents` (recall=0.6875 nums:-3 neg:+not) |
| `elementalist` | 8 | `casting`, `elemental-defense-su` (recall=0.9333), `elemental-movement` (recall=0.9138) |
| `fey-adept` | 8 | `casting`, `create-reality` (recall=0.7802 nums:-1,-two neg:-not,-without), `fey-adept` |
| `mastermind` | 8 | `11th-level` (recall=0.4053 nums:-11th,-two neg:-no), `14th-level` (recall=0.3736 nums:-14th,-one neg:-cannot), `17th-level` (recall=0.4588 nums:-17th,-30 neg:-not) |
| `dissident` | 7 | `defiance-and-harmony` (nums:+one,+4th neg:+no,+not), `dissident` (recall=0.878 nums:-4d6,-10), `fantasy-and-reality` (nums:+one,+4th neg:+except,+not) |
