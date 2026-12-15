# Per-Entry Wikidot Archive Validation Report

Deterministic single-core comparison of every in-scope item in `docs/wikidot-inventory.json` against its matched Markdown file in `src/content/` and source block in the Wikidot archive. Each entry's machine-readable proof record (`sourceHash`, `entryHash`, `sourceLine`, token recall/precision, changed numbers/negations, and raw markup leaks) is stored in [`docs/entry-validation-proof.jsonl`](./entry-validation-proof.jsonl). Hashes are 16-hex-character SHA-256 digests.

## Executive Summary

| Verdict | Items | Share | Meaning |
|---|---:|---:|---|
| **exact** | 27993 | 94.7% | 100% ordered token match, zero number/negation/markup issues |
| **equivalent** | 770 | 2.6% | 100% rules match after moved frontmatter metadata or structured check |
| **minor-drift** | 394 | 1.3% | >=95% recall (>=90% standalone precision), zero number/negation/markup issues |
| **mismatch** | 395 | 1.3% | Missing/extra text, changed number/dice/level, changed negation, or raw markup leak |
| **missing** | 0 | 0.0% | No matched file on disk |
| **unlocated** | 0 | 0.0% | Archive source block could not be located cleanly for automated diff |
| **Total evaluated** | **29552** | **100.0%** | Across **1234** in-scope Wikidot archive pages |

- **Validated without rule-altering defects (`exact` + `equivalent` + `minor-drift`):** **29157** of **29552** (98.7%).
- **Original Wikidot self-conflicts (`exactOnPage` set):** **395** `mismatch` and **238** `minor-drift` entries already match another Wikidot archive page `exact`/`equivalent`. Those entries reflect conflicting text between two pages on the original Wikidot site.
- **Approved minor-drift (reviewed & hash-pinned in `src/config/approved-entry-drifts.json`):** **156** (0.5%).
- **Unreviewed repo/converter drift (excluding original-wiki self-conflicts & approved drifts):** **0** `mismatch` (0.0%) and **0** `minor-drift` (0.0%).
- **Coverage boundary:** `docs/wikidot-inventory.json` maps **17606** of **17697** Wikidot-sourced live Markdown files (**18045** total live files in `src/content/`, including **348** non-Wikidot files: `*/tags/*.md`, `*/pf1e/classes/*.md`, and the 4 site editorial articles). The remaining **91** unreferenced Wikidot-sourced live files remain outside this per-item proof file.

## Mismatch Breakdown by Cause

A single mismatch entry can trigger more than one cause.

| Cause | Entries |
|---|---:|
| Recall below 95% (missing source words) | 318 |
| Standalone/section precision below 90% (>=5 extra words) | 249 |
| Changed numbers, dice, levels, or signs | 237 |
| Changed or dropped negation / polarity words | 164 |
| Raw Wikidot markup or `*Source:*` leaks in body | 0 |

## Approved Minor-Drift Breakdown

Reviewed non-rule drifts pinned by `(sourceHash, entryHash)` in `src/config/approved-entry-drifts.json`. Editing either the Wikidot archive slice or the repo Markdown entry automatically invalidates the approval back to unreviewed `minor-drift`.

| Category | Meaning | Approved Entries |
|---|---|---:|
| `wikidot-typo-fix` | Wikidot spelling, grammar, or doubled-word fix | 61 |
| `editorial-or-citation` | Intentional source citation, errata link, or wiki note | 39 |
| `table-or-layout-formatting` | Markdown table, collapsible, or heading formatting | 32 |
| `validator-slicing-artifact` | Verbatim content with validator slicing/markup boundary | 15 |
| `edition-or-tab-variant` | Edition or alternate-tab wording alignment | 9 |

## Breakdown by Comparison Mode

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `page-root` | 38 | 267 | 0 | 1 | 0 | 0 | **306** |
| `shared-section` | 9192 | 30 | 46 | 13 | 0 | 0 | **9281** |
| `shared-window` | 2376 | 50 | 27 | 21 | 0 | 0 | **2474** |
| `standalone` | 16387 | 256 | 318 | 359 | 0 | 0 | **17320** |
| `structured` | 0 | 163 | 3 | 1 | 0 | 0 | **167** |
| `trait-container` | 0 | 4 | 0 | 0 | 0 | 0 | **4** |

## Breakdown by System

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `champions` | 2957 | 94 | 8 | 2 | 0 | 0 | **3061** |
| `guile` | 2858 | 47 | 18 | 0 | 0 | 0 | **2923** |
| `might` | 4346 | 67 | 28 | 15 | 0 | 0 | **4456** |
| `multi` | 3208 | 5 | 9 | 10 | 0 | 0 | **3232** |
| `pf1e` | 411 | 12 | 0 | 0 | 0 | 0 | **423** |
| `power` | 14213 | 545 | 331 | 368 | 0 | 0 | **15457** |

## Breakdown by Category

| Group | Exact | Equivalent | Minor Drift | Mismatch | Missing | Unlocated | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| `archetype` | 6442 | 356 | 29 | 4 | 0 | 0 | **6831** |
| `bestiary` | 231 | 1 | 10 | 2 | 0 | 0 | **244** |
| `class` | 4177 | 96 | 24 | 27 | 0 | 0 | **4324** |
| `class-options` | 577 | 4 | 3 | 0 | 0 | 0 | **584** |
| `class-subpage` | 38 | 0 | 0 | 0 | 0 | 0 | **38** |
| `example-build` | 16 | 2 | 0 | 0 | 0 | 0 | **18** |
| `fcb` | 107 | 0 | 0 | 2 | 0 | 0 | **109** |
| `feats` | 2122 | 3 | 134 | 130 | 0 | 0 | **2389** |
| `guide` | 100 | 2 | 6 | 0 | 0 | 0 | **108** |
| `items` | 1586 | 3 | 6 | 19 | 0 | 0 | **1614** |
| `oaths` | 63 | 0 | 0 | 0 | 0 | 0 | **63** |
| `other` | 4 | 0 | 0 | 0 | 0 | 0 | **4** |
| `prestige-class` | 350 | 32 | 2 | 10 | 0 | 0 | **394** |
| `races` | 514 | 2 | 1 | 0 | 0 | 0 | **517** |
| `rules` | 3550 | 6 | 74 | 87 | 0 | 0 | **3717** |
| `sphere` | 7294 | 61 | 93 | 113 | 0 | 0 | **7561** |
| `templates` | 98 | 0 | 0 | 0 | 0 | 0 | **98** |
| `traditions` | 724 | 202 | 12 | 1 | 0 | 0 | **939** |

## Top Pages by Repo/Converter Mismatch Count

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|

## Original Wikidot Self-Conflicts (Exact on Canonical Page)

| Page | Mismatches | Sample Flagged Items |
|---|---:|---|
| `advanced-talents` | 78 | `affix` (exact on telekinesis), `alternate-divinations-advanced` (exact on divination recall=0.6222 nums:-1st,-30 neg:-not,+only), `antimagic-aegis` (exact on enhancement nums:+1st) |
| `sphere-focused-feats` | 71 | `alloy-creation` (exact on creation recall=0.5843 nums:+one,-twice neg:-not,+not), `anemic-wounds` (exact on death recall=0.9351), `backdoor-control` (exact on mind) |
| `old-technomancy` | 27 | `ai-transformation` (exact on technomancy recall=0.9324 nums:-10th,+10th), `ai-transformation-greater` (exact on technomancy recall=0.2515 nums:-15th,two -> 15th neg:-not,+not), `analyze` (exact on technomancy recall=0.9167 nums:half -> 1,+2) |
| `dual-sphere-feats` | 20 | `beam-propulsion` (exact on light recall=0.75 nums:-one), `deep-cover` (exact on alteration recall=0.4211 nums:-20 neg:+no), `enhanced-creation` (exact on creation) |
| `technomancy` | 11 | `boost` (exact on old-technomancy nums:+5d6,+20th), `drain` (exact on old-technomancy nums:+5,+20th), `glitch-manipulation` (exact on technomancy recall=0.9464 nums:-one,+2) |
| `old-spheres-archwizard` | 10 | `spheres-archwizard-arcane-servant-su` (exact on spheres-archwizard recall=0.8704), `spheres-archwizard-archwizardry-ex` (exact on spheres-archwizard recall=0.8925 nums:2 -> two,1 -> one), `spheres-archwizard-bypass-spell-resistance-ex` (exact on spheres-archwizard nums:+one) |
| `old-death` | 9 | `dark-sacrifice` (exact on death recall=0.8382), `expanded-necromancy` (exact on death recall=0.8409 nums:+once,+10 neg:+not,+only), `greater-reanimate` (exact on death recall=0.7241 nums:1 -> four,+two) |
| `old-mythic-spheres` | 7 | `eternal-soul` (exact on mythic-spheres nums:+one,+twice neg:+not,+without), `magic-awareness` (exact on mythic-spheres nums:+6,+3rd neg:+not,+cannot), `mythic-aristeia` (exact on mythic-spheres nums:+6,+3rd neg:+not,+cannot) |
| `nature-2` | 6 | `mage-of-spore-and-fungus` (exact on general-feats recall=0 nums:+1,+0 neg:+instead,+no), `nature-sight` (exact on nature recall=0.1967 nums:+1 neg:+except,+only), `natures-carapace` (exact on nature recall=0.0748 nums:-first,-1 neg:-instead,+not) |
| `old-fate` | 6 | `death` (exact on old-advanced-talents recall=0.4 nums:+one,+5th neg:+not), `geas` (exact on advanced-talents nums:+10th,+2 neg:+cannot,+no), `heroic-companion` (exact on conjuration recall=0.5897) |
| `old-magical-items` | 6 | `craft-implement-of-power` (exact on old-item-creation-feats recall=0.9203 nums:+one,++2 neg:-cannot,+no), `craft-rituals` (exact on old-item-creation-feats recall=0 nums:-1st,-25 neg:-instead,-no), `eldritch-craft` (exact on item-creation-feats recall=0.1895 nums:+three neg:-instead,+cannot) |
| `thaumaturge` | 6 | `master-artisan` (exact on old-general-feats recall=0.8667 nums:+1), `master-of-cosmos` (exact on old-general-feats recall=0.9231), `master-of-death` (exact on old-general-feats recall=0.8919) |
| `necrosis-feats` | 5 | `cold-heart` (exact on death nums:++1), `deadened-flesh` (exact on death nums:++1), `hemomancy` (exact on death nums:++1) |
| `tinker-legendary-talents` | 5 | `arsenal-set` (exact on tinker-talents recall=0 nums:1 -> 50,+10 neg:+not,+only), `disruption-set` (exact on tinker-talents recall=0.2178 nums:-once,-+2 neg:+not,+instead), `mass-interface` (exact on tinker-talents recall=0 nums:1 -> 3,1 -> +1d4 neg:+not,+instead) |
| `combat-feats` | 4 | `energy-snake` (exact on destruction nums:2 -> 1,-1 neg:-instead), `improved-chain-blast` (exact on destruction recall=0.8816), `perpetual-sphere` (exact on destruction neg:+not) |
| `old-blood` | 4 | `crimson-vortex` (exact on blood neg:+cannot), `exsanguinating-strike` (exact on blood recall=0.8614 neg:+cannot,+not), `inject` (exact on blood recall=0.7564 nums:+1,+half) |
| `old-creation` | 4 | `acidic-creation` (exact on creation recall=0.418 nums:-first,-1d6 neg:-not,-without), `gaseous-generation` (exact on creation recall=0.8796 nums:-5,-two neg:-only,+not), `plasma-production` (exact on creation recall=0.6653 nums:-two,-1d6 neg:-no,+instead) |
| `old-drawback-feats` | 4 | `mystic-choreography` (exact on old-proxy-feats recall=0), `mystic-choreography-drawback-proxy` (exact on old-proxy-feats recall=0), `suffer-by-proxy` (exact on old-proxy-feats recall=0) |
| `old-fey-adept` | 4 | `fey-adept-destructive-blast` (exact on fey-adept recall=0.8291), `fey-adept-nature` (exact on fey-adept recall=0.8842 neg:+not), `fey-adept-weather` (exact on fey-adept nums:+10) |
| `old-sphere-focused-feats` | 4 | `channeled-detonation` (exact on death recall=0.928 nums:-5th,+5th), `martial-totem` (exact on combat-feats recall=0.9412), `reservoir` (exact on blood recall=0.944 nums:half -> 1,+2) |
| `old-tech` | 4 | `brew-stable-formulae` (exact on tech recall=0.8989 nums:-1), `dermal-plating` (exact on tech), `jet-boosters` (exact on tech nums:30 -> 3) |
| `channeling-feats` | 3 | `channel-destruction` (exact on old-general-feats recall=0.881 nums:-one), `channel-life` (exact on old-general-feats recall=0.6714 neg:+not), `channeled-detonation` (exact on death recall=0.7931 nums:-30) |
| `companion-feats` | 3 | `armory` (exact on conjuration), `hungry` (exact on conjuration recall=0.9216 nums:-10th,+10th), `web-mastery` (exact on alteration recall=0.8506 nums:+twice) |
| `fey-adept` | 3 | `create-reality` (exact on old-fey-adept recall=0.7802 nums:-1,-two neg:-not,-without), `shadowmark` (exact on old-fey-adept recall=0.877), `shrouding-aegis` (exact on old-fey-adept recall=0.9442) |
| `old-conjuration` | 3 | `beast` (exact on conjuration nums:+one,+half neg:+not,+cannot), `distinct-kin` (exact on conjuration nums:+one,+half neg:+not,+cannot), `wild-magic` (exact on old-casting-traditions recall=0 nums:1 -> 10,-1 neg:-no,-not) |
| `protokinesis-feats` | 3 | `force-shield` (exact on telekinesis recall=0.7123 nums:++1,+5 neg:+except,-not), `kinetic-drift` (exact on telekinesis recall=0.9469 nums:-5th,+5th), `telekinetic-exoskeleton` (exact on telekinesis recall=0.6972 neg:-not) |
| `symbiat` | 3 | `lingering-link` (exact on old-general-feats recall=0.475 nums:-one neg:-not), `perceptive-psionics` (exact on old-general-feats recall=0.9091 nums:-7,+7 neg:-not), `psionic-vitality` (exact on old-sphere-focused-feats recall=0.6038 nums:-1d6) |
| `teamwork-feats` | 3 | `cooperative-reanimate` (exact on death neg:-instead), `cumulative-nimbus` (exact on weather recall=0.9032 nums:-one,5 -> +5), `twilight-adept` (exact on dark nums:+second,+first) |
| `equipment` | 2 | `lightning-rod` (exact on weather recall=0.1158 nums:-50,-2 neg:-not,-instead), `skyrider` (exact on old-equipment nums:+30,+3) |
| `mageknight` | 2 | `mystic-assault` (exact on combat-feats recall=0.5347 nums:-first neg:+not,+nor), `mystic-assault-improved` (exact on combat-feats recall=0.9412) |
