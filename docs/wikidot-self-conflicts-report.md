# Original Wikidot Self-Conflicts Report

This report lists all **268** rule-altering `mismatch` self-conflicts across **105** page pairs in `docs/entry-validation-proof.jsonl`.

In each entry below, the mismatching Wikidot archive page (`page`) conflicts with another Wikidot archive page (`exactOnPage`) whose text matches our validated repository Markdown (`exact` or `equivalent`). Page pairs are sorted by conflict count descending.

> **Note on `minor-drift`:** An additional **181** `minor-drift` entries across **69** page pairs also set `exactOnPage`. Those entries differ only in minor wording, punctuation, or whitespace without changed numbers, negations, or large omissions, and are omitted from the sections below.

## Page Pair Summary

| # | Mismatching Page | Canonical Page | Conflicts | Number Diffs | Negation Diffs | Sample Entries |
|---:|---|---|---:|---:|---:|---|
| 1 | [`advanced-talents`](#advanced-talents-vs-weather-11) | `weather` | 11 | 6 | 0 | `boiling-lord`, `cold-lord`, `dehydration-pulse`, … |
| 2 | [`advanced-talents`](#advanced-talents-vs-creation-9) | `creation` | 9 | 3 | 2 | `create-materials`, `dissolution`, `fabricate`, … |
| 3 | [`advanced-talents`](#advanced-talents-vs-destruction-8) | `destruction` | 8 | 4 | 2 | `calamity`, `crystal-cocoon`, `disintegrate`, … |
| 4 | [`advanced-talents`](#advanced-talents-vs-divination-8) | `divination` | 8 | 5 | 3 | `alternate-divinations-advanced`, `discern-location`, `divine-knowledge`, … |
| 5 | [`sphere-focused-feats`](#sphere-focused-feats-vs-creation-8) | `creation` | 8 | 4 | 4 | `before-creation-comes-destruction`, `creation-mastery`, `master-of-remaking`, … |
| 6 | [`advanced-talents`](#advanced-talents-vs-alteration-7) | `alteration` | 7 | 2 | 3 | `diffuse-swarm`, `fusion`, `homogenize`, … |
| 7 | [`sphere-focused-feats`](#sphere-focused-feats-vs-combat-feats-7) | `combat-feats` | 7 | 1 | 3 | `precision-bombardment`, `deadly-targeting`, `improved-energy-leap`, … |
| 8 | [`sphere-focused-feats`](#sphere-focused-feats-vs-death-7) | `death` | 7 | 3 | 1 | `crimson-theurgy`, `anemic-wounds`, `channeled-detonation`, … |
| 9 | [`advanced-talents`](#advanced-talents-vs-conjuration-6) | `conjuration` | 6 | 4 | 1 | `diagram`, `greater-altered-size`, `mass-summon`, … |
| 10 | [`advanced-talents`](#advanced-talents-vs-illusion-6) | `illusion` | 6 | 4 | 2 | `deceive-dweomer`, `distant-deception`, `expand-illusion`, … |
| 11 | [`advanced-talents`](#advanced-talents-vs-nature-2-6) | `nature-2` | 6 | 4 | 2 | `eternal-steel`, `materials-of-legend`, `phoenix-resurgence`, … |
| 12 | [`advanced-talents`](#advanced-talents-vs-telekinesis-6) | `telekinesis` | 6 | 1 | 1 | `affix`, `choking-grasp`, `disperse-force`, … |
| 13 | [`sphere-focused-feats`](#sphere-focused-feats-vs-destruction-6) | `destruction` | 6 | 3 | 2 | `energy-snake`, `fan-the-flame`, `focused-blast-type-group`, … |
| 14 | [`sphere-focused-feats`](#sphere-focused-feats-vs-life-6) | `life` | 6 | 3 | 1 | `crescendo`, `extended-resuscitate`, `fount-of-mercy`, … |
| 15 | [`sphere-focused-feats`](#sphere-focused-feats-vs-nature-2-6) | `nature-2` | 6 | 3 | 0 | `coastal-infusion`, `fertilize-nature`, `formulae-geomancing`, … |
| 16 | [`advanced-talents`](#advanced-talents-vs-death-5) | `death` | 5 | 3 | 2 | `corpse-forge`, `create-haunt`, `permanent-undead`, … |
| 17 | [`advanced-talents`](#advanced-talents-vs-enhancement-5) | `enhancement` | 5 | 3 | 2 | `antimagic-aegis`, `ascetic-control`, `bestow-life`, … |
| 18 | [`advanced-talents`](#advanced-talents-vs-fate-5) | `fate` | 5 | 0 | 0 | `compel-possessor`, `consecrated-ground`, `execration`, … |
| 19 | [`advanced-talents`](#advanced-talents-vs-mind-5) | `mind` | 5 | 2 | 2 | `deadly-vision`, `greater-communication`, `insanity`, … |
| 20 | [`necrosis-feats`](#necrosis-feats-vs-death-5) | `death` | 5 | 5 | 0 | `cold-heart`, `deadened-flesh`, `hemomancy`, … |
| 21 | [`sphere-focused-feats`](#sphere-focused-feats-vs-enhancement-5) | `enhancement` | 5 | 3 | 1 | `complex-animations`, `enchanted-animation`, `mounted-magician`, … |
| 22 | [`advanced-talents`](#advanced-talents-vs-dark-4) | `dark` | 4 | 1 | 1 | `lightless-penumbra`, `midnight`, `pitch-black`, … |
| 23 | [`advanced-talents`](#advanced-talents-vs-light-4) | `light` | 4 | 1 | 1 | `daylight`, `prismatic-radiance`, `radiation`, … |
| 24 | [`sphere-focused-feats`](#sphere-focused-feats-vs-alteration-4) | `alteration` | 4 | 2 | 1 | `cursed-form`, `favored-form`, `shifting-disguise`, … |
| 25 | [`sphere-focused-feats`](#sphere-focused-feats-vs-general-feats-4) | `general-feats` | 4 | 3 | 2 | `transformation-hybrid`, `transformation-improved`, `transformation`, … |
| 26 | [`combat-feats`](#combat-feats-vs-destruction-3) | `destruction` | 3 | 1 | 2 | `energy-snake`, `improved-chain-blast`, `perpetual-sphere` |
| 27 | [`dual-sphere-feats`](#dual-sphere-feats-vs-alteration-3) | `alteration` | 3 | 1 | 1 | `deep-cover`, `spirit-form`, `wound-manipulator` |
| 28 | [`dual-sphere-feats`](#dual-sphere-feats-vs-creation-3) | `creation` | 3 | 1 | 0 | `enhanced-creation`, `forceful-creation`, `surreinforcement` |
| 29 | [`protokinesis-feats`](#protokinesis-feats-vs-telekinesis-3) | `telekinesis` | 3 | 2 | 2 | `force-shield`, `kinetic-drift`, `telekinetic-exoskeleton` |
| 30 | [`sphere-focused-feats`](#sphere-focused-feats-vs-blood-3) | `blood` | 3 | 2 | 0 | `blood-potion`, `construct-armor`, `reservoir` |
| 31 | [`sphere-focused-feats`](#sphere-focused-feats-vs-light-3) | `light` | 3 | 2 | 1 | `defiant-radiance`, `lightshow`, `searing-brilliance` |
| 32 | [`technomancy`](#technomancy-vs-casting-traditions-3) | `casting-traditions` | 3 | 2 | 2 | `incompatible-energies`, `machine-gremlin`, `volatile-sprites` |
| 33 | [`advanced-talents`](#advanced-talents-vs-life-2) | `life` | 2 | 1 | 0 | `hypervitalize`, `resurrection-greater` |
| 34 | [`advanced-talents`](#advanced-talents-vs-protection-2) | `protection` | 2 | 1 | 0 | `adaptation`, `complex-glyph` |
| 35 | [`advanced-talents`](#advanced-talents-vs-time-2) | `time` | 2 | 2 | 1 | `improved-eject`, `past-sight` |
| 36 | [`advanced-talents`](#advanced-talents-vs-war-2) | `war` | 2 | 0 | 0 | `carry-the-flag`, `commander` |
| 37 | [`advanced-talents`](#advanced-talents-vs-warp-2) | `warp` | 2 | 1 | 1 | `dimensional-lock`, `portal` |
| 38 | [`companion-feats`](#companion-feats-vs-conjuration-2) | `conjuration` | 2 | 1 | 0 | `armory`, `hungry` |
| 39 | [`dual-sphere-feats`](#dual-sphere-feats-vs-conjuration-2) | `conjuration` | 2 | 0 | 0 | `exceptional-ally`, `invisible-friend` |
| 40 | [`dual-sphere-feats`](#dual-sphere-feats-vs-death-2) | `death` | 2 | 1 | 0 | `sylvan-necromancy`, `vudu` |
| 41 | [`dual-sphere-feats`](#dual-sphere-feats-vs-destruction-2) | `destruction` | 2 | 2 | 2 | `illusionary-blast`, `primal-blast` |
| 42 | [`dual-sphere-feats`](#dual-sphere-feats-vs-enhancement-2) | `enhancement` | 2 | 0 | 1 | `natures-enhancement`, `tribal-mark` |
| 43 | [`dual-sphere-feats`](#dual-sphere-feats-vs-illusion-2) | `illusion` | 2 | 2 | 0 | `implausible-deniability`, `superpositioned` |
| 44 | [`dual-sphere-feats`](#dual-sphere-feats-vs-life-2) | `life` | 2 | 0 | 0 | `benevolence`, `vampiric-disruption` |
| 45 | [`mageknight`](#mageknight-vs-combat-feats-2) | `combat-feats` | 2 | 1 | 1 | `mystic-assault`, `mystic-assault-improved` |
| 46 | [`proxy-feats`](#proxy-feats-vs-enhancement-2) | `enhancement` | 2 | 0 | 0 | `spell-proxy`, `spell-proxy-extended` |
| 47 | [`rituals`](#rituals-vs-ritual-feats-2) | `ritual-feats` | 2 | 1 | 0 | `ritual-master`, `spell-dabbler` |
| 48 | [`soul-weaver`](#soul-weaver-vs-channeling-feats-2) | `channeling-feats` | 2 | 1 | 1 | `channel-destruction`, `channel-life` |
| 49 | [`sphere-focused-feats`](#sphere-focused-feats-vs-dark-2) | `dark` | 2 | 0 | 1 | `hypnotic-darkness`, `shadow-feast` |
| 50 | [`sphere-focused-feats`](#sphere-focused-feats-vs-divination-2) | `divination` | 2 | 1 | 1 | `practiced-seer`, `tabulated-mind` |
| 51 | [`sphere-focused-feats`](#sphere-focused-feats-vs-protection-2) | `protection` | 2 | 1 | 0 | `companionship`, `energy-reflection` |
| 52 | [`sphere-focused-feats`](#sphere-focused-feats-vs-war-2) | `war` | 2 | 1 | 1 | `hail`, `totem-of-undoing` |
| 53 | [`sphere-focused-feats`](#sphere-focused-feats-vs-weather-2) | `weather` | 2 | 2 | 1 | `mantled-caster`, `tornado-companion` |
| 54 | [`admixture-feats`](#admixture-feats-vs-destruction-1) | `destruction` | 1 | 0 | 0 | `generative-admixture` |
| 55 | [`advanced-talents`](#advanced-talents-vs-blood-1) | `blood` | 1 | 0 | 0 | `puppet-master` |
| 56 | [`alteration`](#alteration-vs-general-feats-1) | `general-feats` | 1 | 1 | 1 | `transformation` |
| 57 | [`armorist`](#armorist-vs-mythic-spheres-3-1) | `mythic-spheres-3` | 1 | 1 | 1 | `sphere-focus` |
| 58 | [`boxing`](#boxing-vs-using-spheres-of-might-1) | `using-spheres-of-might` | 1 | 1 | 0 | `unarmed-combatants` |
| 59 | [`brute`](#brute-vs-using-spheres-of-might-1) | `using-spheres-of-might` | 1 | 1 | 0 | `unarmed-combatants` |
| 60 | [`champion-feats`](#champion-feats-vs-warp-1) | `warp` | 1 | 0 | 1 | `dimensional-athlete` |
| 61 | [`channeling-feats`](#channeling-feats-vs-death-1) | `death` | 1 | 1 | 0 | `channeled-detonation` |
| 62 | [`combat-feats`](#combat-feats-vs-illusion-1) | `illusion` | 1 | 0 | 1 | `weird-assault` |
| 63 | [`companion-feats`](#companion-feats-vs-alteration-1) | `alteration` | 1 | 1 | 0 | `web-mastery` |
| 64 | [`conjuration`](#conjuration-vs-hedgewitch-1) | `hedgewitch` | 1 | 1 | 1 | `hedgewitch-familiar` |
| 65 | [`daredevil`](#daredevil-vs-body-control-1) | `body-control` | 1 | 1 | 0 | `push-through` |
| 66 | [`dual-sphere-feats`](#dual-sphere-feats-vs-fate-1) | `fate` | 1 | 1 | 0 | `sanctified-vigilance` |
| 67 | [`dual-sphere-feats`](#dual-sphere-feats-vs-light-1) | `light` | 1 | 1 | 0 | `beam-propulsion` |
| 68 | [`dual-sphere-feats`](#dual-sphere-feats-vs-nature-2-1) | `nature-2` | 1 | 0 | 0 | `luminous-flame` |
| 69 | [`elementalist`](#elementalist-vs-mythic-spheres-3-1) | `mythic-spheres-3` | 1 | 1 | 1 | `sphere-focus` |
| 70 | [`eliciter`](#eliciter-vs-mythic-spheres-3-1) | `mythic-spheres-3` | 1 | 1 | 1 | `sphere-focus` |
| 71 | [`eliciter`](#eliciter-vs-sphere-focused-feats-1) | `sphere-focused-feats` | 1 | 1 | 0 | `dynopathy` |
| 72 | [`equipment`](#equipment-vs-weather-1) | `weather` | 1 | 1 | 1 | `lightning-rod` |
| 73 | [`fate`](#fate-vs-conjuration-1) | `conjuration` | 1 | 0 | 0 | `heroic-companion` |
| 74 | [`fey-adept`](#fey-adept-vs-mythic-spheres-3-1) | `mythic-spheres-3` | 1 | 1 | 1 | `sphere-focus` |
| 75 | [`fey-adept`](#fey-adept-vs-sphere-focused-feats-1) | `sphere-focused-feats` | 1 | 0 | 0 | `shrouding-aegis` |
| 76 | [`general-feats`](#general-feats-vs-drawback-feats-1) | `drawback-feats` | 1 | 1 | 0 | `inspired-learning-improved` |
| 77 | [`general-feats`](#general-feats-vs-mythic-spheres-3-1) | `mythic-spheres-3` | 1 | 1 | 1 | `oneiric-assault` |
| 78 | [`hedgewitch`](#hedgewitch-vs-mythic-spheres-3-1) | `mythic-spheres-3` | 1 | 1 | 1 | `sphere-focus` |
| 79 | [`mageknight`](#mageknight-vs-mythic-spheres-3-1) | `mythic-spheres-3` | 1 | 1 | 1 | `sphere-focus` |
| 80 | [`magical-items`](#magical-items-vs-casting-traditions-1) | `casting-traditions` | 1 | 1 | 1 | `area-bound` |
| 81 | [`magical-items`](#magical-items-vs-item-creation-feats-1) | `item-creation-feats` | 1 | 1 | 0 | `capture-spell` |
| 82 | [`marvelous-items-2`](#marvelous-items-2-vs-compounds-1) | `compounds` | 1 | 1 | 1 | `seed-of-life` |
| 83 | [`nature-2`](#nature-2-vs-general-feats-1) | `general-feats` | 1 | 1 | 1 | `mage-of-spore-and-fungus` |
| 84 | [`old-divination`](#old-divination-vs-divination-1) | `divination` | 1 | 0 | 0 | `logos` |
| 85 | [`open-hand`](#open-hand-vs-using-spheres-of-might-1) | `using-spheres-of-might` | 1 | 1 | 0 | `unarmed-combatants` |
| 86 | [`shifter`](#shifter-vs-mythic-spheres-3-1) | `mythic-spheres-3` | 1 | 1 | 1 | `sphere-focus` |
| 87 | [`sphere-focused-feats`](#sphere-focused-feats-vs-conjuration-1) | `conjuration` | 1 | 0 | 0 | `mind-over-manners` |
| 88 | [`sphere-focused-feats`](#sphere-focused-feats-vs-drawback-feats-1) | `drawback-feats` | 1 | 0 | 0 | `wild-casting` |
| 89 | [`sphere-focused-feats`](#sphere-focused-feats-vs-illusion-1) | `illusion` | 1 | 1 | 0 | `tactile-illusion` |
| 90 | [`sphere-focused-feats`](#sphere-focused-feats-vs-mind-1) | `mind` | 1 | 0 | 0 | `backdoor-control` |
| 91 | [`sphere-focused-feats`](#sphere-focused-feats-vs-telekinesis-1) | `telekinesis` | 1 | 0 | 0 | `skillful-force` |
| 92 | [`squadron-feats`](#squadron-feats-vs-war-1) | `war` | 1 | 0 | 1 | `squad-triangulation` |
| 93 | [`symbiat`](#symbiat-vs-mythic-spheres-3-1) | `mythic-spheres-3` | 1 | 1 | 1 | `sphere-focus` |
| 94 | [`symbiat`](#symbiat-vs-sphere-focused-feats-1) | `sphere-focused-feats` | 1 | 1 | 0 | `psionic-vitality` |
| 95 | [`teamwork-feats`](#teamwork-feats-vs-dark-1) | `dark` | 1 | 1 | 0 | `twilight-adept` |
| 96 | [`teamwork-feats`](#teamwork-feats-vs-death-1) | `death` | 1 | 0 | 1 | `cooperative-reanimate` |
| 97 | [`teamwork-feats`](#teamwork-feats-vs-weather-1) | `weather` | 1 | 1 | 0 | `cumulative-nimbus` |
| 98 | [`techniques`](#techniques-vs-combat-feats-1) | `combat-feats` | 1 | 0 | 0 | `technique-crafting` |
| 99 | [`technomancy`](#technomancy-vs-casting-traditions-2-1) | `casting-traditions-2` | 1 | 0 | 0 | `qlippoth-psionics` |
| 100 | [`thaumaturge`](#thaumaturge-vs-mythic-spheres-3-1) | `mythic-spheres-3` | 1 | 1 | 1 | `sphere-focus` |
| 101 | [`thaumaturge`](#thaumaturge-vs-sphere-focused-feats-1) | `sphere-focused-feats` | 1 | 1 | 0 | `totem-of-the-deepest-curse` |
| 102 | [`withering-witch`](#withering-witch-vs-death-1) | `death` | 1 | 1 | 1 | `hunger` |
| 103 | [`wraith`](#wraith-vs-extra-feats-1) | `extra-feats` | 1 | 0 | 0 | `extra-wraith-haunt` |
| 104 | [`wraith`](#wraith-vs-mythic-spheres-3-1) | `mythic-spheres-3` | 1 | 1 | 1 | `sphere-focus` |
| 105 | [`wrestling`](#wrestling-vs-using-spheres-of-might-1) | `using-spheres-of-might` | 1 | 1 | 0 | `unarmed-combatants` |

## `advanced-talents` vs `weather` (11)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `weather.txt`

### Boiling Lord (`boiling-lord`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1715) vs `weather` (`weather.txt`, L509, exact)
- **Token match:** recall `0.7846`, precision `0.9623` (65 vs 53 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `this supersedes the boiling lord basic talent in spheres of ...`
- **On canonical page only (missing from mismatching):** `caster level`

| `advanced-talents` (L1715) | `weather` (L509, exact) |
|---|---|
| … **Prerequisites:** Weather sphere, 5th CL or higher<br>When using control weather to create Precipitation of severity level 4 or above in an area of Heat severity level 4 or above, you may cause the rain to boil, dealing 1d6 fire damage per Precipitation severity level per round to all creatures within the affected area.<br>This supersedes the Boiling Lord basic talent in Spheres of Power. | … **Prerequisites:** Weather sphere, caster level 5th.<br>When using control weather to create Precipitation of severity level 4 or above in an area of Heat severity level 4 or above, you may cause the rain to boil, dealing 1d6 fire damage per Precipitation severity level per round to all creatures within the affected area. |

### Cold Lord (`cold-lord`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1737) vs `weather` (`weather.txt`, L533, exact)
- **Token match:** recall `0.8065`, precision `0.9259` (62 vs 54 words)
- **Changed numbers/dice/levels:** `+1st`
- **On mismatching page only (missing from canonical):** `ft`, `this supersedes the cold lord basic talent in spheres of ...`
- **On canonical page only (missing from mismatching):** `caster level 1st`, `feet`

| `advanced-talents` (L1737) | `weather` (L533, exact) |
|---|---|
| ++++ Cold Lord<br>**Prerequisites:** Weather sphere<br>When using control weather to create cold, increase the highest severity level you may create or alter by 1. In addition, you may create an area of up to 80 ft in diameter in the center of the affected area where the change in temperature is not felt. This supersedes the Cold Lord basic talent in Spheres of Power. | ++++ Cold Lord<br>**Prerequisites:** Weather sphere, caster level 1st.<br>When using control weather to create cold, increase the highest severity level you may create or alter by 1. In addition, you may create an area of up to 80 feet in diameter in the center of the affected area where the change in temperature is not felt. |

### Dehydration Pulse (`dehydration-pulse`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1742) vs `weather` (`weather.txt`, L551, exact)
- **Token match:** recall `0.9515`, precision `0.8522` (103 vs 115 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `ft`, `cl`
- **On canonical page only (missing from mismatching):** `advanced caster level`, `foot`, `plantlife within the area dies beds of water are drained ...`

| `advanced-talents` (L1742) | `weather` (L551, exact) |
|---|---|
| … **Prerequisites:** Weather sphere, Desert Lord, 5th CL or higher.<br>While within an area with Aridity of severity level 2 or higher, you may as a standard action (but no more often than once every 1d4 rounds) spend 2 spell points to draw in the moisture from an area in a 20-ft. radius surrounding yourself. … | … **Prerequisites:** Weather sphere (Desert Lord (advanced)), caster level 5th.<br>While within an area with Aridity of severity level 2 or higher, you may as a standard action (but no more often than once every 1d4 rounds) spend 2 spell points to draw in the moisture from an area in a 20-foot radius surrounding yourself. … |

### Desert Lord (`desert-lord`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1747) vs `weather` (`weather.txt`, L557, exact)
- **Token match:** recall `0.9804`, precision `0.9259` (51 vs 54 words)
- **Changed numbers/dice/levels:** `+1st`
- **On mismatching page only (missing from canonical):** `ft`
- **On canonical page only (missing from mismatching):** `caster level 1st`, `feet`

| `advanced-talents` (L1747) | `weather` (L557, exact) |
|---|---|
| ++++ Desert Lord<br>**Prerequisites:** Weather sphere<br>When using control weather to create Aridity, increase the highest severity level you may create or alter by 1. In addition, you may create an area of up to 80 ft. in diameter in the center of the affected area where the change in aridity is not felt. | ++++ Desert Lord<br>**Prerequisites:** Weather sphere, caster level 1st.<br>When using control weather to create Aridity, increase the  highest severity level you may create or alter by 1. In addition, you may create an area of up to 80 feet in diameter in the center of the affected area where the change in aridity is not felt. |

### Fire Tornadoes (`fire-tornadoes`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1752) vs `weather` (`weather.txt`, L563, exact)
- **Token match:** recall `0.9462`, precision `0.9462` (93 vs 93 words)
- **On mismatching page only (missing from canonical):** `fire geomancing`, `cl or higher`
- **On canonical page only (missing from mismatching):** `fire package`, `advanced caster level`

| `advanced-talents` (L1752) | `weather` (L563, exact) |
|---|---|
| … **Prerequisites:** Nature sphere, Weather sphere, Fire Geomancing, Wind Lord, 15th CL or higher.<br>When you are using control weather to create or alter Wind of severity level 7 you may cause the tornadoes to become alive with fire.<br>Any object or creature swept into the funnel cloud takes an additional 6d6 fire damage each round and are set on fire once they are expelled. … | … **Prerequisites:** Nature sphere ((fire) package), Weather sphere (Wind Lord (advanced)), caster level 15th.<br>When you are using control weather to create or alter Wind of severity level 7 you may cause the tornadoes to become alive with fire.<br>Any object or creature swept into the funnel cloud takes an additional 6d6 fire damage each round and are set on fire once they are expelled. … |

### Heat Lord (`heat-lord`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1762) vs `weather` (`weather.txt`, L569, exact)
- **Token match:** recall `0.8065`, precision `0.9259` (62 vs 54 words)
- **Changed numbers/dice/levels:** `+1st`
- **On mismatching page only (missing from canonical):** `ft`, `this supersedes the heat lord basic talent in spheres of ...`
- **On canonical page only (missing from mismatching):** `caster level 1st`, `feet`

| `advanced-talents` (L1762) | `weather` (L569, exact) |
|---|---|
| ++++ Heat Lord<br>**Prerequisites:** Weather sphere<br>When using control weather to create heat, increase the highest severity level you may create or alter by 1. In addition, you may create an area of up to 80 ft in diameter in the center of the affected area where the change in temperature is not felt.<br>This supersedes the Heat Lord basic talent in Spheres of Power. | ++++ Heat Lord<br>**Prerequisites:** Weather sphere, caster level 1st.<br>When using control weather to create heat, increase the highest severity level you may create or alter by 1. In addition, you may create an area of up to 80 feet in diameter in the center of the affected area where the change in temperature is not felt. |

### Rain Bomb (`rain-bomb`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1774) vs `weather` (`weather.txt`, L599, exact)
- **Token match:** recall `1`, precision `0.9322` (55 vs 59 words)
- **Changed numbers/dice/levels:** `+1st`
- **On canonical page only (missing from mismatching):** `advanced caster level 1st`

| `advanced-talents` (L1774) | `weather` (L599, exact) |
|---|---|
| ++++ Rain Bomb<br>**Prerequisites:** Weather sphere, Rain Lord.<br>When you are using control weather to create Precipitation of level 3 or above, you may spend a spell point as a free action to immediately increase the Precipitation to level 7 for one round, after which the effect ends and the Precipitation level immediately returns to its previous level. | ++++ Rain Bomb<br>**Prerequisites:** Weather sphere (Rain Lord (advanced)), caster level 1st.<br>When you are using control weather to create Precipitation of level 3 or above, you may spend a spell point as a free action to immediately increase the Precipitation to level 7 for one round, after which the effect ends and the Precipitation level immediately returns to its previous level. |

### Rain Lord (`rain-lord`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1779) vs `weather` (`weather.txt`, L605, exact)
- **Token match:** recall `0.8537`, precision `0.9459` (82 vs 74 words)
- **Changed numbers/dice/levels:** `+1st`
- **On mismatching page only (missing from canonical):** `ft`, `this supersedes the rain lord basic talent in spheres of ...`
- **On canonical page only (missing from mismatching):** `caster level 1st`, `feet`

| `advanced-talents` (L1779) | `weather` (L605, exact) |
|---|---|
| … **Prerequisites:** Weather sphere<br>When using control weather to create or alter precipitation, increase the highest severity level you may create or alter by 1.<br>In addition, when using your control weather to affect precipitation, you may choose to create an area up to 80 ft in diameter at the center of the affected area that is not subject to the precipitation. … | … **Prerequisites:** Weather sphere, caster level 1st.<br>When using control weather to create or alter precipitation, increase the highest severity level you may create or alter by 1.<br>In addition, when using your control weather to affect precipitation, you may choose to create an area up to 80 feet in diameter at the center of the affected area that is not subject to the precipitation. … |

### Tornado Lord (`tornado-lord`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1786) vs `weather` (`weather.txt`, L611, exact)
- **Token match:** recall `0.9474`, precision `0.9184` (95 vs 98 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `ft`, `cls`
- **On canonical page only (missing from mismatching):** `weather sphere`, `advanced caster level`, `feet`

| `advanced-talents` (L1786) | `weather` (L611, exact) |
|---|---|
| … **Prerequisites:** Wind Lord, 10th CL or higher.<br>When you use control weather to affect wind, you may alter the path of a single tornado within range more precisely.<br>Each round as a free action you may plot a course for the tornado,  which may be up to 250 ft. long and may have one turn of up to 90 degrees, plus one turn per 5 CLs above 10th. … | … **Prerequisites:** Weather sphere (Wind Lord (advanced)), caster level 10th.<br>When you use control weather to affect wind, you may alter the path of a single tornado within range more precisely.<br>Each round as a free action you may plot a course for the tornado, which may be up to 250 feet long and may have one turn of up to 90 degrees, plus one turn per 5 caster levels above 10th. … |

### Volcano Lord (`volcano-lord`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1791) vs `weather` (`weather.txt`, L617, exact)
- **Token match:** recall `0.8772`, precision `0.8929` (57 vs 56 words)
- **On mismatching page only (missing from canonical):** `nature sphere`, `geomancing`, `geomancing`
- **On canonical page only (missing from mismatching):** `nature sphere`, `package`, `package caster level`

| `advanced-talents` (L1791) | `weather` (L617, exact) |
|---|---|
| ++++ Volcano Lord<br>**Prerequisites:** Nature sphere, Weather sphere, Earth Geomancing, Fire Geomancing, 10th CL or higher.<br>You can spend 2 spell points to use your control weather to create or alter Ash or Vog. You may take this advanced talent a second time to increase the highest severity level of Ash and Vog you may create or alter by 1. | ++++ Volcano Lord<br>**Prerequisites:** Weather sphere, Nature sphere ((earth) package, (fire) package), caster level 10th.<br>You can spend 2 spell points to use your control weather to create or alter Ash or Vog. You may take this advanced talent a second time to increase the highest severity level of Ash and Vog you may create or alter by 1. |

### Wind Lord (`wind-lord`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1796) vs `weather` (`weather.txt`, L623, exact)
- **Token match:** recall `0.9397`, precision `0.9791` (199 vs 191 words)
- **Changed numbers/dice/levels:** `+1st`
- **On mismatching page only (missing from canonical):** `ft`, `this supersedes the wind lord basic talent in spheres of ...`
- **On canonical page only (missing from mismatching):** `caster level 1st`, `feet`

| `advanced-talents` (L1796) | `weather` (L623, exact) |
|---|---|
| … **Prerequisites:** Weather sphere<br>When using control weather to create or alter wind, increase the highest severity level you may create or alter by 1.<br>In addition, when you use your control weather to affect wind, you may also turn that wind up to 90 degrees in any direction. … | … **Prerequisites:** Weather sphere, caster level 1st.<br>When using control weather to create or alter wind, increase the highest severity level you may create or alter by 1.<br>In addition, when you use your control weather to affect wind, you may also turn that wind up to 90 degrees in any direction. … |

## `advanced-talents` vs `creation` (9)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `creation.txt`

### Create Materials (`create-materials`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L264) vs `creation` (`creation.txt`, L392, exact)
- **Token match:** recall `0.9561`, precision `0.7365` (114 vs 148 words)
- **Changed numbers/dice/levels:** `+first`
- **Changed negations:** `+unless`
- **On mismatching page only (missing from canonical):** `forge`, `cl or higher`, `mithril`
- **On canonical page only (missing from mismatching):** `caster level`, `if`, `possess the fabricate advanced talent you may permanently create any ...`

| `advanced-talents` (L264) | `creation` (L392, exact) |
|---|---|
| … **Prerequisites:** Creation sphere, Forge, Lengthened Creation, 10th CL or higher.<br>You may spend 2 spell points to create raw materials.<br>This is an instantaneous effect; you create the material as self-evident normal material, and thus it cannot be dispelled and has no duration. … | … **Prerequisites:** Creation sphere (Lengthened Creation), caster level 10th.<br>You may spend 2 spell points to create raw materials.<br>This is an instantaneous effect; you create the material as self-evident normal material, and thus it cannot be dispelled and has no duration. … |

### Dissolution (alter) (`dissolution`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L270) vs `creation` (`creation.txt`, L412, exact)
- **Token match:** recall `0.9416`, precision `0.9416` (137 vs 137 words)
- **On mismatching page only (missing from canonical):** `greater destroy`, `ft`, `point`
- **On canonical page only (missing from mismatching):** `foot`, `to`, `points`

| `advanced-talents` (L270) | `creation` (L412, exact) |
|---|---|
| … **Prerequisites:** Creation sphere, Greater Destroy, Potent Alteration.<br>You may spend a spell point when using destroy on a non-magical, unattended object.<br>The ability doesn’t deal damage and instead simply disintegrates as much as a 10- ft. cube of nonliving matter. … | … **Prerequisites:** Creation sphere (Potent Alteration).<br>You may spend a spell point when using Destroy on a non-magical, unattended object.<br>The ability does not deal damage and instead simply disintegrates as much as a 10-foot cube of nonliving matter. … |

### Fabricate (`fabricate`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L286) vs `creation` (`creation.txt`, L430, exact)
- **Token match:** recall `0.9231`, precision `0.9091` (65 vs 66 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `create`, `pass`
- **On canonical page only (missing from mismatching):** `alter caster level`, `produce`, `succeed at`

| `advanced-talents` (L286) | `creation` (L430, exact) |
|---|---|
| ++++ ##000000\|Fabricate## [Core]<br>**Prerequisites:** Creation sphere, Forge, 10th CL or higher.<br>When using your forge talent, you may spend an additional spell point to create items of great detail. You must pass the appropriate skill check to make complex items and work at a rate of 1 round per 10 cubic feet when working in this manner. You can only work with a material which you can create. | ++++ Fabricate<br>**Prerequisites:** Creation sphere (Forge (alter)), caster level 10th.<br>When using your Forge talent, you may spend an additional spell point to produce items of great detail. You must succeed at the appropriate skill check to make complex items and work at a rate of 1 round per 10 cubic feet when working in this manner. You can only work with a material which you can create. |

### Fleshcraft (`fleshcraft`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L292) vs `creation` (`creation.txt`, L436, exact)
- **Token match:** recall `0.917`, precision `0.861` (277 vs 295 words)
- **Changed numbers/dice/levels:** `+0`, `+2`, `+5`, `+10`
- **On mismatching page only (missing from canonical):** `expanded materials`, `cl or higher`, `although it is`
- **On canonical page only (missing from mismatching):** `any material talent caster level`, `while you may craft from flesh hardness 0 2 hit ...`, `also`

| `advanced-talents` (L292) | `creation` (L436, exact) |
|---|---|
| ++++ ##000000\|Fleshcraft## [Core]<br>**Prerequisites:** Creation sphere, Expanded Materials, 10th CL or higher.<br>You may create and alter flesh as you would other materials.<br>This means you can create the body of a creature, although it is not alive, and you must make a Disguise check if attempting to create a copy of a specific individual. … | ++++ Fleshcraft (material)<br>**Prerequisites:** Creation sphere (any (material) talent), caster level 10th.<br>You may create and alter flesh as you would other materials.<br>While you may craft from flesh (hardness 0, 2 hit points per inch) and bone (hardness 5, 10 hit points per inch) as you might any other material, this also means you can create the body of a creature. … |

### Material Body (alter) (`material-body`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L309) vs `creation` (`creation.txt`, L497, exact)
- **Token match:** recall `0.933`, precision `0.9076` (179 vs 184 words)
- **Changed numbers/dice/levels:** `-20`, `+20`
- **On mismatching page only (missing from canonical):** `expanded materials`, `cl or higher`, `cl`
- **On canonical page only (missing from mismatching):** `any material talent`, `alter caster level`, `caster level`

| `advanced-talents` (L309) | `creation` (L497, exact) |
|---|---|
| … **Prerequisites:** Creation sphere, Expanded Materials, Change Material, 5th CL or higher.<br>You may spend a spell point to change a willing, touched creature’s skin into another solid material you can create as long as you maintain concentration to a maximum of 1 minute per CL.<br>You may spend an additional spell point to maintain this effect without concentration. … | … **Prerequisites:** Creation sphere (any (material) talent, Change Material (alter)), caster level 5th.<br>You may spend a spell point to change a willing, touched creature’s skin into another solid material you can create as long as you maintain concentration to a maximum of 1 minute per caster level.<br>You may spend an additional spell point to maintain this effect without concentration. … |

### Magma Mastery (`magma-mastery`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L321) vs `creation` (`creation.txt`, L491, exact)
- **Token match:** recall `0.6333`, precision `0.5938` (30 vs 32 words)
- **On mismatching page only (missing from canonical):** `expanded materials`, `nature sphere fire package cl`, `or higher`
- **On canonical page only (missing from mismatching):** `material caster level`, `feet`, `object lava and magma count as a harmful liquid`

| `advanced-talents` (L321) | `creation` (L491, exact) |
|---|---|
| ++++ ##000000\|Magma Mastery##<br>**Prerequisites:** Creation sphere, Expanded Materials: Plasma Production, Nature sphere (Fire package), CL 10th or higher.<br>You may create or alter lava and magma (3 cubic ft. equals a Small creature). | ++++ Magma Mastery (material)<br>**Prerequisites:** Creation sphere (Plasma Production (material)), caster level 10th.<br>You may create or alter lava and magma (3 cubic feet equals a Small object). Lava and magma count as a harmful liquid. |

### Mythical Material Maker (`mythical-material-maker`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L327) vs `creation` (`creation.txt`, L507, exact)
- **Token match:** recall `0.9542`, precision `0.817` (131 vs 153 words)
- **On mismatching page only (missing from canonical):** `expanded materials`, `cl or higher`, `cl`
- **On canonical page only (missing from mismatching):** `any material talent caster level`, `caster level`, `this can be done permanently with costly creation though the ...`

| `advanced-talents` (L327) | `creation` (L507, exact) |
|---|---|
| ++++ ##000000\|Mythical Material Maker##<br>**Prerequisites:** Creation sphere, Expanded Materials, 15th CL or higher.<br>Add adamantine and any similarly incredibly rare material that is known to you, subject to GM discretion, to the list of materials you can create.<br>Treat your CL as 1/2 for determining both size and duration for effects involving adamantine and similar extremely rare materials. … | ++++ Mythical Material Maker (material)<br>**Prerequisites:** Creation sphere (any (material) talent), caster level 15th.<br>Add adamantine and any similarly incredibly rare material that is known to you, subject to GM discretion, to the list of materials you can create. … |

### Ooze Originator (create) (`ooze-originator`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L335) vs `creation` (`creation.txt`, L515, exact)
- **Token match:** recall `0.9298`, precision `0.9298` (171 vs 171 words)
- **On mismatching page only (missing from canonical):** `expanded materials`, `cl`, `or higher`
- **On canonical page only (missing from mismatching):** `material caster level`, `an`, `hit dice`

| `advanced-talents` (L335) | `creation` (L515, exact) |
|---|---|
| … **Prerequisites:** Creation sphere, Expanded Materials: Acidic Creation, CL 5th or higher.<br>You may create and animate a self-sustaining ooze creature.<br>You must spend an additional spell point for every 4 HD of the desired ooze; you cannot create an ooze with more HD than your CL or that is larger than you can create. … | … **Prerequisites:** Creation sphere (Acidic Creation (material)), caster level 5th.<br>You may create and animate an ooze creature.<br>You must spend an additional spell point for every 4 Hit Dice of the desired ooze; you cannot create an ooze with more Hit Dice than your caster level or that is larger than you can create. … |

### Permanent Change (`permanent-change`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L343) vs `creation` (`creation.txt`, L523, exact)
- **Token match:** recall `0.9545`, precision `0.8268` (110 vs 127 words)
- **Changed negations:** `+unless`
- **On mismatching page only (missing from canonical):** `forge`, `cl or higher`, `mithril`
- **On canonical page only (missing from mismatching):** `alter`, `material forge alter caster level`, `or the use of the make whole advanced life talent`

| `advanced-talents` (L343) | `creation` (L523, exact) |
|---|---|
| … **Prerequisites:** Creation sphere, Change Material, Forge, Expanded Materials, 10th CL or higher.<br>When using your Change Material talent, you may spend an additional spell point to make the change an instantaneous effect; the change is permanent and cannot be dispelled. … | … **Prerequisites:** Creation sphere (Change Material (alter), Expanded Materials (material), Forge (alter)), caster level 10th.<br>When using your Change Material talent, you may spend an additional spell point to make the change an instantaneous effect; the change is permanent and cannot be dispelled. … |

## `advanced-talents` vs `destruction` (8)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `destruction.txt`

### Calamity (blast shape) (`calamity`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L582) vs `destruction` (`destruction.txt`, L547, exact)
- **Token match:** recall `0.8636`, precision `0.4419` (44 vs 86 words)
- **Changed numbers/dice/levels:** `-15th`, `+10th`, `+half`
- **On mismatching page only (missing from canonical):** `shape`, `15th cl`, `higher`
- **On canonical page only (missing from mismatching):** `shape`, `sculpt blast blast shape caster level 10th`, `destructive`

| `advanced-talents` (L582) | `destruction` (L547, exact) |
|---|---|
| … **Prerequisites:** Destruction sphere, Explosive Orb, Shape Blast, 15th CL or higher.<br>When creating a destructive blast, you may spend 2 spell points to shape your blast into either a Long-range line, a Medium-range cone, or a Close-radius burst centered within range.<br>^^**Errata:** Anyone in the area of effect may make a Reflex save for half damage.^^ | … **Prerequisites:** Destruction sphere (Explosive Orb (blast shape) or Sculpt Blast (blast shape)), caster level 10th.<br>When creating a destructive blast, you may spend 2 spell points to shape your destructive blast into a vast shape.<br>If you possess Explosive Orb, you may create a close range-radius burst centered within range. … |

### Crystal Cocoon (`crystal-cocoon`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L590) vs `destruction` (`destruction.txt`, L582, exact)
- **Token match:** recall `0.9643`, precision `0.8372` (112 vs 129 words)
- **Changed numbers/dice/levels:** `-10th`, `+10th`
- **On mismatching page only (missing from canonical):** `cl 10th`, `higher`, `hp`
- **On canonical page only (missing from mismatching):** `including either crystal blast`, `living crystal blast caster level 10th`, `or living crystal blast`

| `advanced-talents` (L590) | `destruction` (L582, exact) |
|---|---|
| … **Prerequisites:** Destruction sphere, any two blast type talents in the crystal blast type group, CL 10th or higher.<br>When using the Crystal Blast talent, you may spend an extra spell point to fully encase your targets in a shell of crystal. … | … **Prerequisites:** Destruction sphere (any two (blast type) talents in the crystal blast type group including either Crystal Blast or Living Crystal Blast), caster level 10th.<br>When using the Crystal Blast or Living Crystal Blast talent, you may spend an extra spell point to fully encase your targets in a shell of crystal. … |

### Disintegrate (blast type) (`disintegrate`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L596) vs `destruction` (`destruction.txt`, L608, exact)
- **Token match:** recall `0.9444`, precision `0.951` (144 vs 143 words)
- **On mismatching page only (missing from canonical):** `cl`, `or higher`, `make`
- **On canonical page only (missing from mismatching):** `caster level`, `attempt`, `destructive`

| `advanced-talents` (L596) | `destruction` (L608, exact) |
|---|---|
| … **Prerequisites:** Destruction sphere, CL 5th or higher.<br>You may spend a spell point to have your destructive blast deal untyped damage.<br>Any creature reduced to 0 or fewer hit points is entirely disintegrated, leaving behind only a trace of fine dust.<br>A disintegrated creature’s equipment is unaffected. … | … **Prerequisites:** Destruction sphere, caster level 5th.<br>You may spend a spell point to have your destructive blast deal untyped damage.<br>Any creature reduced to 0 or fewer hit points is entirely disintegrated, leaving behind only a trace of fine dust.<br>A disintegrated creature’s equipment is unaffected. … |

### Energy Cloud (blast shape) (`energy-cloud`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L604) vs `destruction` (`destruction.txt`, L618, exact)
- **Token match:** recall `0.8943`, precision `0.873` (123 vs 126 words)
- **On mismatching page only (missing from canonical):** `cl`, `or higher`, `ft`
- **On canonical page only (missing from mismatching):** `caster level`, `foot`, `feet`

| `advanced-talents` (L604) | `destruction` (L618, exact) |
|---|---|
| … **Prerequisites:** Destruction sphere, CL 10th or higher.<br>You may spend three spell points to make your destructive blast into a roiling cloud of destruction.<br>The cloud covers a 10 ft + 5 ft per 5 CLs radius, is 10 ft + 5 ft per 5 CLs tall, and is stationary unless directed by the caster to move as a move action, which it does at a rate of 20 ft + 5 ft per 2 CLs and persists for 1 minute per CL. | … **Prerequisites:** Destruction sphere, caster level 10th.<br>You may spend three spell points to make your destructive blast into a roiling cloud of destruction. … |

### Extreme Range (`extreme-range`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L610) vs `destruction` (`destruction.txt`, L655, exact)
- **Token match:** recall `0.8983`, precision `0.8833` (59 vs 60 words)
- **On mismatching page only (missing from canonical):** `cl`, `or higher`, `ft`
- **On canonical page only (missing from mismatching):** `range`, `caster level`, `feet`

| `advanced-talents` (L610) | `destruction` (L655, exact) |
|---|---|
| ++++ ##000000\|Extreme Range##<br>**Prerequisites:** Destruction sphere, Extended Range x2, CL 5th or higher.<br>Your destructive blast has a range of 1,000 ft + 100 ft per CL. Destructive blasts outside of your long range but inside this range can only target squares or large objects (ones the occupy more than one square), not individual creatures and take effect one round after being used. | ++++ Extreme Range<br>**Prerequisites:** Destruction sphere (Extended Range [range] x2), caster level 5th.<br>Your destructive blast has a range of 1,000 feet + 100 feet per caster level. Destructive blasts outside of your long range but inside this range can only target squares or large objects (ones the occupy more than one square), not individual creatures and take effect one round after being used. |

### Greater Admixture (`greater-admixture`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L616) vs `destruction` (`destruction.txt`, L667, exact)
- **Token match:** recall `0.9478`, precision `0.8258` (115 vs 132 words)
- **Changed numbers/dice/levels:** `+two`
- **On mismatching page only (missing from canonical):** `cl`, `or higher`, `cls`
- **On canonical page only (missing from mismatching):** `caster level`, `caster levels`, `caster level`

| `advanced-talents` (L616) | `destruction` (L667, exact) |
|---|---|
| … **Prerequisites:** Destruction sphere, Admixture, CL 5th or higher.<br>When using the admixture talent, you may spend an additional spell point to add a third blast type talent.<br>The damage dealt is split between the three blast types and the additional effects from each blast type apply normally.<br>If different damage die apply to the different types, use the largest. … | … **Prerequisites:** Destruction sphere (Admixture), caster level 5th.<br>When using the Admixture talent, you may spend an additional spell point to add a third (blast type) talent.<br>The damage dealt is split between the three blast types and the additional effects from each blast type apply normally.<br>If different damage die apply to the different types, use the largest. … |

### Penetrating Blast (`penetrating-blast`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L632) vs `destruction` (`destruction.txt`, L715, exact)
- **Token match:** recall `0.8095`, precision `0.5667` (42 vs 60 words)
- **Changed negations:** `+instead`
- **On mismatching page only (missing from canonical):** `cl`, `or higher`, `cl`
- **On canonical page only (missing from mismatching):** `caster level`, `caster level`, `become`

| `advanced-talents` (L632) | `destruction` (L715, exact) |
|---|---|
| … **Prerequisites:** Destruction sphere, CL 5th or higher.<br>Your destructive blast ignores energy resistance equal to your CL.<br>You may spend a spell point to increase this effect to twice your CL.<br>Treat Immunity as if it were Resistance 40 for this purpose. … | … **Prerequisites:** Destruction sphere, caster level 5th.<br>Your destructive blast ignores energy resistance equal to your caster level.<br>You may spend a spell point to increase this effect to become twice your caster level.<br>If a creature has immunity to your destructive blast’s damage type, treat that immunity as if it were ‘resistance 40’ instead of ‘immunity’ and calculate as normal. |

### Radiation Blast (blast type) (`radiation-blast`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L640) vs `destruction` (`destruction.txt`, L721, exact)
- **Token match:** recall `0.9533`, precision `0.3961` (150 vs 361 words)
- **Changed numbers/dice/levels:** `+four`, `+13`, `+1`, `+17`, `+1d4`, `+22` (+2 more)
- **Changed negations:** `+unless`, `+only`, `+instead`
- **On mismatching page only (missing from canonical):** `cl`, `or higher`, `pass`
- **On canonical page only (missing from mismatching):** `caster level`, `succeed at`, `destructive`

| `advanced-talents` (L640) | `destruction` (L721, exact) |
|---|---|
| ++++ ##000000\|Radiation Blast (blast type)##<br>**Prerequisites:** Destruction sphere, any two blast type talents in the fire blast type group, CL 5th or higher.<br>You may spend two additional spell points to have your destructive blast do half fire and half untyped damage.<br>Any creature damaged by the attack must pass a Fortitude save with your blast’s DC or suffer the effects of low radiation. … | ++++ Radiation Blast (blast type, fire, light)<br>**Prerequisites:** Destruction sphere (any two (blast type) talents in the fire blast type group), caster level 5th.<br>You may spend two additional spell points to have your destructive blast do half fire and half untyped damage. … |

## `advanced-talents` vs `divination` (8)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `divination.txt`

### Alternate Divinations, Advanced (sense) (`alternate-divinations-advanced`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L673) vs `divination` (`divination.txt`, L502, exact)
- **Token match:** recall `0.6222`, precision `0.3403` (442 vs 808 words)
- **Changed numbers/dice/levels:** `-1st`, `-30`, `-60`, `-1`, `+1st`, `+one` (+1 more)
- **Changed negations:** `-not`, `+only`, `+not`, `+cannot`, `+unless`
- **On mismatching page only (missing from canonical):** `prerequisites divination sphere 1st cl or higher`, `grant`, `lifesense if you possess the life sphere`
- **On canonical page only (missing from mismatching):** `prerequisites divination sphere caster level 1st creation material sense material ...`

| `advanced-talents` (L673) | `divination` (L502, exact) |
|---|---|
| … **Prerequisites:** Divination sphere, 1st CL or higher.<br>Like alternate divinations, this advanced talent grants additional divinations depending upon what other spheres you know.<br>Unlike alternate divinations however, this advanced talent grant new sense abilities instead of divine abilities.<br>* Lifesense: If you possess the Life sphere, you may spend a spell point to gain the lifesense ability. … | … **Prerequisites:** Divination sphere, caster level 1st.<br>Like alternate divinations, this advanced talent grants additional divinations depending upon what other spheres you know.<br>Unlike alternate divinations, however, this advanced talent grants new sense abilities instead of divine abilities. … |

### Discern Location (divine) (`discern-location`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L685) vs `divination` (`divination.txt`, L593, exact)
- **Token match:** recall `0.9714`, precision `0.9315` (140 vs 146 words)
- **Changed negations:** `+no`
- **On mismatching page only (missing from canonical):** `cl or higher`, `discern`
- **On canonical page only (missing from mismatching):** `divine`, `range caster level`, `divine`

| `advanced-talents` (L685) | `divination` (L593, exact) |
|---|---|
| ++++ ##000000\|Discern Location (divine)## [Core]<br>**Prerequisites:** Divination sphere, Dowsing, Greater Divine, 15th CL or higher.<br>You may spend 3 spell points to discern the location of any one creature or object.<br>To find a creature, you must have seen the creature or have some item that once belonged to it.<br>To find an object, you must have touched it at least once. … | ++++ Discern Location (divine) [utility]<br>**Prerequisites:** Divination sphere (Dowsing (divine), Greater Divine [range]), caster level 15th.<br>You may spend 3 spell points to divine the location of any one creature or object.<br>To find a creature, you must have seen the creature or have some item that once belonged to it.<br>To find an object, you must have touched it at least once. … |

### Divine Knowledge (divine) (`divine-knowledge`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L713) vs `divination` (`divination.txt`, L619, exact)
- **Token match:** recall `0.9691`, precision `0.9447` (194 vs 199 words)
- **Changed numbers/dice/levels:** `+1 -> 1`
- **On mismatching page only (missing from canonical):** `cl or higher`, `delve`, `+1`
- **On canonical page only (missing from mismatching):** `advanced divine caster level`, `divine for knowledge delving`, `1`

| `advanced-talents` (L713) | `divination` (L619, exact) |
|---|---|
| ++++ ##000000\|Divine Knowledge (divine)## [Core]<br>**Prerequisites:** Divination sphere, Read Omens, 10th CL or higher<br>You may spend 3 spell points to delve the universe for the answer to a specific question.<br>Delving in this manner is not an exact practice, and the only answers you may receive are ‘yes’, ‘no’, ‘unclear’, or ‘unknown’.<br>You have a 50% chance +1% per CL of gaining a true answer. … | ++++ Divine Knowledge (divine) [utility]<br>**Prerequisites:** Divination sphere (Read Omens (advanced, divine)), caster level 10th.<br>You may spend 3 spell points to divine for knowledge, delving the universe for the answer to a specific question.<br>Delving in this manner is not an exact practice, and the only answers you may receive are ‘yes’, ‘no’, ‘unclear’, or ‘unknown’. … |

### Expansive Vision (`expansive-vision`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L727) vs `divination` (`divination.txt`, L627, exact)
- **Token match:** recall `0.6`, precision `0.7059` (60 vs 51 words)
- **Changed numbers/dice/levels:** `-100`, `-10`, `400 -> two`, `+40 -> one`
- **Changed negations:** `+instead`
- **On mismatching page only (missing from canonical):** `widen sight`, `cl or higher`, `your`
- **On canonical page only (missing from mismatching):** `caster level`, `a`, `or medium range to long range`

| `advanced-talents` (L727) | `divination` (L627, exact) |
|---|---|
| ++++ ##000000\|Expansive Vision##<br>**Prerequisites:** Divination sphere, Widen Sight, 10th CL or higher.<br>You may spend an additional spell point to increase the range of your sense abilities from close range to medium range (100 ft + 10 ft per CL). This advanced talent may be taken up-to two times, increasing the range from medium to long range (400 ft +40 ft per CL). | ++++ Expansive Vision<br>**Prerequisites:** Divination sphere, caster level 10th.<br>You may spend an additional spell point to increase the range of a sense from close range to medium range, or medium range to long range. This advanced talent may be taken up-to two times, increasing the range by two steps instead of one. |

### Greater Scrying (divine) (`greater-scrying`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L733) vs `divination` (`divination.txt`, L651, exact)
- **Token match:** recall `0.942`, precision `0.9155` (69 vs 71 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `ft`
- **On canonical page only (missing from mismatching):** `range`, `advanced`, `divine caster level`

| `advanced-talents` (L733) | `divination` (L651, exact) |
|---|---|
| ++++ ##000000\|Greater Scrying (divine)##<br>**Prerequisites:** Divination sphere, Greater Divine, Scrying, Viewing; 15th CL or higher.<br>When using the scrying advanced talent, you may spend an additional spell point to decrease the action needed to concentrate on the effect by 1 step (normally a full-round action to a standard). … | ++++ Greater Scrying (divine) [utility]<br>**Prerequisites:** Divination sphere (Greater Divine [range], Scrying (advanced), Viewing (divine)), caster level 15th.<br>When using the Scrying advanced talent, you may spend an additional spell point to decrease the action needed to concentrate on the effect by 1 step (normally a full-round action to a standard). … |

### Penetrating Divination (`penetrating-divination`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L739) vs `divination` (`divination.txt`, L679, exact)
- **Token match:** recall `0.8`, precision `0.7711` (80 vs 83 words)
- **Changed numbers/dice/levels:** `+15`, `-15`, `+30`, `-30`
- **On mismatching page only (missing from canonical):** `cl or higher`, `ft`, `or 15 ft of wood`
- **On canonical page only (missing from mismatching):** `caster level`, `15 feet of wood or dirt`, `feet`

| `advanced-talents` (L739) | `divination` (L679, exact) |
|---|---|
| … **Prerequisites:** Divination sphere, 1st CL or higher.<br>When using Divination sphere talents or abilities, any divine or sense abilities normally blocked by dense substances, can now penetrate 5 ft of stone, 6 inches of common metal, a half inch of lead, or 15 ft of wood. … | … **Prerequisites:** Divination sphere, caster level 1st.<br>When using Divination sphere talents or abilities, any divine or sense abilities normally blocked by dense substances, can now penetrate 15 feet of wood or dirt, 5 feet of stone, 6 inches of common metal, or a half inch of lead. … |

### Trapfinding (sense) (`trapfinding`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L774) vs `divination` (`divination.txt`, L751, exact)
- **Token match:** recall `0.8704`, precision `0.8868` (54 vs 53 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `cl`, `skill`
- **On canonical page only (missing from mismatching):** `sense caster level`, `caster level`, `magic`

| `advanced-talents` (L774) | `divination` (L751, exact) |
|---|---|
| ++++ ##000000\|Trapfinding (sense)##<br>**Prerequisites:** Divination sphere, See Hazard, 1st CL or higher.<br>You may spend a spell point to gain a special sense that lets you add 1/2 your CL to Perception skill checks made to locate traps and to Disable Device skill checks (minimum +1). In addition, you may disable magical traps as a rogue. | ++++ Trapfinding (sense)<br>**Prerequisites:** Divination sphere (See Hazard (sense)), caster level 1st.<br>You may spend a spell point to gain a special sense that lets you add 1/2 your caster level to Perception checks made to locate traps and to Disable Device checks (minimum +1). In addition, you may disable magic traps as a rogue. |

### Unobscured Vision (sense) (`unobscured-vision`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L788) vs `divination` (`divination.txt`, L769, exact)
- **Token match:** recall `0.8734`, precision `0.9324` (79 vs 74 words)
- **Changed numbers/dice/levels:** `-30`
- **On mismatching page only (missing from canonical):** `cl or higher`, `your`, `of unobscured vision is 30 feet`
- **On canonical page only (missing from mismatching):** `sense caster level`, `within close`

| `advanced-talents` (L788) | `divination` (L769, exact) |
|---|---|
| … **Prerequisites:** Divination sphere, Ghost Sight, 10th CL or higher.<br>You may spend 3 spell points to gain a special sense that grants the ability to see into and through solid matter.<br>Your range of unobscured vision is 30 feet, with the viewer seeing as if he were looking at something in normal light even if there is no illumination. … | … **Prerequisites:** Divination sphere (Ghost Sight (sense)), caster level 10th.<br>You may spend 3 spell points to gain a special sense that grants the ability to see into and through solid matter within close range, with the viewer seeing as if he were looking at something in normal light even if there is no illumination. … |

## `sphere-focused-feats` vs `creation` (8)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `creation.txt`

### Before Creation Comes Destruction (`before-creation-comes-destruction`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L209) vs `creation` (`creation.txt`, L570, exact)
- **Token match:** recall `0.9431`, precision `0.9667` (123 vs 120 words)
- **On mismatching page only (missing from canonical):** `prerequisites`, `function`, `hp`
- **On canonical page only (missing from mismatching):** `prerequisite`, `ability`, `hit points`

| `sphere-focused-feats` (L209) | `creation` (L570, exact) |
|---|---|
| … **Prerequisites:** Creation sphere.<br>**Benefit:** You gain a pool of temporary spell points that can only be used to create objects.<br>This pool has a maximum value equal your casting ability modifier (minimum 1).<br>When using the destroy function of alter, if you reduce an object to 0 hp you may gain 1 temporary spell point up to your maximum value. … | … **Prerequisite:** Creation sphere.<br>**Benefit:** You gain a pool of temporary spell points that can only be used to create objects.<br>This pool has a maximum value equal your casting ability modifier (minimum 1).<br>When using the Destroy ability of alter, if you reduce an object to 0 hit points you may gain 1 temporary spell point up to your maximum value. … |

### Creation Mastery (`creation-mastery`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L214) vs `creation` (`creation.txt`, L586, exact)
- **Token match:** recall `0.7333`, precision `0.7719` (60 vs 57 words)
- **Changed negations:** `-only`
- **On mismatching page only (missing from canonical):** `expanded materials`, `for create effects this only affects type`, `be created with expanded materials or other`
- **On canonical page only (missing from mismatching):** `material talent`, `when determining the types`, `you`

| `sphere-focused-feats` (L214) | `creation` (L586, exact) |
|---|---|
| … **Prerequisites:** Creation sphere, Expanded Materials (any).<br>**Benefit:** Treat your character level as your caster level for create effects.<br>This only affects type of materials that can be created (with Expanded Materials or other talents).<br>This has no effect on total size of materials, duration, or any use of alter.<br>**Special:** You cannot have both Creation Mastery and Master of Remaking. | … **Prerequisites:** Creation sphere (any (material) talent).<br>**Benefit:** Treat your character level as your caster level when determining the types of materials that you can create, such as through your (material) talents.<br>This has no effect on total size of materials, duration, or any use of alter.<br>**Special:** You cannot have both Creation Mastery and Master Of Remaking. |

### Master of Remaking (`master-of-remaking`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L249) vs `creation` (`creation.txt`, L656, exact)
- **Token match:** recall `0.6727`, precision `0.6491` (55 vs 57 words)
- **On mismatching page only (missing from canonical):** `prerequisites`, `effects this affects the types of materials that can be ...`, `and`
- **On canonical page only (missing from mismatching):** `prerequisite`, `when determining which objects you may`, `such as through your material`

| `sphere-focused-feats` (L249) | `creation` (L656, exact) |
|---|---|
| ++++ Master of Remaking<br>**Prerequisites:** Creation sphere.<br>**Benefit:** Treat your character level as your caster level for alter effects. This affects the types of materials that can be altered (with Expanded Materials or other talents) and damage dealt/healed. This has no effect on any use of create.<br>**Special:** You cannot have both Creation Mastery and Master of Remaking. | ++++ Master Of Remaking<br>**Prerequisite:** Creation sphere.<br>**Benefit:** Treat your character level as your caster level for when determining which objects you may alter, such as through your (material) talents, as well as your damage dealt/healed with Repair or Destroy. This has no effect on any use of create.<br>**Special:** You cannot have both Creation Mastery and Master Of Remaking. |

### Wall Master (`wall-master`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L256) vs `creation` (`creation.txt`, L702, exact)
- **Token match:** recall `0.9565`, precision `0.6471` (23 vs 34 words)
- **Changed numbers/dice/levels:** `+10`
- **On mismatching page only (missing from canonical):** `prerequisites`
- **On canonical page only (missing from mismatching):** `prerequisite`, `and built out of entirely 10 feet by 10 feet ...`

| `sphere-focused-feats` (L256) | `creation` (L702, exact) |
|---|---|
| ++++ Wall Master<br>**Prerequisites:** Creation sphere<br>**Benefit:** When attempting to create a wall anchored into another object, double the size of the wall you can create. | ++++ Wall Master<br>**Prerequisite:** Creation sphere.<br>**Benefit:** When attempting to create a wall anchored into another object and built out of entirely 10 feet-by-10-feet segments, double the size of the wall you can create. |

### Wondrous Wardrobe (`wondrous-wardrobe`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L261) vs `creation` (`creation.txt`, L708, exact)
- **Token match:** recall `0.8444`, precision `0.987` (270 vs 231 words)
- **Changed numbers/dice/levels:** `-1`, `-2`
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `classic substances`, `cl`, `since the create or alter is an instantaneous effect this ...`
- **On canonical page only (missing from mismatching):** `material`, `caster level`

| `sphere-focused-feats` (L261) | `creation` (L708, exact) |
|---|---|
| … **Prerequisites:** Creation sphere, Expanded Materials: Classic Substances<br>**Benefit:** You need not spend a spell point to create or alter non-magical clothing, non-magical fake jewelry, or other parts of a mundane disguise.<br>You are still limited to the materials you can create.<br>Fake jewelry created by this talent is difficult to tell apart from real jewels at a glance. … | … **Prerequisites:** Creation sphere (Expanded Materials (material)).<br>**Benefit:** You need not spend a spell point to create or alter non-magical clothing, non-magical fake jewelry, or other parts of a mundane disguise.<br>You are still limited to the materials you can create.<br>Fake jewelry created by this talent is difficult to tell apart from real jewels at a glance. … |

### Reforge Object (`reforge-object`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L683) vs `creation` (`creation.txt`, L684, exact)
- **Token match:** recall `0.9574`, precision `0.8491` (47 vs 53 words)
- **On mismatching page only (missing from canonical):** `youve`, `creation`
- **On canonical page only (missing from mismatching):** `enhancement sphere`, `enhance creation sphere`, `you have`

| `sphere-focused-feats` (L683) | `creation` (L684, exact) |
|---|---|
| ++++ Reforge Object<br>**Prerequisites:** Animate Object, Potent Alteration.<br>**Benefit:** You do not need to spend an additional spell point when altering an Animated Object you’ve created. In addition, you may freely re-assign a creation point when altering an Animated Object in a way that affects its material or shape. | ++++ Reforge Object (Dual Sphere)<br>**Prerequisites:** Enhancement sphere (Animate Object (enhance)), Creation sphere (Potent Alteration).<br>**Benefit:** You do not need to spend an additional spell point when altering an animated object you have created. In addition, you may freely re-assign a construction point when altering an Animated Object in a way that affects its material or shape. |

### Alloy Creation (`alloy-creation`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L902) vs `creation` (`creation.txt`, L556, exact)
- **Token match:** recall `0.5843`, precision `0.5843` (89 vs 89 words)
- **Changed numbers/dice/levels:** `+one`, `-twice`, `-one`
- **Changed negations:** `-not`, `+not`
- **On mismatching page only (missing from canonical):** `geomancing`, `while this does not increase your actual recover ore size`, `powers dependent on`
- **On canonical page only (missing from mismatching):** `nature sphere`, `package`, `when using metal`

| `sphere-focused-feats` (L902) | `creation` (L556, exact) |
|---|---|
| ++++ Alloy Creation<br>**Prerequisites:** Creation Sphere, Metal Geomancing.<br>**Benefit:** When using your Creation sphere abilities, you may create and alter objects made from metals you can summon with your recover ore Nature sphere ability, even if you do not possess the Expanded Materials Creation talent. … | ++++ Alloy Creation (Dual Sphere)<br>**Prerequisites:** Creation sphere, Nature sphere ((metal) package).<br>**Benefit:** When using your Creation sphere abilities, you may create and alter objects made from metals you can summon with your Recover Ore Nature sphere ability, even if you do not possess the Expanded Materials Creation talent. … |

### Kinetic Creation (`kinetic-creation`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L1056) vs `creation` (`creation.txt`, L648, exact)
- **Token match:** recall `0.9528`, precision `0.8487` (106 vs 119 words)
- **Changed numbers/dice/levels:** `-7th`, `+7th`
- **Changed negations:** `+no`, `+cannot`, `+not`
- **On mismatching page only (missing from canonical):** `caster level 7th`, `but`, `or`
- **On canonical page only (missing from mismatching):** `caster level 7th`, `has no weight and cannot be moved save by you ...`, `but not if`

| `sphere-focused-feats` (L1056) | `creation` (L648, exact) |
|---|---|
| ++++ Kinetic Creation<br>**Prerequisites:** Caster level 7th, Creation Sphere, Telekinesis Sphere<br>**Benefit:** You can create items out of telekinetic force instead of matter.<br>Objects made this way cannot incorporate any other materials and must be simple in construction, lacking intricate details or complex moving parts. … | ++++ Kinetic Creation (Dual Sphere)<br>**Prerequisites:** Creation sphere, Telekinesis sphere, caster level 7th.<br>**Benefit:** You can create items out of telekinetic force instead of matter.<br>Objects made this way cannot incorporate any other materials and must be simple in construction, lacking intricate details or complex moving parts. … |

## `advanced-talents` vs `alteration` (7)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `alteration.txt`

### Diffuse Swarm (`diffuse-swarm`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L13) vs `alteration` (`alteration.txt`, L755, exact)
- **Token match:** recall `0.8936`, precision `0.84` (47 vs 50 words)
- **On mismatching page only (missing from canonical):** `transformation`, `cl or higher`, `transformation`
- **On canonical page only (missing from mismatching):** `shape caster level`, `the`, `trait from swarm shape`

| `advanced-talents` (L13) | `alteration` (L755, exact) |
|---|---|
| ++++ ##000000\|Diffuse Swarm##<br>**Prerequisites:** Alteration sphere, Swarm Transformation, 10th CL or higher.<br>When using swarm transformation, you may reduce the size of the creatures in the swarm to Diminutive. At 15th level, you may choose to reduce their size to Fine. Diminutive and Fine swarms are immune to weapon damage. | ++++ Diffuse Swarm<br>**Prerequisites:** Alteration sphere (Swarm Shape), caster level 10th.<br>When using the Swarm trait from Swarm Shape, you may reduce the size of the creatures in the swarm to Diminutive.<br>At 15th level, you may choose to reduce their size to Fine. Diminutive and Fine swarms are immune to weapon damage. |

### Fusion (`fusion`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L33) vs `alteration` (`alteration.txt`, L795, exact)
- **Token match:** recall `0.8061`, precision `0.6896` (722 vs 844 words)
- **Changed numbers/dice/levels:** `-5th`, `-one`, `-two`, `+5th`, `+one`, `+0` (+1 more)
- **Changed negations:** `-only`, `+only`, `+not`
- **On mismatching page only (missing from canonical):** `5th cl or higher`, `the amalgamated body has the`, `of either creature at your choice increasing its`
- **On canonical page only (missing from mismatching):** `caster level 5th when doing so choose one of the ...`

| `advanced-talents` (L33) | `alteration` (L795, exact) |
|---|---|
| … **Prerequisites:** Alteration sphere, Mass Alteration, 5th CL or higher.<br>You may spend a spell point to target two creatures adjacent to each other with your shapeshift and merge them together into one amalgamated body. … | … **Prerequisites:** Alteration sphere (Mass Alteration), caster level 5th.<br>You may spend a spell point to target two creatures adjacent to each other with your shapeshift and merge them together into one amalgamated body.<br>When doing so, choose one of the creatures to be the primary creature and one to be the secondary creature. … |

### Homogenize (`homogenize`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L53) vs `alteration` (`alteration.txt`, L821, exact)
- **Token match:** recall `0.8704`, precision `0.8545` (54 vs 55 words)
- **On mismatching page only (missing from canonical):** `transformation`, `cl or higher`, `transformation`
- **On canonical page only (missing from mismatching):** `shapeshift caster level`, `shapeshift`, `caster level`

| `advanced-talents` (L53) | `alteration` (L821, exact) |
|---|---|
| ++++ ##000000\|Homogenize##<br>**Prerequisites:** Alteration sphere, Twisted Transformation, 15th CL or higher.<br>You may spend an additional spell point to increase the damage from twisted transformation to 10 damage per CL, with a Fortitude save to negate this increase. A creature reduced to 0 hp or below by this ability becomes a homogenous pool of organic material. | ++++ Homogenize<br>**Prerequisites:** Alteration sphere (Twisted Shapeshift), caster level 15th.<br>You may spend an additional spell point to increase the damage from Twisted Shapeshift to 10 damage per caster level, with a Fortitude save to negate this increase. A creature reduced to 0 hit points or below by this ability becomes a homogenous pool of organic material. |

### Manipulate Healing (`manipulate-healing`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L59) vs `alteration` (`alteration.txt`, L827, exact)
- **Token match:** recall `0.725`, precision `0.6591` (120 vs 132 words)
- **Changed negations:** `+not`
- **On mismatching page only (missing from canonical):** `cl or higher`, `traits`, `requires fast healing block healing you may remove any fast ...`
- **On canonical page only (missing from mismatching):** `caster level`, `trait options`, `block healing you may remove any fast healing or regeneration ...`

| `advanced-talents` (L59) | `alteration` (L827, exact) |
|---|---|
| … **Prerequisites:** Alteration sphere, Vitality, 10th CL or higher.<br>You may spend an additional spell point to add the following traits to your forms: … | … **Prerequisites:** Alteration sphere (Vitality), caster level 10th.<br>You may spend an additional spell point to add the following trait options to your forms:<br>**Block Healing:** You may remove any fast healing or regeneration the target possesses.<br>Additionally, any attempt to magically heal the target requires a magical skill check against your MSD. … |

### Permanent Transformation (`permanent-transformation`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L67) vs `alteration` (`alteration.txt`, L854, exact)
- **Token match:** recall `0.968`, precision `0.8176` (125 vs 148 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `pass`
- **On canonical page only (missing from mismatching):** `lingering transformation caster level`, `succeed at`, `the make whole advanced life talent as well as polymorph ...`

| `advanced-talents` (L67) | `alteration` (L854, exact) |
|---|---|
| … **Prerequisites:** Alteration sphere, 10th CL or higher.<br>When applying a shapeshift, you may spend 2 spell points to change your shapeshift into an instantaneous effect, permanently changing the creature into the new form.<br>Because this is an instantaneous effect, it cannot be dispelled once placed. … | … **Prerequisites:** Alteration sphere (Lingering Transformation), caster level 10th.<br>When applying a shapeshift, you may spend 2 spell points to change your shapeshift into an instantaneous effect, permanently changing the creature into the new form.<br>Because this is an instantaneous effect, it cannot be dispelled once placed. … |

### Size Mastery (`size-mastery`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L73) vs `alteration` (`alteration.txt`, L882, exact)
- **Token match:** recall `0.3386`, precision `0.6935` (127 vs 62 words)
- **Changed numbers/dice/levels:** `20 -> 20th`, `--2`, `-+2`, `-+4`, `--4`
- **On mismatching page only (missing from canonical):** `cl or higher`, `granted`, `or decrease it to`
- **On canonical page only (missing from mismatching):** `caster level`, `maximum minimum possible`, `caster level 20th`

| `advanced-talents` (L73) | `alteration` (L882, exact) |
|---|---|
| … **Prerequisites:** Alteration sphere, Size Change, 15th CL or higher.<br>When using the Size Change talent, you may spend an additional spell point to increase the granted size to Gargantuan or decrease it to Fine.<br>At CL 20, you may instead spend two additional spell points to increase the granted size to Colossal.<br>See **Table: Enlarge** and **Table: Reduce** below for cumulative statistic changes: | … **Prerequisites:** Alteration sphere (Size Change), caster level 15th.<br>When using the Size Change talent, you may spend an additional spell point to increase the maximum/minimum possible size to Gargantuan/Fine.<br>At caster level 20th, you may instead spend two additional spell points to increase the maximum size to Colossal. … |

### Transform Object (`transform-object`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L113) vs `alteration` (`alteration.txt`, L912, exact)
- **Token match:** recall `0.9732`, precision `0.8841` (149 vs 164 words)
- **Changed negations:** `+not`
- **On mismatching page only (missing from canonical):** `cl or higher`, `form`
- **On canonical page only (missing from mismatching):** `transformation caster level`, `note undead and constructs do not qualify as objects for ...`, `transformation`

| `advanced-talents` (L113) | `alteration` (L912, exact) |
|---|---|
| … **Prerequisites:** Alteration sphere, Object Transformation, 1st CL or higher.<br>You may spend a spell point to target objects with your shapeshift.<br>You may not apply Blank Form to an object.<br>Use the base statistics of an animated object of the object’s size to determine the resulting creature’s statistics. … | … **Prerequisites:** Alteration sphere (Object Transformation (transformation)), caster level 1st.<br>You may spend a spell point to target objects with your shapeshift.<br>(Note: Undead and constructs do not qualify as objects for the purpose of this talent.) You may not apply Blank Transformation to an object. … |

## `sphere-focused-feats` vs `combat-feats` (7)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `combat-feats.txt`

### Precision Bombardment (`precision-bombardment`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L237) vs `combat-feats` (`combat-feats.txt`, L362, exact)
- **Token match:** recall `0.3351`, precision `0.5333` (191 vs 120 words)
- **Changed numbers/dice/levels:** `-40`, `+40`, `-20`, `-100`
- **Changed negations:** `-no`
- **On mismatching page only (missing from canonical):** `create`, `when doing so the`, `targets normal ac rather than touch ac but has a ...`
- **On canonical page only (missing from mismatching):** `created`, `or attack them with created momentum and are doing so ...`, `for all purposes you may apply feats to your`

| `sphere-focused-feats` (L237) | `combat-feats` (L362, exact) |
|---|---|
| ++++ Precision Bombardment<br>**Prerequisites:** Creation sphere, Create Momentum<br>**Benefit:** When using create to drop objects on a target, you may treat the attack as a weapon attack roll.<br>When doing so the attack targets normal ac rather than touch ac, but has a range increment of 40 ft. with no maximum increment. … | +++ Precision Bombardment (Combat)<br>**Prerequisites:** Creation sphere (Created Momentum). … |

### Deadly Targeting (`deadly-targeting`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L471) vs `combat-feats` (`combat-feats.txt`, L101, exact)
- **Token match:** recall `0.9412`, precision `0.9412` (17 vs 17 words)
- **On mismatching page only (missing from canonical):** `prerequisites`
- **On canonical page only (missing from mismatching):** `prerequisite`

| `sphere-focused-feats` (L471) | `combat-feats` (L101, exact) |
|---|---|
| ++++ Deadly Targeting<br>**Prerequisites:** Destruction sphere<br>**Benefit:** The base critical threat range of your destructive blast increases to 19-20. | +++ Deadly Targeting (Combat)<br>**Prerequisite:** Destruction sphere.<br>**Benefit:** The base critical threat range of your destructive blast increases to 19-20. |

### Improved Energy Leap (`improved-energy-leap`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L547) vs `combat-feats` (`combat-feats.txt`, L223, exact)
- **Token match:** recall `0.9048`, precision `0.8769` (63 vs 65 words)
- **On mismatching page only (missing from canonical):** `talent`, `talent`, `the`
- **On canonical page only (missing from mismatching):** `destruction sphere`, `blast shape`, `blast shape`

| `sphere-focused-feats` (L547) | `combat-feats` (L223, exact) |
|---|---|
| ++++ Improved Energy Leap<br>**Prerequisites:** Energy Leap talent, Explosive Orb Talent<br>**Benefit:** When you end your movement when using the Energy Leap Talent, you may choose to also deal your destructive blast damage in a burst centered on your square with a 5 ft radius, + 5 ft per 10 caster levels.<br>Creatures that take damage from your Energy Leap do not suffer additional damage from the burst. | +++ Improved Energy Leap (Combat)<br>**Prerequisites:** Destruction sphere (Energy Leap (blast shape), Explosive Orb (blast shape)).<br>**Benefit:** When you end your movement when using Energy Leap, you may choose to also deal your destructive blast damage in a burst centered on your square with a 5-foot radius, + 5 feet per 10 caster levels. … |

### Rebuff, Superior (`rebuff-superior`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L599) vs `combat-feats` (`combat-feats.txt`, L439, exact)
- **Token match:** recall `1`, precision `0.8125` (26 vs 32 words)
- **On canonical page only (missing from mismatching):** `blast shape`, `rebuff improved`, `class feature`

| `sphere-focused-feats` (L599) | `combat-feats` (L439, exact) |
|---|---|
| ++++ Rebuff, Superior<br>**Prerequisites:** Destruction sphere, Rebuff, Improved Evasion.<br>**Benefit:** When using the Rebuff talent to provide cover to allies, you also grant them the benefits of Improved Evasion. | +++ Rebuff, Superior (Combat)<br>**Prerequisites:** Destruction sphere (Rebuff (blast shape)), Improved Rebuff, improved evasion class feature.<br>**Benefit:** When using the Rebuff talent to provide cover to allies, you also grant them the benefits of improved evasion. |

### Tether Adept (`tether-adept`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L611) vs `combat-feats` (`combat-feats.txt`, L520, exact)
- **Token match:** recall `0.9464`, precision `0.9286` (261 vs 266 words)
- **Changed negations:** `+only`
- **On mismatching page only (missing from canonical):** `talent`, `making`, `ogl reference for akashic mysteries as wording from lashing spinnerets ...`
- **On canonical page only (missing from mismatching):** `blast shape`, `this can only work to a maximum range of close ...`, `attempting`

| `sphere-focused-feats` (L611) | `combat-feats` (L520, exact) |
|---|---|
| ++++ Tether Adept<br>**Prerequisites:** Destruction sphere, Energy Tether talent<br>**Benefit:** When using the Energy Tether blast shape, instead of targeting a creature, you can anchor it to a solid surface within its range such as a wall or ceiling (but not floor) as a standard action. … | +++ Tether Adept (Combat)<br>**Prerequisites:** Destruction sphere (Energy Tether (blast shape)).<br>**Benefit:** When using the Energy Tether blast shape, instead of targeting a creature, you can anchor it to a solid surface within its range such as a wall or ceiling (but not floor) as a standard action.<br>This can only work to a maximum range of close, whatever your destructive blast’s maximum range. … |

### Martial Aegis (`martial-aegis`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L1013) vs `combat-feats` (`combat-feats.txt`, L259, exact)
- **Token match:** recall `0.96`, precision `0.8276` (50 vs 58 words)
- **Changed negations:** `+not`
- **On mismatching page only (missing from canonical):** `protection sphere`
- **On canonical page only (missing from mismatching):** `protection sphere`, `for the purpose of effect but not duration`

| `sphere-focused-feats` (L1013) | `combat-feats` (L259, exact) |
|---|---|
| ++++ Martial Aegis [Abj. HB]<br>**Prerequisites:** Base attack bonus +1, Protection sphere.<br>**Benefit:** When you create an aegis on yourself, you may use your base attack bonus as your caster level. If you use a (succor) talent on this aegis, you may also use your base attack bonus as your caster level for the succor. | +++ Martial Aegis (Combat)<br>**Prerequisites:** Protection sphere, base attack bonus +1.<br>**Benefit:** When you create an aegis on yourself, you may use your base attack bonus as your caster level for the purpose of effect (but not duration). If you use a (succor) talent on this aegis, you may also use your base attack bonus as your caster level for the succor. |

### Martial Magic (`martial-totem`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L1124) vs `combat-feats` (`combat-feats.txt`, L278, exact)
- **Token match:** recall `0.9412`, precision `0.9412` (34 vs 34 words)
- **On mismatching page only (missing from canonical):** `war sphere`
- **On canonical page only (missing from mismatching):** `war sphere`

| `sphere-focused-feats` (L1124) | `combat-feats` (L278, exact) |
|---|---|
| ++++ Martial Magic<br>**Prerequisites:** Base Attack Bonus +1, War sphere.<br>**Benefit:** When you create a totem, you may use your base attack bonus as your War caster level for purposes of effect (but not size or duration). | +++ Martial Totem (Combat)<br>**Prerequisites:** War sphere, base attack bonus +1.<br>**Benefit:** When you create a totem, you may use your base attack bonus as your War caster level for purposes of effect (but not size or duration). |

## `sphere-focused-feats` vs `death` (7)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `death.txt`

### Crimson Theurgy (`crimson-theurgy`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L118) vs `death` (`death.txt`, L721, exact)
- **Token match:** recall `0.9346`, precision `0.9259` (107 vs 108 words)
- **On mismatching page only (missing from canonical):** `greater ghost strike`, `control`, `greater ghost strike`
- **On canonical page only (missing from mismatching):** `mass death magic`, `blood magic`, `mass death magic`

| `sphere-focused-feats` (L118) | `death` (L721, exact) |
|---|---|
| ++++ Crimson Theurgy<br>**Prerequisites:** Blood sphere, Death sphere.<br>**Benefit:** When determining the range of your ghost strike and Blood sphere effects, you may use the longer of your blood control and ghost strike ranges.<br>This does not increase the size of the cone from the Greater Ghost Strike talent. … | ++++ Crimson Theurgy (Dual Sphere)<br>**Prerequisites:** Blood sphere, Death sphere.<br>**Benefit:** When determining the range of your ghost strike and Blood sphere effects, you may use the longer of your blood control and ghost strike ranges.<br>This does not increase the size of the cone from the Mass Death Magic talent. … |

### Anemic Wounds (`anemic-wounds`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L358) vs `death` (`death.txt`, L655, exact)
- **Token match:** recall `0.9351`, precision `0.9231` (77 vs 78 words)
- **On mismatching page only (missing from canonical):** `an msb`, `increase their dc`
- **On canonical page only (missing from mismatching):** `ghost strike`, `a magical skill`, `increases`

| `sphere-focused-feats` (L358) | `death` (L655, exact) |
|---|---|
| … **Prerequisites:** Death sphere, Bleeding Wounds.<br>**Benefit:** Magical healing does not stop your bleed effects unless their caster succeeds at an MSB check against you.<br>Healing from class features (such as lay on hands) use their class level as their MSB for this purpose. … | … **Prerequisites:** Death sphere (Bleeding Wounds (ghost strike)).<br>**Benefit:** Magical healing does not stop your bleed effects unless their caster succeeds at a magical skill check against you.<br>Healing from class features (such as lay on hands) use their class level as their MSB for this purpose. … |

### Channeled Detonation (`channeled-detonation`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L365) vs `death` (`death.txt`, L695, exact)
- **Token match:** recall `0.928`, precision `0.9508` (125 vs 122 words)
- **Changed numbers/dice/levels:** `-5th`, `+5th`
- **On mismatching page only (missing from canonical):** `death sphere 5th`, `or higher`, `ft`
- **On canonical page only (missing from mismatching):** `death sphere`, `5th`, `feet`

| `sphere-focused-feats` (L365) | `death` (L695, exact) |
|---|---|
| ++++ Channeled Detonation<br>You can overcharge your connection with your undead using your channel energy ability.<br>**Prerequisites:** Ability to channel negative energy, Death sphere, 5th caster level or higher.<br>**Benefit:** You can spend a use of your channel energy ability as a standard action to detonate a mindless undead you control within 30 ft. … | ++++ Channeled Detonation (Channeling)<br>You can overcharge your connection with your undead using your channel energy ability.<br>**Prerequisites:** Death sphere, ability to channel negative energy, caster level 5th. … |

### Dispatch the Weak (`dispatch-the-weak`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L381) vs `death` (`death.txt`, L739, exact)
- **Token match:** recall `0.9211`, precision `0.9722` (38 vs 36 words)
- **Changed numbers/dice/levels:** `-3rd`, `+3rd`
- **On mismatching page only (missing from canonical):** `3rd`, `or higher`
- **On canonical page only (missing from mismatching):** `3rd`

| `sphere-focused-feats` (L381) | `death` (L739, exact) |
|---|---|
| ++++ Dispatch the Weak<br>Weakened bodies make for easy targets for your death effects.<br>**Prerequisites:** Death sphere, 3rd caster level or higher.<br>**Benefit:** Creatures that are fatigued or exhausted take a -2 penalty on saving throws against death effects originating from you. | ++++ Dispatch The Weak<br>Weakened bodies make for easy targets for your death effects.<br>**Prerequisites:** Death sphere, caster level 3rd.<br>**Benefit:** Creatures that are fatigued or exhausted take a -2 penalty on saving throws against death effects originating from you. |

### Flesh Absorption Master (`flesh-absorption-master`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L388) vs `death` (`death.txt`, L763, exact)
- **Token match:** recall `0.9858`, precision `0.8035` (141 vs 173 words)
- **Changed negations:** `+not`
- **On mismatching page only (missing from canonical):** `necrotic feeding`
- **On canonical page only (missing from mismatching):** `death sphere`, `you may choose whether or not to deal negative energy ...`

| `sphere-focused-feats` (L388) | `death` (L763, exact) |
|---|---|
| … **Prerequisites:** Necrotic Feeding, Tomb of Flesh.<br>**Benefit:** You gain a +2 bonus to your CMD and AC against creatures absorbed by your Tomb of Flesh, and you may carry up to 2 additional creatures inside your Tomb of Flesh at a time.<br>When a creature within your Tomb of Flesh dies, you may target it with a Necrotic Feeding ghost strike as an immediate action, spending a spell point as usual. … | … **Prerequisites:** Death sphere (Tomb Of Flesh).<br>**Benefit:** You gain a +2 bonus to your CMD and AC against creatures absorbed by your Tomb Of Flesh, and you may carry up to 2 additional creatures inside your Tomb Of Flesh at a time.<br>You may choose whether or not to deal negative energy damage to your absorbed creatures or not, but must make the same choice for all absorbed creatures. … |

### Undead Animal Companion (`undead-animal-companion`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L427) vs `death` (`death.txt`, L940, exact)
- **Token match:** recall `0.9162`, precision `0.9259` (191 vs 189 words)
- **Changed numbers/dice/levels:** `+one`
- **On mismatching page only (missing from canonical):** `death sphere undead whisperer`, `the`, `count`
- **On canonical page only (missing from mismatching):** `death sphere undead whisperer`, `an`, `counts`

| `sphere-focused-feats` (L427) | `death` (L940, exact) |
|---|---|
| … **Prerequisites:** Animal companion or mount class feature; Death sphere, Undead Whisperer. … | … **Prerequisites:** Death sphere (Undead Whisperer); animal companion or mount class feature. … |

### Versatile Feeding (`versatile-feeding`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L443) vs `death` (`death.txt`, L950, exact)
- **Token match:** recall `0.9068`, precision `0.964` (118 vs 111 words)
- **On mismatching page only (missing from canonical):** `close range or the range of`, `masters presence whichever is greater`
- **On canonical page only (missing from mismatching):** `ghost strike`, `dominion range`

| `sphere-focused-feats` (L443) | `death` (L950, exact) |
|---|---|
| ++++ Versatile Feeding<br>You have learned the art of funneling necromantic power between yourself and your minions.<br>**Prerequisites:** Death sphere, Necrotic Feeding.<br>**Benefit:** Whenever you use your Necrotic Feeding ghost strike, you may make either or both of the following choices: … | ++++ Versatile Feeding [Gravecaller's HB]<br>You have learned the art of funneling necromantic power between yourself and your minions.<br>**Prerequisites:** Death sphere (Necrotic Feeding (ghost strike)).<br>**Benefit:** Whenever you use your Necrotic Feeding ghost strike, you may make either or both of the following choices: … |

## `advanced-talents` vs `conjuration` (6)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `conjuration.txt`

### Diagram (`diagram`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L158) vs `conjuration` (`conjuration.txt`, L683, exact)
- **Token match:** recall `0.9345`, precision `0.9075` (168 vs 173 words)
- **On mismatching page only (missing from canonical):** `summoning`, `cl or higher`, `summoning`
- **On canonical page only (missing from mismatching):** `call planar creature advanced caster level`, `call planar creature`, `call`

| `advanced-talents` (L158) | `conjuration` (L683, exact) |
|---|---|
| … **Prerequisites:** Conjuration sphere, Summoning, 1st CL or higher.<br>When using the Summoning advanced talent to summon hostile creatures, your traps are even harder to break than usual.<br>If you spend 10 minutes and pass a DC 20 Spellcraft check to prepare a summoning circle before you summon a creature, that creature finds it very difficult to escape. … | … **Prerequisites:** Conjuration sphere (Call Planar Creature (advanced)), caster level 1st.<br>When using the Call Planar Creature advanced talent to call hostile creatures, your traps are even harder to break than usual.<br>If you spend 10 minutes and succeed at a DC 20 Spellcraft check to prepare a summoning circle before you call a creature, that creature finds it very difficult to escape. … |

### Greater Altered Size (form) (`greater-altered-size`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L166) vs `conjuration` (`conjuration.txt`, L703, exact)
- **Token match:** recall `0.675`, precision `0.9474` (80 vs 57 words)
- **Changed numbers/dice/levels:** `-+2`, `-+4`
- **On mismatching page only (missing from canonical):** `cl or higher`, `ability score changes are cumulative original size new size str ...`
- **On canonical page only (missing from mismatching):** `form caster level`

| `advanced-talents` (L166) | `conjuration` (L703, exact) |
|---|---|
| … **Prerequisites:** Conjuration sphere, Altered size, 15th CL or higher.<br>You may increase the size of a Huge companion to Gargantuan or a Gargantuan companion to Colossal.<br>You may decrease the size of a Diminutive companion to Fine.<br>Ability score changes are cumulative:<br>\|\|~ Original Size \|\|~ New Size \|\|~ Str \|\|~ Dex \|\|~ Con \|\|<br>\|\| Diminutive \|\| Fine \|\| - \|\| +2 \|\| - \|\| … | … **Prerequisites:** Conjuration sphere (Altered Size (form)), caster level 15th.<br>You may increase the size of a Huge companion to Gargantuan or a Gargantuan companion to Colossal.<br>You may decrease the size of a Diminutive companion to Fine.<br>This talent may be taken more than once for the same companion to enlarge the companion from Gargantuan to Colossal. |

### Mass Summon (`mass-summon`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L189) vs `conjuration` (`conjuration.txt`, L241, exact)
- **Token match:** recall `0.6452`, precision `0.396` (62 vs 101 words)
- **Changed numbers/dice/levels:** `+1`, `++1`, `+5`, `-once`
- **Changed negations:** `+without`
- **On mismatching page only (missing from canonical):** `prerequisites conjuration sphere extra`, `as part of your summon`, `call`
- **On canonical page only (missing from mismatching):** `when you summon a`, `summon`, `must`

| `advanced-talents` (L189) | `conjuration` (L241, exact) |
|---|---|
| ++++ ##000000\|Mass Summon##<br>**Prerequisites:** Conjuration sphere, Extra Companion.<br>You may spend an additional spell point as part of your summon to call an additional companion that you possess.<br>You may spend 1 additional spell point per companion to summon additional companions you possess.<br>Additional costs to summon each companion must be paid separately. … | ++++ Mass Summon [mass]<br>When you summon a companion, you may spend an additional spell point to summon an additional companion that you possess.<br>You must spend 1 additional spell point per companion, but may summon up to 1 additional companion, +1 per 5 caster levels you possess as part of the same action. … |

### Swarm Companion (form) (`swarm-companion`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L233) vs `conjuration` (`conjuration.txt`, L739, exact)
- **Token match:** recall `0.9756`, precision `0.9524` (123 vs 126 words)
- **Changed numbers/dice/levels:** `+1d6 -> 1d6`
- **On mismatching page only (missing from canonical):** `+1d6`, `cl`, `cl`
- **On canonical page only (missing from mismatching):** `form`, `1d6`, `caster level`

| `advanced-talents` (L233) | `conjuration` (L739, exact) |
|---|---|
| … **Prerequisites:** Conjuration sphere, Altered Size.<br>You may grant your companion the swarm subtype, with constituent members of Tiny size.<br>Your companion’s swarm damage is 1d6 +1d6 per 3 Hit Dice.<br>At CL 10th, you can reduce the swarm to Diminutive and at CL 15th to Fine. … | … **Prerequisites:** Conjuration sphere (Altered Size (form)).<br>You may grant your companion the swarm subtype, with constituent members of Tiny size.<br>Your companion’s swarm damage is 1d6 + 1d6 per 3 Hit Dice.<br>At caster level 10th, you can reduce the swarm to Diminutive and at caster level 15th to Fine. … |

### Troop Companion (form) (`troop-companion`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L240) vs `conjuration` (`conjuration.txt`, L747, exact)
- **Token match:** recall `0.9806`, precision `0.9806` (155 vs 155 words)
- **Changed numbers/dice/levels:** `+1d6 -> 1d6`
- **On mismatching page only (missing from canonical):** `+1d6`, `a`, `companion`
- **On canonical page only (missing from mismatching):** `1d6`, `an`, `creature`

| `advanced-talents` (L240) | `conjuration` (L747, exact) |
|---|---|
| … Your companion’s troop damage is 1d6 +1d6 per 3 Hit Dice with a enhancement bonus, reach, and threatened area per the companion’s attacks (thus a companion with the Battle Companion (form) talent summoned with a reach weapon threatens as a creature of the individual’s size with a reach weapon). … | … Your companion’s troop damage is 1d6 + 1d6 per 3 Hit Dice with an enhancement bonus, reach, and threatened area per the companion’s attacks (thus a companion with the Battle Creature (form) talent summoned with a reach weapon threatens as a creature of the individual’s size with a reach weapon). … |

### Vanishing Companion (form) (`vanishing-companion`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L247) vs `conjuration` (`conjuration.txt`, L755, exact)
- **Token match:** recall `0.8571`, precision `0.8571` (21 vs 21 words)
- **On mismatching page only (missing from canonical):** `cl or higher`
- **On canonical page only (missing from mismatching):** `form caster level`

| `advanced-talents` (L247) | `conjuration` (L755, exact) |
|---|---|
| ++++ ##000000\|Vanishing Companion (form)##<br>**Prerequisites:** Conjuration sphere, Camouflaged Companion, 10th CL or higher.<br>Your companion may use the Stealth skill to hide even while observed.<br>[[# advanced-creation-talents]] | ++++ Vanishing Companion (form)<br>**Prerequisites:** Conjuration sphere (Camouflaged Companion (form)), caster level 10th.<br>Your companion may use the Stealth skill to hide even while observed. |

## `advanced-talents` vs `illusion` (6)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `illusion.txt`

### Deceive Dweomer (`deceive-dweomer`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L967) vs `illusion` (`illusion.txt`, L414, exact)
- **Token match:** recall `0.9481`, precision `0.5328` (77 vs 137 words)
- **Changed negations:** `+not`
- **On mismatching page only (missing from canonical):** `cl or higher`, `cl`
- **On canonical page only (missing from mismatching):** `illusion sphere`, `sensory magic caster level`, `caster level`

| `advanced-talents` (L967) | `illusion` (L414, exact) |
|---|---|
| … **Prerequisites:** Manipulate Aura, 1st CL or higher.<br>As a trick, you may add half your CL as an enhancement bonus to Use Magic Device checks to emulate a race, class feature, ability score or alignment.<br>This bonus lasts for 1 minute. … | … **Prerequisites:** Illusion sphere (Manipulate Aura (sensory, magic)), caster level 1st.<br>As a trick, you may add half your caster level as an enhancement bonus to Use Magic Device checks to emulate a race, class feature, ability score or alignment.<br>This bonus lasts for 1 minute. … |

### Distant Deception (`distant-deception`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L974) vs `illusion` (`illusion.txt`, L422, exact)
- **Token match:** recall `0.871`, precision `0.8182` (62 vs 66 words)
- **Changed numbers/dice/levels:** `+100 -> 100`
- **On mismatching page only (missing from canonical):** `cl or higher`, `ft +100 ft`, `cl`
- **On canonical page only (missing from mismatching):** `illusion sphere`, `range`, `caster level`

| `advanced-talents` (L974) | `illusion` (L422, exact) |
|---|---|
| … **Prerequisites:** Ranged Illusion x2, 5th CL or higher.<br>Your illusion range improves to 1,000 ft. +100 ft. per CL.<br>To place glamers on a creature or object beyond long range you must be able to individually identify them.<br>To apply sensory talents to figments at greater than long range you must be able to experience the corresponding sensation created by the figment. | … **Prerequisites:** Illusion sphere (Ranged Illusion [range] x2), caster level 5th.<br>Your illusion range improves to 1,000 feet + 100 feet per caster level.<br>To place glamers on a creature or object beyond long range you must be able to individually identify them. … |

### Expand Illusion (`expand-illusion`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L984) vs `illusion` (`illusion.txt`, L428, exact)
- **Token match:** recall `0.3514`, precision `0.8864` (111 vs 44 words)
- **Changed numbers/dice/levels:** `-1st`, `-5`, `-3rd`, `-10`, `-5th`, `-15` (+2 more)
- **On mismatching page only (missing from canonical):** `enlarge`, `cl or higher`, `cl illusion maximum size maximum size in cubes 1st medium ...`
- **On canonical page only (missing from mismatching):** `sphere enlarged illusion caster level`

| `advanced-talents` (L984) | `illusion` (L428, exact) |
|---|---|
| … **Prerequisites:** Enlarge Illusion, 1st CL or higher.<br>When creating an illusion, you may spend an additional spell point to improve its size by one step.<br>You may spend an additional spell point per 5 levels to improve its size by an additional step.<br>\|\| CL \|\|~ Illusion Maximum Size \|\|~ Maximum Size in cubes \|\|<br>\|\| 1st \|\| Medium \|\| 5-ft. cube \|\|<br>\|\| 3rd \|\| Large \|\| 10-ft. cube \|\| … | … **Prerequisites:** Illusion sphere (Enlarged Illusion), caster level 1st.<br>When creating an illusion, you may spend an additional spell point to improve its size by one step.<br>You may spend an additional spell point per 5 levels to improve its size by an additional step. |

### Oblivious (suppression) (`oblivious`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1003) vs `illusion` (`illusion.txt`, L288, exact)
- **Token match:** recall `0.2368`, precision `0.1125` (38 vs 80 words)
- **Changed numbers/dice/levels:** `-5th`, `+one`
- **Changed negations:** `+not`, `+cannot`
- **On mismatching page only (missing from canonical):** `prerequisites silence 5th cl or higher those`, `your silence`, `succeed on`
- **On canonical page only (missing from mismatching):** `when applying a glamer to a target you may choose ...`, `one if the target fails their saving throw against the ...`, `attempt`

| `advanced-talents` (L1003) | `illusion` (L288, exact) |
|---|---|
| ++++ Oblivious (suppression)<br>**Prerequisites:** Silence, 5th CL or higher.<br>Those affected by your silence must succeed on an additional Will save to even be aware that they are under its effects.<br>Failure indicates they behave normally despite a lack of sensation. | ++++ Oblivious<br>When applying a glamer to a target, you may choose to do so subtly, such that they might not even realize they have been affected by one.<br>If the target fails their saving throw against the glamer, they must attempt an additional Will saving throw.<br>On a failure they do not realize they have been glamered. … |

### Permanent Image (`permanent-image`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1013) vs `illusion` (`illusion.txt`, L446, exact)
- **Token match:** recall `0.88`, precision `0.9167` (25 vs 24 words)
- **On mismatching page only (missing from canonical):** `cl or higher`
- **On canonical page only (missing from mismatching):** `caster level`

| `advanced-talents` (L1013) | `illusion` (L446, exact) |
|---|---|
| ++++ ##000000\|Permanent Image## [Core]<br>**Prerequisites:** Illusion sphere, Lingering Illusion, 10th CL or higher.<br>When creating an illusion, you may spend 2 spell points to increase its duration to permanent. | ++++ Permanent Image<br>**Prerequisites:** Illusion sphere (Lingering Illusion), caster level 10th.<br>When creating an illusion, you may spend 2 spell points to increase its duration to permanent. |

### Phantom Pain (`phantom-pain`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1037) vs `illusion` (`illusion.txt`, L471, exact)
- **Token match:** recall `0.8571`, precision `0.7742` (28 vs 31 words)
- **Changed numbers/dice/levels:** `-twice`
- **On mismatching page only (missing from canonical):** `twice`, `cl or higher`
- **On canonical page only (missing from mismatching):** `illusion sphere`, `sensory touch x2 caster level`

| `advanced-talents` (L1037) | `illusion` (L471, exact) |
|---|---|
| ++++ Phantom Pain<br>**Prerequisites:** Illusionary Touch (twice), 5th CL or higher.<br>Improve the damage done by figments by your casting ability modifier (applying your casting ability modifier a total of twice). | ++++ Phantom Pain<br>**Prerequisites** Illusion sphere (Illusionary Touch (sensory, touch) x2), caster level 5th.<br>Improve the damage done by figments by your casting ability modifier (applying your casting ability modifier a total of twice). |

## `advanced-talents` vs `nature-2` (6)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `nature-2.txt`

### Eternal Steel (metal, plantlife, geomancing) (`eternal-steel`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1271) vs `nature-2` (`nature-2.txt`, L33, exact)
- **Token match:** recall `0.7083`, precision `0.2446` (48 vs 139 words)
- **Changed numbers/dice/levels:** `+0`
- **Changed negations:** `+instead`
- **On mismatching page only (missing from canonical):** `prerequisite`, `geomancing plantlife geomancing`, `cl or higher`
- **On canonical page only (missing from mismatching):** `prerequisites`, `package plant package`, `advanced caster level`

| `advanced-talents` (L1271) | `nature-2` (L33, exact) |
|---|---|
| ++++ ##000000\|Eternal Steel (metal, plantlife, geomancing)##<br>**Prerequisite:** Nature Sphere, Metal Geomancing, Plantlife Geomancing, Living Steel, 8th CL or higher.<br>As an instantaneous effect, you may as a standard action spend 3 spell points to grant one metal creature or metal object regeneration 1 (acid).<br>The amount of regeneration increases by +1 per 10 CLs. | ++++ Eternal Steel (metal and plant, geomancing)<br>**Prerequisites:** Nature sphere ((metal) package, (plant) package, Living Steel (advanced)), caster level 8th.<br>As a standard action, you may spend 3 spell points to permanently grant one metal creature or metal object regeneration 1 (acid).<br>The amount of regeneration increases by +1 per 10 caster levels. … |

### Materials of Legend (metal) (`materials-of-legend`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1295) vs `nature-2` (`nature-2.txt`, L57, exact)
- **Token match:** recall `0.8889`, precision `0.8727` (54 vs 55 words)
- **On mismatching page only (missing from canonical):** `prerequisite`, `expanded ore`, `cl or higher`
- **On canonical page only (missing from mismatching):** `prerequisites`, `package metal mastery metal`, `caster level`

| `advanced-talents` (L1295) | `nature-2` (L57, exact) |
|---|---|
| ++++ ##000000\|Materials of Legend (metal)##<br>**Prerequisite:** Nature Sphere, Metal Geomancing, Expanded Ore, 10th CL or higher.<br>You may spend 2 additional spell points when using your recover ore ability, if you do you may treat the ore in the ground so that when it surfaces, you recover your choice of Elysian Bronze, Fire-Forged Steel, or Frost-Forged Steel. | ++++ Materials Of Legend (metal, geomancing)<br>**Prerequisites:** Nature sphere ((metal) package, Metal Mastery (metal, geomancing)), caster level 10th.<br>You may spend 2 additional spell points when using your Recover Ore ability, if you do you may treat the ore in the ground so that when it surfaces, you recover your choice of Elysian bronze, fire-forged steel, or frost-forged steel. |

### Phoenix Resurgence (fire, spirit) (`phoenix-resurgence`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1313) vs `nature-2` (`nature-2.txt`, L83, exact)
- **Token match:** recall `0.8495`, precision `0.7524` (93 vs 105 words)
- **Changed numbers/dice/levels:** `+5 -> 5`, `+once`
- **Changed negations:** `+only`
- **On mismatching page only (missing from canonical):** `feed on flames`, `wielder`, `flames`
- **On canonical page only (missing from mismatching):** `package resist elements spirit`, `elements spirit caster level`, `caster level`

| `advanced-talents` (L1313) | `nature-2` (L83, exact) |
|---|---|
| … **Prerequisites:** Nature Sphere, Feed on Flames, Fire Wielder, Wreath of Flames, 1st CL or higher.<br>In response to gaining the disabled or dying condition, as an instantaneous effect, you may as an immediate action spend 3 spell points to explode into a ball of flame dealing 1d6 fire damage per CL to all creatures within 10 ft. +5 ft. per 5 CLs. … | … **Prerequisites:** Nature sphere ((fire) package, Resist Elements (spirit), Wreath Of Elements (spirit)), caster level 1st.<br>In response to gaining the disabled or dying condition, as an instantaneous effect, you may as an immediate action spend 3 spell points to explode into a ball of flame dealing 1d6 fire damage per caster level to all creatures within 10 feet + 5 feet per 5 caster levels. … |

### Rapid Growth (plant, geomancing) (`rapid-growth`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1319) vs `nature-2` (`nature-2.txt`, L89, exact)
- **Token match:** recall `0.9793`, precision `0.9616` (435 vs 443 words)
- **Changed numbers/dice/levels:** `+2`
- **On mismatching page only (missing from canonical):** `grow plants`, `cl or higher`, `its`
- **On canonical page only (missing from mismatching):** `plant package create nature geomancing caster level`, `2`, `radius`

| `advanced-talents` (L1319) | `nature-2` (L89, exact) |
|---|---|
| … **Prerequisites:** Nature sphere, Grow Plants, 15th CL or higher.<br>You may spend 3 spell points to create a massive growth of plantlife.<br>This affects up to a 1 mile area in one of the following ways:<br>Change Terrain: You may change the terrain in this area to forest or jungle. … | … **Prerequisites:** Nature sphere ((plant) package, Create Nature (geomancing)), caster level 15th.<br>You may spend 3 spell points to create a massive growth of plantlife.<br>This affects up to a 1/2 mile radius area in one of the following ways:<br>**Change Terrain:** You may change the terrain in this area to forest or jungle. … |

### Volcano (`volcano`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1345) vs `nature-2` (`nature-2.txt`, L117, exact)
- **Token match:** recall `0.8435`, precision `0.8503` (377 vs 374 words)
- **Changed numbers/dice/levels:** `+80`, `+8d6`, `-80`, `-8d6`, `+7`
- **On mismatching page only (missing from canonical):** `move`, `cl or higher`, `ft`
- **On canonical page only (missing from mismatching):** `package manipulate nature geomancing caster level`, `feet`, `feet`

| `advanced-talents` (L1345) | `nature-2` (L117, exact) |
|---|---|
| ++++ ##000000\|Volcano## [Core]<br>**Prerequisites:** Nature sphere, Move Fire, 15th CL or higher.<br>As a concentration effect, you may spend 2 spell points to call lava up from deep within the earth.<br>This lava bursts from a 10 ft wide hole in the ground centered within range and creates a spout 10 ft high per 2 CLs. … | ++++ Volcano (fire, geomancing)<br>**Prerequisites:** Nature sphere ((fire) package, Manipulate Nature (geomancing)), caster level 15th.<br>As a concentration effect, you may spend 2 spell points to call lava up from deep within the earth.<br>This lava bursts from a 10 feet wide hole in the ground centered within range and creates a spout 10 feet high per 2 caster levels. … |

### Wildfire (fire) (`wildfire`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1366) vs `nature-2` (`nature-2.txt`, L141, exact)
- **Token match:** recall `0.9048`, precision `0.8736` (84 vs 87 words)
- **On mismatching page only (missing from canonical):** `requirements`, `greater`, `cl or higher`
- **On canonical page only (missing from mismatching):** `prerequisites`, `fire package ranged geomancy`, `caster level`

| `advanced-talents` (L1366) | `nature-2` (L141, exact) |
|---|---|
| … **Requirements:** Nature Sphere, Greater Range x2, 5th CL or higher.<br>When using affect fire, you may spend 3 spell points to send forth a burst of heat that targets everything within a radius of 1000 ft. + 100 ft. per CL. … | … **Prerequisites:** Nature sphere ((fire) package, Ranged Geomancy [range] x2), caster level 5th.<br>When using affect fire, you may spend 3 spell points to send forth a burst of heat that targets everything within a radius of 1000 feet + 100 feet per caster level. … |

## `advanced-talents` vs `telekinesis` (6)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `telekinesis.txt`

### Affix (`affix`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1463) vs `telekinesis` (`telekinesis.txt`, L303, exact)
- **Token match:** recall `0.9691`, precision `0.8393` (194 vs 224 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `force`, `make`
- **On canonical page only (missing from mismatching):** `advanced`, `caster level`, `lift`

| `advanced-talents` (L1463) | `telekinesis` (L303, exact) |
|---|---|
| … **Prerequisites:** Telekinesis Sphere, Effortless Telekinesis, Idle Concentration, 10th CL or higher<br>By spending two spell points, you may permanently affix a single object you are lifting with your telekinesis to a specific point in space.<br>This is an instantaneous effect that binds the object to that specific point, preventing it from moving in any direction even due to gravity. … | … **Prerequisites:** Telekinesis sphere (Effortless Telekinesis (advanced), Idle Concentration), caster level 10th<br>By spending two spell points, you may permanently affix a single object you are lifting with your telekinesis to a specific point in space.<br>This is an instantaneous effect that binds the object to that specific point, preventing it from moving in any direction even due to gravity. … |

### Choking Grasp (`choking-grasp`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1481) vs `telekinesis` (`telekinesis.txt`, L329, exact)
- **Token match:** recall `0.9429`, precision `0.9429` (140 vs 140 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `make`, `in the`
- **On canonical page only (missing from mismatching):** `caster level`, `succeed at`, `succeed at`

| `advanced-talents` (L1481) | `telekinesis` (L329, exact) |
|---|---|
| … **Prerequisites:** Telekinesis Sphere, Telekinetic Crush, 15th CL or higher<br>As either a stand-alone standard action or as part of maintaining a Hostile Lift, you may spend 2 spell points to suffocate a target within your telekinesis range. … | … **Prerequisites:** Telekinesis sphere (Telekinetic Crush), caster level 15th.<br>As either a stand-alone standard action or as part of maintaining a Hostile Lift, you may spend 2 spell points to suffocate a target within your telekinesis range. … |

### Disperse Force (`disperse-force`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1487) vs `telekinesis` (`telekinesis.txt`, L337, exact)
- **Token match:** recall `0.9457`, precision `0.9457` (92 vs 92 words)
- **On mismatching page only (missing from canonical):** `deflect`, `catch`, `cl or higher`
- **On canonical page only (missing from mismatching):** `reactions telekinetic push caster level`

| `advanced-talents` (L1487) | `telekinesis` (L337, exact) |
|---|---|
| … **Prerequisites:** Telekinesis Sphere, Deflect, Quick Catch,10th CL or higher<br>You can apply an opposing force at the right times, canceling out offensive forces.<br>As an immediate action whenever you would take damage, you may spend two spell points to negate that damage. … | … **Prerequisites:** Telekinesis sphere (Quick Reactions, Telekinetic Push), caster level 10th.<br>You can apply an opposing force at the right times, canceling out offensive forces.<br>As an immediate action whenever you would take damage, you may spend two spell points to negate that damage. … |

### Effortless Telekinesis (`effortless-telekinesis`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1493) vs `telekinesis` (`telekinesis.txt`, L343, exact)
- **Token match:** recall `0.8864`, precision `0.8667` (44 vs 45 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `cl`, `cl`
- **On canonical page only (missing from mismatching):** `caster level`, `caster level`, `caster level`

| `advanced-talents` (L1493) | `telekinesis` (L343, exact) |
|---|---|
| ++++ ##000000\|Effortless Telekinesis## [Core]<br>**Prerequisites:** Telekinesis sphere, 10th CL or higher.<br>When you use your telekinesis to lift creatures or objects and spend a spell point to create a sustained force on them, the sustained force persists for 1 hour per CL instead of 1 minute per CL. | ++++ Effortless Telekinesis<br>**Prerequisites:** Telekinesis sphere, caster level 10th.<br>When you use your telekinesis to lift creatures or objects and spend a spell point to create a Sustained Force on them, the Sustained Force persists for 1 hour per caster level instead of 1 minute per caster level. |

### Gravity Manipulation (`gravity-manipulation`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1507) vs `telekinesis` (`telekinesis.txt`, L357, exact)
- **Token match:** recall `0.971`, precision `0.8758` (138 vs 153 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `make`
- **On canonical page only (missing from mismatching):** `caster level`, `if you are already spending a spell point for gravity ...`, `attempt`

| `advanced-talents` (L1507) | `telekinesis` (L357, exact) |
|---|---|
| … **Prerequisites:** Telekinesis Sphere, Gravity Shift, 15th CL or higher.<br>When you use Gravity Shift, you may spend two spell points instead of one to have greater control over gravity.<br>You may create or manipulate areas of no gravity or objective gravity, and may apply any gravity trait to any area. … | … **Prerequisites:** Telekinesis sphere (Gravity Shift), caster level 15th.<br>When you use Gravity Shift, you may spend two spell points (instead of one, if you are already spending a spell point for Gravity Shift, otherwise you must spend both) to have greater control over gravity.<br>You may create or manipulate areas of no gravity or objective gravity, and may apply any gravity trait to any area. … |

### Linear Acceleration (`linear-acceleration`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1517) vs `telekinesis` (`telekinesis.txt`, L367, exact)
- **Token match:** recall `0.9325`, precision `0.6756` (163 vs 225 words)
- **Changed numbers/dice/levels:** `+5`
- **Changed negations:** `+cannot`, `+nor`
- **On mismatching page only (missing from canonical):** `cl or higher`, `any`, `regardless`
- **On canonical page only (missing from mismatching):** `caster level`, `tying it to a target or location within line of ...`, `that`

| `advanced-talents` (L1517) | `telekinesis` (L367, exact) |
|---|---|
| … **Prerequisites:** Telekinesis Sphere, Acceleration, Greater Speed, 10th CL or higher<br>You may spend 2 spell points as a standard action to fling an object you are currently lifting at immense speeds, causing it to immediately pass out of your control as it races towards any target in line of sight, regardless of distance. … | … **Prerequisites:** Telekinesis sphere (Acceleration, Greater Speed), caster level 10th.<br>You may spend 2 spell points as a standard action to fling an object you are currently lifting at immense speeds, tying it to a target or location within line of sight, causing it to immediately pass out of your control as it races towards that target, to a maximum distance of 5 miles. … |

## `sphere-focused-feats` vs `destruction` (6)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `destruction.txt`

### Energy Snake (`energy-snake`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L483) vs `destruction` (`destruction.txt`, L869, exact)
- **Token match:** recall `0.7531`, precision `0.7625` (81 vs 80 words)
- **Changed numbers/dice/levels:** `-2`
- **Changed negations:** `-instead`
- **On mismatching page only (missing from canonical):** `benefits`, `2 spell points instead of`, `consumes`
- **On canonical page only (missing from mismatching):** `blast shape benefit`, `spell point`, `damages`

| `sphere-focused-feats` (L483) | `destruction` (L869, exact) |
|---|---|
| ++++ Energy Snake<br>**Prerequisites:** Destruction sphere, Energy Sphere<br>**Benefits:** When using the Energy Sphere (blast shape), you may spend 2 spell points instead of 1 to form the energy sphere into a serpent, which grows with every target it consumes.<br>Whenever the energy sphere successfully deals damage to a target, its size increases by 1 5-ft square. … | ++++ Energy Snake (Combat)<br>**Prerequisites:** Destruction sphere (Energy Sphere (blast shape)).<br>**Benefit:** When using the Energy Sphere blast shape, you may spend 1 spell point to form the energy sphere into a serpent, which grows with every target it damages.<br>Whenever the energy sphere successfully deals damage to a target, its size increases by 1 5-foot square. … |

### Fan the Flame (`fan-the-flame`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L495) vs `destruction` (`destruction.txt`, L875, exact)
- **Token match:** recall `0.9485`, precision `0.7132` (97 vs 129 words)
- **Changed numbers/dice/levels:** `-3rd`, `+3rd`
- **On mismatching page only (missing from canonical):** `talent`, `geomancing 3rd`, `or higher`
- **On canonical page only (missing from mismatching):** `blast type fire`, `package`, `3rd`

| `sphere-focused-feats` (L495) | `destruction` (L875, exact) |
|---|---|
| ++++ Fan the Flame<br>**Prerequisites:** Destruction sphere, Fire Blast talent, Nature sphere (fire geomancing), 3rd caster level or higher<br>**Benefit:** When a creature is set on fire by your Fire Blast, the fire does not deal 1d6 damage the following round, but rather deals damage equal to the largest fire you may affect. … | ++++ Fan The Flame (Dual Sphere)<br>**Prerequisites:** Destruction sphere (Fire Blast (blast type, fire)), Nature sphere ((fire) package), caster level 3rd.<br>**Benefit:** When a creature is set on fire by your fire blast, the fire does not deal 1d6 damage the following round, but rather deals damage equal to the largest fire you may affect. … |

### Focused Blast Type Group (`focused-blast-type-group`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L507) vs `destruction` (`destruction.txt`, L906, exact)
- **Token match:** recall `0.9143`, precision `0.7111` (35 vs 45 words)
- **Changed numbers/dice/levels:** `5 -> 1`, `++1`, `+5`
- **On mismatching page only (missing from canonical):** `prerequisites`, `5`, `hd`
- **On canonical page only (missing from mismatching):** `prerequisite`, `1`, `increasing by +1 per 5 hit dice you possess`

| `sphere-focused-feats` (L507) | `destruction` (L906, exact) |
|---|---|
| ++++ Focused Blast Type Group<br>**Prerequisites:** Destruction sphere<br>**Benefit:** Choose one blast type group. Treat your caster level as 5 higher for this blast type group. This bonus cannot cause you to have a caster level greater than your HD. | ++++ Focused Blast Type Group<br>**Prerequisite:** Destruction sphere.<br>**Benefit:** Choose one blast type group. Treat your caster level as 1 higher for this blast type group, increasing by +1 per 5 Hit Dice you possess. This bonus cannot cause you to have a caster level greater than your Hit Dice. |

### Imbue with Nature (`imbue-with-nature`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L525) vs `destruction` (`destruction.txt`, L932, exact)
- **Token match:** recall `0.7526`, precision `0.8202` (97 vs 89 words)
- **On mismatching page only (missing from canonical):** `geomancing`, `geomancing`, `geomancing`
- **On canonical page only (missing from mismatching):** `talent`, `talent`, `destructive`

| `sphere-focused-feats` (L525) | `destruction` (L932, exact) |
|---|---|
| ++++ Imbue with Nature<br>**Prerequisites:** Destruction sphere, Nature sphere (any geomancing)<br>**Benefit:** When using a blast type from a blast type category corresponding to a geomancing talent you possess, you may increase the casting time by one step or spend an additional spell point to draw material from the environment to enhance your blast, allowing it to bypass spell resistance. … | ++++ Imbue With Nature (Dual Sphere)<br>**Prerequisites:** Destruction sphere, Nature sphere (any (geomancing) talent). … |

### Material Infusion (`material-infusion`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L563) vs `destruction` (`destruction.txt`, L995, exact)
- **Token match:** recall `0.9206`, precision `0.9355` (63 vs 62 words)
- **On mismatching page only (missing from canonical):** `metal geomancing or creation sphere`
- **On canonical page only (missing from mismatching):** `nature sphere metal package`

| `sphere-focused-feats` (L563) | `destruction` (L995, exact) |
|---|---|
| ++++ Material Infusion<br>**Prerequisites:** Metal Geomancing or Creation sphere, Destruction sphere<br>**Benefit:** When using a destructive blast that deals bludgeoning, piercing, or slashing damage, you may choose to have the blast count as cold iron or silver.<br>At 15th caster level you may also choose adamantine. … | ++++ Material Infusion (Dual Sphere)<br>**Prerequisites:** Destruction sphere, Nature sphere ((metal) package).<br>**Benefit:** When using a destructive blast that deals bludgeoning, piercing, or slashing damage, you may choose to have the blast count as cold iron or silver.<br>At 15th caster level you may also choose adamantine. … |

### Perpetual Sphere (`perpetual-sphere`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L581) vs `destruction` (`destruction.txt`, L1001, exact)
- **Token match:** recall `0.9545`, precision `0.6462` (44 vs 65 words)
- **Changed negations:** `+not`
- **On mismatching page only (missing from canonical):** `talent benefits`
- **On canonical page only (missing from mismatching):** `blast shape benefit`, `whether or not`, `have spent a spell point it not then it`

| `sphere-focused-feats` (L581) | `destruction` (L1001, exact) |
|---|---|
| ++++ Perpetual Sphere<br>**Prerequisites:** Destruction sphere, Energy Sphere talent<br>**Benefits:** Whenever you successfully deal damage to a target with your energy sphere, increase its duration by 1 round.<br>You can only extend the sphere’s duration by up to a number of rounds equal to your caster level. | ++++ Perpetual Sphere (Combat)<br>**Prerequisites:** Destruction sphere (Energy Sphere (blast shape)).<br>**Benefit:** Whenever you successfully deal damage to a target with your energy sphere, increase its duration by 1 round (whether or not you have spent a spell point; it not, then it can persist after you end concentration). … |

## `sphere-focused-feats` vs `life` (6)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `life.txt`

### Crescendo (`crescendo`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L727) vs `life` (`life.txt`, L430, exact)
- **Token match:** recall `0.825`, precision `0.5893` (40 vs 56 words)
- **On mismatching page only (missing from canonical):** `as a standard action`, `all allies`, `or`
- **On canonical page only (missing from mismatching):** `class feature`, `any target`, `and`

| `sphere-focused-feats` (L727) | `life` (L430, exact) |
|---|---|
| ++++ Crescendo<br>**Prerequisites:** Life sphere, bardic performance or raging song.<br>**Benefit:** As a standard action you may invigorate all allies affected by your bardic performance or raging song, or you may spend a spell point to invigorate them as a swift action. | ++++ Crescendo<br>**Prerequisites:** Life sphere; bardic performance or raging song class feature.<br>**Benefit:** You may invigorate any target affected by your bardic performance or raging song, and you may spend a spell point to invigorate them as a swift action. If combined with Mass Healing, you can affect every ally affected by your bardic performance or raging song. |

### Extended Resuscitate (`extended-resuscitate`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L739) vs `life` (`life.txt`, L442, exact)
- **Token match:** recall `0.8485`, precision `0.875` (33 vs 32 words)
- **Changed numbers/dice/levels:** `-5th`, `+5th`
- **On mismatching page only (missing from canonical):** `prerequisite`, `talent 5th`, `or higher`
- **On canonical page only (missing from mismatching):** `prerequisites life sphere`, `5th`

| `sphere-focused-feats` (L739) | `life` (L442, exact) |
|---|---|
| ++++ Extended Resuscitate<br>**Prerequisite:** Resuscitate talent, 5th caster level or higher.<br>**Benefit:** Your cure and invigorate abilities function on creatures who have been dead for a number of rounds equal to 1/2 your caster level. | ++++ Extended Resuscitate<br>**Prerequisites:** Life sphere (Resuscitate), caster level 5th.<br>**Benefit:** Your cure and invigorate abilities function on creatures who have been dead for a number of rounds equal to 1/2 your caster level. |

### Fount of Mercy (`fount-of-mercy`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L756) vs `life` (`life.txt`, L460, exact)
- **Token match:** recall `0.989`, precision `0.8411` (91 vs 107 words)
- **On mismatching page only (missing from canonical):** `talent`
- **On canonical page only (missing from mismatching):** `life sphere`, `in all ways as if you had used the ability ...`

| `sphere-focused-feats` (L756) | `life` (L460, exact) |
|---|---|
| … **Prerequisites:** Fount of life talent.<br>**Benefit:** Any ally within close range may spend a standard action to heal themselves for any number of hit points available in your fount of life.<br>This reduces the number of healing stored by an equal amount.<br>This is a supernatural ability that may not be used if either yourself or the ally is in an antimagic field or similar effect. … | … **Prerequisites:** Life sphere (Fount Of Life).<br>**Benefit:** Any ally within close range may spend a standard action to heal themselves for any number of hit points available in your fount of life, in all ways as if you had used the ability on them during your turn.<br>This reduces the number of healing stored by an equal amount. … |

### Studied Healing (`studied-healing`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L780) vs `life` (`life.txt`, L561, exact)
- **Token match:** recall `0.8462`, precision `0.9362` (52 vs 47 words)
- **Changed numbers/dice/levels:** `+1`, `-one`
- **On mismatching page only (missing from canonical):** `heal skill`, `on yourself or one adjacent ally`
- **On canonical page only (missing from mismatching):** `heal 1 rank`

| `sphere-focused-feats` (L780) | `life` (L561, exact) |
|---|---|
| ++++ Studied Healing<br>**Prerequisites:** Life sphere, Heal skill.<br>**Benefit:** When you use your cure ability on yourself or one adjacent ally, you gain a bonus to your caster level equal to half the number of ranks you have in the Heal skill, rounded up. This can not increase your caster level above your Hit Dice. | ++++ Studied Healing<br>**Prerequisites:** Heal 1 rank, Life sphere.<br>**Benefit:** When you use your cure ability, you gain a bonus to your caster level equal to half the number of ranks you have in the Heal skill, rounded up. This can not increase your caster level above your Hit Dice. |

### Treat Injury (`treat-injury`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L786) vs `life` (`life.txt`, L575, exact)
- **Token match:** recall `0.3542`, precision `0.3091` (48 vs 55 words)
- **Changed numbers/dice/levels:** `+one`, `-one`, `+once`
- **Changed negations:** `-not`, `not -> only`
- **On mismatching page only (missing from canonical):** `life sphere`, `spend a`, `to remove any one condition not including ability damage ability ...`
- **On canonical page only (missing from mismatching):** `life sphere`, `use restore on the target this costs one less`, `than normal`

| `sphere-focused-feats` (L786) | `life` (L575, exact) |
|---|---|
| ++++ Treat Injury<br>**Prerequisites:** Life sphere, Heal 1 rank.<br>**Benefit:** Whenever you treat deadly wounds, you may spend a spell point to remove any one condition (not including ability damage, ability drain, death, or energy drain) from the creature treated, even if it is a condition you can not normally restore. | ++++ Treat Injury<br>**Prerequisites:** Heal 1 rank, Life sphere.<br>**Benefit:** Whenever you treat deadly wounds, you may use restore on the target. This costs one less spell point than normal. Even if you may use treat deadly wounds on a target multiple times in a day, this ability may only be used on a target once per day. |

### Wellspring of Life (`wellspring-of-life`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L792) vs `life` (`life.txt`, L597, exact)
- **Token match:** recall `0.8095`, precision `0.8947` (42 vs 38 words)
- **On mismatching page only (missing from canonical):** `prerequisite`, `talent`, `time you purchase the greater healing`
- **On canonical page only (missing from mismatching):** `prerequisites`, `cure`, `you possess`

| `sphere-focused-feats` (L792) | `life` (L597, exact) |
|---|---|
| ++++ Wellspring of Life<br>**Prerequisite:** Life sphere, Fount of Life talent.<br>**Benefit:** The maximum size of your fount of life increases by 2 hit points per caster level. It increases by another 2 points per caster level for each time you purchase the Greater Healing talent.<br>[[# light-feats]] | ++++ Wellspring Of Life<br>**Prerequisites:** Life sphere (Fount Of Life).<br>**Benefit:** The maximum size of your fount of life increases by 2 hit points per caster level. It increases by another 2 points per caster level for each (cure) talent you possess. |

## `sphere-focused-feats` vs `nature-2` (6)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `nature-2.txt`

### Coastal Infusion (`coastal-infusion`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L920) vs `nature-2` (`nature-2.txt`, L187, exact)
- **Token match:** recall `0.8571`, precision `0.6923` (42 vs 52 words)
- **Changed numbers/dice/levels:** `-30`
- **On mismatching page only (missing from canonical):** `geomancing`, `geomancing`, `geomancing`
- **On canonical page only (missing from mismatching):** `package`, `package`, `the`

| `sphere-focused-feats` (L920) | `nature-2` (L187, exact) |
|---|---|
| ++++ Coastal Infusion<br>**Prerequisites:** Nature Sphere, Earth Geomancing and Water Geomancing.<br>**Benefit:** When using either earth geomancing or water geomancing within 30 ft of both land and a substantial body of water, you gain a +2 bonus to your caster level for those geomancing abilities. | ++++ Coastal Infusion<br>**Prerequisites:** Nature sphere ((earth) package and (water) package).<br>**Benefit:** When using either the (earth) package or the (water) package within close range of both land and a substantial body of water (such as a lake, river, ocean, or sea), you gain a +2 bonus to your caster level for those geomancing abilities. |

### Fertilize Nature (`fertilize-nature`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L926) vs `nature-2` (`nature-2.txt`, L206, exact)
- **Token match:** recall `0.619`, precision `0.5417` (21 vs 24 words)
- **On mismatching page only (missing from canonical):** `prerequisite`, `geomancing and plantlife geomancing`, `plantlife geomancing lasts`
- **On canonical page only (missing from mismatching):** `prerequisites`, `package plant package`, `geomancing abilities from the`

| `sphere-focused-feats` (L926) | `nature-2` (L206, exact) |
|---|---|
| ++++ Fertilize Nature<br>**Prerequisite:** Nature Sphere, Earth Geomancing and Plantlife Geomancing.<br>**Benefit:** Earth and Plantlife Geomancing lasts 2 additional rounds after you end concentration. | ++++ Fertilize Nature<br>**Prerequisites:** Nature sphere ((earth) package, (plant) package).<br>**Benefit:** Geomancing abilities from the (earth) and (plant) packages last 2 additional rounds after you end concentration. |

### Formulae Geomancing (`formulae-geomancing`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L932) vs `nature-2` (`nature-2.txt`, L212, exact)
- **Token match:** recall `0.9444`, precision `0.8193` (72 vs 83 words)
- **Changed numbers/dice/levels:** `four -> three`
- **On mismatching page only (missing from canonical):** `prerequisite`, `four`, `geomancing`
- **On canonical page only (missing from mismatching):** `prerequisites`, `three`, `use your nature caster level as your caster level for ...`

| `sphere-focused-feats` (L932) | `nature-2` (L212, exact) |
|---|---|
| … **Prerequisite:** Nature Sphere, four or more geomancing packages.<br>**Benefit:** You may read and use an alchemist’s formulae book, creating extracts for use during the day as an alchemist does. … | … **Prerequisites:** Nature sphere (three or more packages).<br>**Benefit:** You may read and use an alchemist’s formulae book, creating extracts for use during the day as an alchemist does.<br>You must have a caster level with the entire Nature sphere equal to 3x the level of the extract, and use your Nature caster level as your caster level for the extracts. … |

### Smolder Resin (`smolder-resin`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L956) vs `nature-2` (`nature-2.txt`, L307, exact)
- **Token match:** recall `0.8667`, precision `0.8667` (30 vs 30 words)
- **On mismatching page only (missing from canonical):** `prerequisite`, `geomancing`, `plantlife geomancing`
- **On canonical page only (missing from mismatching):** `prerequisites`, `package`, `plant package`

| `sphere-focused-feats` (L956) | `nature-2` (L307, exact) |
|---|---|
| ++++ Smolder Resin<br>**Prerequisite:** Nature Sphere, Fire Geomancing and Plantlife Geomancing.<br>**Benefit:** Your pummel geomancing ability deals additional Fire damage equal to your casting ability modifier with each hit that successfully deals damage. | ++++ Smolder Resin<br>**Prerequisites:** Nature sphere ((fire) package and (plant) package).<br>**Benefit:** Your Pummel geomancing ability deals additional fire damage equal to your casting ability modifier with each hit that successfully deals damage. |

### Steam Geomancing (`steam-geomancing`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L962) vs `nature-2` (`nature-2.txt`, L319, exact)
- **Token match:** recall `0.5952`, precision `0.7353` (42 vs 34 words)
- **Changed numbers/dice/levels:** `-1`, `-half`
- **On mismatching page only (missing from canonical):** `prerequisite`, `geomancing`, `geomancing`
- **On canonical page only (missing from mismatching):** `prerequisites`, `package`, `package`

| `sphere-focused-feats` (L962) | `nature-2` (L319, exact) |
|---|---|
| ++++ Steam Geomancing<br>**Prerequisite:** Nature Sphere, Fire Geomancing and Water Geomancing.<br>**Benefit:** When using any Nature sphere ability that deals Fire or Cold damage, you may spend 1 additional spell point to split the damage in half, dealing half Fire damage and half Cold damage. | ++++ Steam Geomancing<br>**Prerequisites:** Nature sphere ((fire) package and (water) package).<br>**Benefit:** When using any Nature sphere ability that deals cold or fire damage, you may change the damage to half cold damage and half fire damage. |

### Terrain Strider (`terrain-strider`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L968) vs `nature-2` (`nature-2.txt`, L351, exact)
- **Token match:** recall `0.9388`, precision `0.9787` (49 vs 47 words)
- **On mismatching page only (missing from canonical):** `prerequisites`, `geomancing`, `geomancing`
- **On canonical page only (missing from mismatching):** `prerequisite`

| `sphere-focused-feats` (L968) | `nature-2` (L351, exact) |
|---|---|
| ++++ Terrain Strider [Apoc]<br>**Prerequisites:** Nature sphere.<br>**Benefit:** You are much less affected by terrain that has been enchanted or magically manipulated to impede you, based upon what geomancing packages you possess. Gain a +4 circumstance bonus to saving throws against any Nature sphere talents or abilities from a geomancing package you possess.<br>[[# protection-feats]] | ++++ Terrain Strider<br>**Prerequisite:** Nature sphere.<br>**Benefit:** You are much less affected by terrain that has been enchanted or magically manipulated to impede you, based upon what packages you possess. Gain a +4 circumstance bonus to saving throws against any Nature sphere talents or abilities from a package you possess. |

## `advanced-talents` vs `death` (5)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `death.txt`

### Corpse Forge (`corpse-forge`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L473) vs `death` (`death.txt`, L380, exact)
- **Token match:** recall `0.7755`, precision `0.8769` (147 vs 130 words)
- **Changed numbers/dice/levels:** `-two`
- **Changed negations:** `-cannot`, `+cannot`
- **On mismatching page only (missing from canonical):** `cl or higher`, `close range or the range of`, `masters presence whichever is greater`
- **On canonical page only (missing from mismatching):** `caster level`, `a`, `dominion range`

| `advanced-talents` (L473) | `death` (L380, exact) |
|---|---|
| ++++ Corpse Forge<br>**Prerequisites:** Death sphere, Corpse Manipulation, 3rd CL or higher.<br>As standard action, you can destroy one undead you reanimated and control within close range (or the range of your Master’s Presence, whichever is greater) to add its Hit Dice to another undead you reanimated and control within range. … | ++++ Corpse Forge (dominion) [Gravecaller's HB]<br>**Prerequisites:** Death sphere (Corpse Manipulation), caster level 3rd.<br>As a standard action, you can destroy one undead you reanimated and control within your dominion range to add its Hit Dice to another undead you reanimated and control within range. … |

### Create Haunt (`create-haunt`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L479) vs `death` (`death.txt`, L386, exact)
- **Token match:** recall `0.2132`, precision `0.4085` (136 vs 71 words)
- **Changed numbers/dice/levels:** `+1`, `+5`, `-1`, `+2`
- **Changed negations:** `-not`, `-unless`
- **On mismatching page only (missing from canonical):** `cl or higher`, `a full round action`, `bind the spiritual forces in`
- **On canonical page only (missing from mismatching):** `caster level`, `1 minute and 5 spell points`, `create`

| `advanced-talents` (L479) | `death` (L386, exact) |
|---|---|
| … **Prerequisites:** Death sphere, Haunting Apparition, 5th CL or higher.<br>You may spend a full-round action to bind the spiritual forces in a location, causing it to function as a haunt.<br>Choose a sphere ability with a casting time of 1 standard action or less; creatures who trigger the haunt are affected by that sphere ability. … | … **Prerequisites:** Death sphere (Haunting Apparition), caster level 5th.<br>You may spend 1 minute and 5 spell points to create a haunt with a CR equal to or less than 1/2 your Death sphere caster level.<br>These haunts share your alignment. … |

### Permanent Undead (`permanent-undead`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L503) vs `death` (`death.txt`, L542, exact)
- **Token match:** recall `0.9375`, precision `0.9474` (96 vs 95 words)
- **On mismatching page only (missing from canonical):** `lingering`, `cl or higher`, `corpses`
- **On canonical page only (missing from mismatching):** `sustained`, `caster level`, `corpse`

| `advanced-talents` (L503) | `death` (L542, exact) |
|---|---|
| … **Prerequisites:** Death Sphere, Lingering Necromancy, 5th CL or higher.<br>When you reanimate a corpses as a skeleton or zombie, you may spend 2 spell points to make the reanimation an instantaneous effect.<br>The undead creature exists independent of your concentration, has no duration, and cannot be dispelled. … | … **Prerequisites:** Death sphere (Sustained Necromancy), caster level 5th.<br>When you reanimate a corpse as a skeleton or zombie, you may spend 2 spell points to make the reanimation an instantaneous effect.<br>The undead creature exists independent of your concentration, has no duration, and cannot be dispelled. … |

### Soul Drain (`soul-drain`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L531) vs `death` (`death.txt`, L576, exact)
- **Token match:** recall `0.9208`, precision `0.9588` (101 vs 97 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `death sphere talent or ability`
- **On canonical page only (missing from mismatching):** `caster level`, `ghost strike`

| `advanced-talents` (L531) | `death` (L576, exact) |
|---|---|
| … **Prerequisites:** Death sphere, 5th CL or higher.<br>Each time you use a Death sphere talent or ability that does not cause negative levels or immediately kill its target (such as Killing Curse), you can choose for it not to count as a death effect, meaning it can affect creatures normally resistant or immune to death effects, such as outsiders with the daemon subtype. … | … **Prerequisites:** Death sphere, caster level 5th.<br>Each time you use a ghost strike that does not cause negative levels or immediately kill its target (such as Killing Curse), you can choose for it not to count as a death effect, meaning it can affect creatures normally resistant or immune to death effects, such as outsiders with the daemon subtype. … |

### Summon Spirit (`summon-spirit`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L543) vs `death` (`death.txt`, L590, exact)
- **Token match:** recall `0.9814`, precision `0.9786` (698 vs 700 words)
- **Changed numbers/dice/levels:** `-1`
- **On mismatching page only (missing from canonical):** `cl or higher`, `makes`, `cls`
- **On canonical page only (missing from mismatching):** `caster level`, `succeeds at`, `a`

| `advanced-talents` (L543) | `death` (L590, exact) |
|---|---|
| … **Prerequisites:** Death sphere, 5th CL or higher.<br>You may spend 3 spell points and 1 hour to summon the spirit of a dead creature.<br>You must know the exact creature you are trying to summon and be able to designate them (such as their name or place and time of death, etc.) and the more familiar you are with the spirit and the more recently they died, the more likely they are to appear. … | … **Prerequisites:** Death sphere, caster level 5th.<br>You may spend 3 spell points and 1 hour to summon the spirit of a dead creature.<br>You must know the exact creature you are trying to summon and be able to designate them (such as their name or place and time of death, etc.) and the more familiar you are with the spirit and the more recently they died, the more likely they are to appear. … |

## `advanced-talents` vs `enhancement` (5)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `enhancement.txt`

### Antimagic Aegis (`antimagic-aegis`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L797) vs `enhancement` (`enhancement.txt`, L284, exact)
- **Token match:** recall `0.9756`, precision `0.9091` (82 vs 88 words)
- **Changed numbers/dice/levels:** `+1st`
- **On mismatching page only (missing from canonical):** `protection sphere`
- **On canonical page only (missing from mismatching):** `enhance protection sphere`, `aegis ward caster level 1st`

| `advanced-talents` (L797) | `enhancement` (L284, exact) |
|---|---|
| … **Prerequisites:** Enhancement sphere, Protection sphere, Magic Sink, Spell Ward<br>Whenever you use Magic Sink on a creature benefiting from your Spell Ward, or vice versa, you may spend an additional spell point. … | … **Prerequisites:** Enhancement sphere (Magic Sink (enhance)), Protection sphere (Spell Ward (aegis, ward)), caster level 1st.<br>Whenever you use Magic Sink on a creature benefiting from your Spell Ward, or vice versa, you may spend an additional spell point. … |

### Ascetic Control (`ascetic-control`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L803) vs `enhancement` (`enhancement.txt`, L290, exact)
- **Token match:** recall `0.8113`, precision `0.86` (53 vs 50 words)
- **Changed numbers/dice/levels:** `+2`, `one -> 24`
- **On mismatching page only (missing from canonical):** `cl or higher`, `a`, `point`
- **On canonical page only (missing from mismatching):** `caster level`, `2`, `points`

| `advanced-talents` (L803) | `enhancement` (L290, exact) |
|---|---|
| ++++ ##000000\|Ascetic Control##<br>**Prerequisites:** Enhancement sphere, 5th CL or higher.<br>By spending 10 minutes and a spell point, you may downplay the needs of your body until they vanish entirely. While Ascetic Control is active, you do not bleed, and do not need to eat, drink, breathe, or sleep. Ascetic Control lasts one month per use. | ++++ Ascetic Control<br>**Prerequisites:** Enhancement sphere, caster level 5th.<br>By spending 10 minutes and 2 spell points, you may downplay the needs of your body until they vanish entirely. While Ascetic Control is active, you do not bleed, and do not need to breathe, eat, drink, or sleep. Ascetic Control lasts 24 hours. |

### Bestow Life (`bestow-life`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L809) vs `enhancement` (`enhancement.txt`, L296, exact)
- **Token match:** recall `0.9538`, precision `0.8362` (455 vs 519 words)
- **Changed numbers/dice/levels:** `+3d6`, `+2d6`, `+one`
- **On mismatching page only (missing from canonical):** `bestow intelligence`, `cl or higher`, `creature`
- **On canonical page only (missing from mismatching):** `enhance bestow intelligence enhance caster level`, `construct`, `beast`

| `advanced-talents` (L809) | `enhancement` (L296, exact) |
|---|---|
| … **Prerequisites:** Enhancement sphere, Bestow Intelligence, Animate Object, 10th CL or higher.<br>You may spend 3 spell points and 24 hours to bring a plant, animal, or object to life.<br>This is an instantaneous effect, and as such is a permanent change and cannot be dispelled.<br>This has no effect on a creature with an Intelligence of 3 or higher. … | … **Prerequisites:** Enhancement sphere (Animate Object (enhance), Bestow Intelligence (enhance)), caster level 10th.<br>You may spend 3 spell points and 24 hours to bring a plant, animal, construct, or object to life.<br>This is an instantaneous effect, and as such is a permanent change and cannot be dispelled.<br>This has no effect on a creature with an Intelligence of 3 or higher. … |

### Give Magic Life (`give-magic-life`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L824) vs `enhancement` (`enhancement.txt`, L321, exact)
- **Token match:** recall `0.967`, precision `0.9072` (91 vs 97 words)
- **Changed negations:** `+instead`
- **On mismatching page only (missing from canonical):** `cl or higher`
- **On canonical page only (missing from mismatching):** `enhance caster level`, `instead of bestow lifes normal effects`

| `advanced-talents` (L824) | `enhancement` (L321, exact) |
|---|---|
| … **Prerequisites:** Enhancement sphere, Bestow Intelligence, 10th CL or higher.<br>Whenever you use a non-instantaneous sphere ability, you may spend 2 spell points to give it the Embodiment of Magic template instead of casting it normally; if you do so, it is initially friendly towards you, and will die at the end of the effect’s duration. … | … **Prerequisites:** Enhancement sphere (Bestow Intelligence (enhance)), caster level 10th.<br>Whenever you use a non-instantaneous sphere ability, you may spend 2 spell points to give it the Embodiment of Magic template instead of casting it normally; if you do so, it is initially friendly towards you, and will die at the end of the effect’s duration. … |

### Referential Enhancements (`referential-enhancements`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L832) vs `enhancement` (`enhancement.txt`, L355, exact)
- **Token match:** recall `0.8174`, precision `0.8868` (115 vs 106 words)
- **Changed negations:** `-only`, `-not`
- **On mismatching page only (missing from canonical):** `cl or higher`, `ft`, `say`
- **On canonical page only (missing from mismatching):** `mass caster level`, `foot`, `caster`

| `advanced-talents` (L832) | `enhancement` (L355, exact) |
|---|---|
| … **Prerequisites:** Enhancement sphere, Deep Enhancement, Mass Enhancement, 15th CL or higher.<br>Whenever you use Mass Enhancement, you may spend 2 additional spell points to have the enhancement affect a 30 ft. burst instead. … | … **Prerequisites:** Enhancement sphere (Deep Enhancement, Mass Enhancement [mass]), caster level 15th.<br>Whenever you use Mass Enhancement, you may spend 2 additional spell points to have the enhancement affect a 30-foot burst instead. … |

## `advanced-talents` vs `fate` (5)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `fate.txt`

### Compel Possessor (`compel-possessor`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L869) vs `fate` (`fate.txt`, L573, exact)
- **Token match:** recall `0.9552`, precision `0.8649` (67 vs 74 words)
- **On mismatching page only (missing from canonical):** `cl or higher`
- **On canonical page only (missing from mismatching):** `word geas advanced word greater geas advanced`, `advanced caster level`

| `advanced-talents` (L869) | `fate` (L573, exact) |
|---|---|
| … **Prerequisites:** Fate sphere, Exorcism, Mark of Judgment, 15th CL or higher.<br>When you successfully remove an effect or possessor using the Exorcism word, you may spend 3 spell points and one hour to bind the spirit of the target’s possessor.<br>The originator of the effect or possession is placed under the effect of your geas or Mark of Judgment (your choice), regardless of its distance from you. | … **Prerequisites:** Fate sphere (Exorcism (word), Geas (advanced, word), Greater Geas (advanced), Mark Of Judgment (advanced)), caster level 15th.<br>When you successfully remove an effect or possessor using the Exorcism word, you may spend 3 spell points and one hour to bind the spirit of the target’s possessor. … |

### Consecrated Ground (`consecrated-ground`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L875) vs `fate` (`fate.txt`, L579, exact)
- **Token match:** recall `0.9375`, precision `0.9231` (64 vs 65 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `cl`
- **On canonical page only (missing from mismatching):** `caster level`, `caster level`, `caster`

| `advanced-talents` (L875) | `fate` (L579, exact) |
|---|---|
| … **Prerequisites:** Fate sphere, Bound Consecration, 5th CL or higher.<br>When you use a consecration that remains in place using Bound Consecration, you may spend three spell points to allow the effect to continue for 2 hours per CL without concentration.<br>You may take this talent a second time at 10th level, which allows you to spend three spell points to make the effect permanent. | … **Prerequisites:** Fate sphere (Bound Consecration), caster level 5th.<br>When you use a consecration that remains in place using Bound Consecration, you may spend three spell points to allow the effect to continue for 2 hours per caster level without concentration. … |

### Execration (`execration`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L905) vs `fate` (`fate.txt`, L629, exact)
- **Token match:** recall `0.9126`, precision `0.9216` (103 vs 102 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `curse`, `talent`
- **On canonical page only (missing from mismatching):** `caster level`, `with the curse descriptor`, `miracle`

| `advanced-talents` (L905) | `fate` (L629, exact) |
|---|---|
| … **Prerequisites:** Fate sphere, at least one curse (word) talent, 10th CL or higher.<br>When you spend a spell point to allow a curse (word) talent to continue without concentration, you may spend an additional 2 spell points to increase the duration to permanent. … | … **Prerequisites:** Fate sphere (at least one [curse] (word) talent), caster level 10th.<br>When you spend a spell point to allow a word with the [curse] descriptor to continue without concentration, you may spend an additional 2 spell points to increase the duration to permanent. … |

### Greater Geas (`greater-geas`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L933) vs `fate` (`fate.txt`, L673, exact)
- **Token match:** recall `0.9412`, precision `0.9195` (85 vs 87 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `cl`, `cl`
- **On canonical page only (missing from mismatching):** `advanced caster level`, `caster level`, `caster level`

| `advanced-talents` (L933) | `fate` (L673, exact) |
|---|---|
| ++++ ##000000\|Greater Geas## [Core]<br>**Prerequisites:** Fate sphere, Geas, 10th CL or higher<br>Your geas becomes more powerful.<br>Targets of your geas no longer gain a saving throw against the effect, and you may target any creature, not only those with fewer hit dice than your CL. … | ++++ Greater Geas [utility]<br>**Prerequisites:** Fate sphere (Geas (advanced)), caster level 10th.<br>Your geas becomes more powerful.<br>Targets of your geas no longer gain a saving throw against the effect, and you may target any creature, not only those with fewer Hit Dice than your caster level. … |

### Mark of Judgment (curse) (`mark-of-judgment`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L945) vs `fate` (`fate.txt`, L699, exact)
- **Token match:** recall `0.96`, precision `0.8889` (75 vs 81 words)
- **On mismatching page only (missing from canonical):** `cl or higher`
- **On canonical page only (missing from mismatching):** `advanced word`, `advanced caster level`, `or at your discretion`

| `advanced-talents` (L945) | `fate` (L699, exact) |
|---|---|
| … **Prerequisites:** Fate sphere, Geas, Greater Geas, 10th CL or higher.<br>Your geas gains a permanent duration, as well as a more immediate effect.<br>If the target breaks the geas even once, it immediately suffers a permanent -8 penalty to all ability scores or another punishment of equal strength designated at the time of casting. … | … **Prerequisites:** Fate sphere (Geas (advanced, word), Greater Geas (advanced)), caster level 10th.<br>Your geas gains a permanent duration, as well as a more immediate effect.<br>If the target breaks the geas even once, it immediately suffers a permanent -8 penalty to all ability scores or another punishment of equal strength designated at the time of casting. … |

## `advanced-talents` vs `mind` (5)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `mind.txt`

### Deadly Vision (charm) (`deadly-vision`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1196) vs `mind` (`mind.txt`, L563, exact)
- **Token match:** recall `0.9674`, precision `0.8812` (92 vs 101 words)
- **On mismatching page only (missing from canonical):** `cl or higher`
- **On canonical page only (missing from mismatching):** `charm caster level`, `as a greater charm`, `this is a fear effect`

| `advanced-talents` (L1196) | `mind` (L563, exact) |
|---|---|
| … **Prerequisites:** Mind sphere, Vision, 10th CL or higher.<br>You may spend 2 spell points to give the target a vision of the most fearsome creature imaginable, pulling its subconscious fears into a shape before its eyes.<br>Only the target can see this vision, although you may see the vague shape of the creature the target is seeing.<br>The target first gets a Will save to recognize the image as unreal. | … **Prerequisites:** Mind sphere (Vision (charm)), caster level 10th.<br>As a greater charm, you may spend 2 spell points to give the target a vision of the most fearsome creature imaginable, pulling its subconscious fears into a shape before its eyes.<br>Only the target can see this vision, although you may see the vague shape of the creature the target is seeing. … |

### Greater Communication (`greater-communication`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1202) vs `mind` (`mind.txt`, L589, exact)
- **Token match:** recall `0.82`, precision `0.7455` (100 vs 110 words)
- **Changed numbers/dice/levels:** `-25`
- **Changed negations:** `-no`, `+no`
- **On mismatching page only (missing from canonical):** `read mind`, `cl or higher`, `25 words for the greater charm no word limit for ...`
- **On canonical page only (missing from mismatching):** `charm caster level`, `you no longer require line of sight or line of ...`

| `advanced-talents` (L1202) | `mind` (L589, exact) |
|---|---|
| ++++ ##000000\|Greater Communication## [Core]<br>**Prerequisites:** Mind sphere, Read Mind, Project Thoughts, 10th CL or higher.<br>So long as you are personally familiar with the subject, you may spend an additional spell point to use your Project Thoughts charm across any distance, even across planes (although there is a 5% chance a cross-planar sending simply doesn’t arrive). … | ++++ Greater Communication [utility]<br>**Prerequisites:** Mind sphere (Project Thoughts (charm)), caster level 10th.<br>So long as you are personally familiar with the subject, you may spend an additional spell point to use your Project Thoughts charm across any distance, even across planes (although there is a 5% chance a cross-planar sending simply does not arrive). … |

### Insanity (mind) (`insanity`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1208) vs `mind` (`mind.txt`, L597, exact)
- **Token match:** recall `0.8923`, precision `0.9206` (65 vs 63 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `restore mind and body`
- **On canonical page only (missing from mismatching):** `charm caster level`, `make whole`

| `advanced-talents` (L1208) | `mind` (L597, exact) |
|---|---|
| ++++ ##000000\|Insanity (mind)## [Core]<br>**Prerequisites:** Mind sphere, Confusion, 10th CL or higher.<br>When applying a confusion charm to a target, you may spend an additional spell point to change this charm into an instantaneous effect.<br>The charm has no duration and cannot be dispelled. … | ++++ Insanity<br>**Prerequisites:** Mind sphere (Confusion (charm)), caster level 10th.<br>When applying a Confusion charm to a target, you may spend an additional spell point to change this charm into an instantaneous effect.<br>The charm has no duration and cannot be dispelled. … |

### Recondite Stimuli (`recondite-stimuli`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1232) vs `mind` (`mind.txt`, L661, exact)
- **Token match:** recall `0.8214`, precision `0.8142` (112 vs 113 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `mindless constructs oozes plants vermin`, `undead are treated`
- **On canonical page only (missing from mismatching):** `caster level`, `bypassing any type based immunity to mind affecting effects these ...`, `treating mindless creatures`

| `advanced-talents` (L1232) | `mind` (L661, exact) |
|---|---|
| … **Prerequisites:** Mind sphere, 1st CL or higher.<br>You can reach the minds of creatures thought, by some, to be untouchable by the mental arts.<br>When you gain this talent, you may choose plants and oozes, or one creature type from the following list: constructs, vermin, or undead.<br>Once selected, you may affect creatures of that creature type with your charms and other mind-affecting effects. … | … **Prerequisites:** Mind sphere, caster level 1st.<br>You can reach the minds of creatures thought, by some, to be untouchable by the mental arts.<br>When you gain this talent, you may choose plants and oozes, or one creature type from the following list: constructs, vermin, or undead. … |

### Subtlety (aegis) (`subtlety`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1427) vs `mind` (`mind.txt`, L106, exact)
- **Token match:** recall `0.034`, precision `0.2051` (235 vs 39 words)
- **Changed numbers/dice/levels:** `-5th`, `+one`, `+second`
- **Changed negations:** `-not`, `-without`, `-only`
- **On mismatching page only (missing from canonical):** `prerequisites 5th cl or higher`, `creature with this aegis is surrounded by a field of ...`, `the character properly without assistance from`
- **On canonical page only (missing from mismatching):** `if`, `succeeds on their save against one of your charms they ...`, `second will save`

| `advanced-talents` (L1427) | `mind` (L106, exact) |
|---|---|
| ++++ ##000000\|Subtlety (aegis)## [Abj.<br>HB]<br>**Prerequisites:** 5th CL or higher.<br>A creature with this aegis is surrounded by a field of magical energy that interferes with other forms of magic.<br>Rather than producing an obvious spell resistance effect, however, the creature with the aegis becomes hidden from sphere abilities and supernatural abilities. … | ++++ Subtlety<br>If a target succeeds on their save against one of your charms, they must immediately attempt a second Will save.<br>If they fail this second save, they do not realize they were the subject of an attempted mental assault. |

## `necrosis-feats` vs `death` (5)

Mismatching archive file: `necrosis-feats.txt` — Canonical archive file: `death.txt`

### Cold Heart (`cold-heart`)

- **Pages:** `necrosis-feats` (`necrosis-feats.txt`, L43) vs `death` (`death.txt`, L1020, exact)
- **Token match:** recall `0.9825`, precision `0.9412` (114 vs 119 words)
- **Changed numbers/dice/levels:** `++1`
- **On mismatching page only (missing from canonical):** `prerequisites`, `resistance`
- **On canonical page only (missing from mismatching):** `prerequisite`, `gain +1 spell point you`, `resistances`

| `necrosis-feats` (L43) | `death` (L1020, exact) |
|---|---|
| … **Prerequisites:** Death sphere.<br>**Benefit:** You can spend a spell point as an immediate action to gain cold resistance 5 and electricity resistance 5 for 1 round.<br>For each necrosis feat you possess beyond this one, the cold and electricity resistance increase by 5 and the duration increases by 1 round. … | … **Prerequisite:** Death sphere.<br>**Benefit:** You gain +1 spell point.<br>You can spend a spell point as an immediate action to gain cold resistance 5 and electricity resistance 5 for 1 round.<br>For each necrosis feat you possess beyond this one, the cold and electricity resistances increase by 5 and the duration increases by 1 round. … |

### Deadened Flesh (`deadened-flesh`)

- **Pages:** `necrosis-feats` (`necrosis-feats.txt`, L52) vs `death` (`death.txt`, L1030, exact)
- **Token match:** recall `0.9556`, precision `0.9149` (90 vs 94 words)
- **Changed numbers/dice/levels:** `++1`
- **On mismatching page only (missing from canonical):** `prerequisites`, `damage resistance`, `resistance`
- **On canonical page only (missing from mismatching):** `prerequisite`, `gain +1 spell point you`, `dr`

| `necrosis-feats` (L52) | `death` (L1030, exact) |
|---|---|
| … **Prerequisites:** Death sphere.<br>**Benefit:** You can spend a spell point as an immediate action to gain a +1 bonus to natural armor and damage resistance for 1 round.<br>For each necrosis feat you possess beyond this one, the natural armor bonus and damage resistance increase by 1 and the duration increases by 1 round. … | … **Prerequisite:** Death sphere.<br>**Benefit:** You gain +1 spell point.<br>You can spend a spell point as an immediate action to gain a +1 bonus to natural armor and DR/- for 1 round.<br>For each necrosis feat you possess beyond this one, the natural armor bonus and damage reduction increase by 1 and the duration increases by 1 round. … |

### Hemomancy (`hemomancy`)

- **Pages:** `necrosis-feats` (`necrosis-feats.txt`, L61) vs `death` (`death.txt`, L1050, exact)
- **Token match:** recall `0.9769`, precision `0.9407` (130 vs 135 words)
- **Changed numbers/dice/levels:** `++1`
- **On mismatching page only (missing from canonical):** `prerequisites`, `ft`, `ft`
- **On canonical page only (missing from mismatching):** `prerequisite`, `+1 spell point you gain`, `feet`

| `necrosis-feats` (L61) | `death` (L1050, exact) |
|---|---|
| … **Prerequisites:** Death sphere.<br>**Benefit:** You gain blindsense 15 ft. against bleeding creatures.<br>If you pay 1 spell point as a swift action, you can afflict such creatures directly through their blood with ghost strikes for 1 round regardless of line of sight or effect. … | … **Prerequisite:** Death sphere.<br>**Benefit:** You gain +1 spell point.<br>You gain blindsense 15 feet against bleeding creatures.<br>If you pay 1 spell point as a swift action, you can afflict such creatures directly through their blood with ghost strikes for 1 round regardless of line of sight or effect. … |

### Numb Mind (`numb-mind`)

- **Pages:** `necrosis-feats` (`necrosis-feats.txt`, L71) vs `death` (`death.txt`, L1078, exact)
- **Token match:** recall `0.9082`, precision `0.8641` (98 vs 103 words)
- **Changed numbers/dice/levels:** `++1`
- **On mismatching page only (missing from canonical):** `prerequisites`, `mind affecting effects`, `stunning energy drain exhaustion`
- **On canonical page only (missing from mismatching):** `prerequisite`, `gain +1 spell point you`, `energy drain exhaustion fatigue mind affecting effects`

| `necrosis-feats` (L71) | `death` (L1078, exact) |
|---|---|
| … **Prerequisites:** Death sphere.<br>**Benefit:** You can spend a spell point as an immediate action to gain a +2 bonus to saving throws against mind-affecting effects, bleed, death effects, disease, paralysis, poison, sleep effects, stunning, energy drain, exhaustion, and fatigue for 1 round.<br>For each necrosis feat you possess beyond this one, the bonus and duration increase by 1. … | … **Prerequisite:** Death sphere.<br>**Benefit:** You gain +1 spell point.<br>You can spend a spell point as an immediate action to gain a +2 bonus to saving throws against bleed, death effects, disease, energy drain, exhaustion, fatigue, mind-affecting effects, paralysis, poison, sleep effects, and stunning for 1 round. … |

### Wandering Spirit (`wandering-spirit`)

- **Pages:** `necrosis-feats` (`necrosis-feats.txt`, L80) vs `death` (`death.txt`, L1088, exact)
- **Token match:** recall `0.9958`, precision `0.9753` (238 vs 243 words)
- **Changed numbers/dice/levels:** `++1`
- **On mismatching page only (missing from canonical):** `prerequisites`
- **On canonical page only (missing from mismatching):** `prerequisite`, `you gain +1 spell point`

| `necrosis-feats` (L80) | `death` (L1088, exact) |
|---|---|
| … **Prerequisites:** Death sphere.<br>**Benefit:** By spending 8 hours creating an intense mystical connection between you and an object, you can designate it as your phylactery.<br>When you would die/be destroyed from hit point loss, you can spend a spell point as an immediate action to transfer your soul to your phylactery, as long as it is in close range. … | … **Prerequisite:** Death sphere.<br>**Benefit:** You gain +1 spell point.<br>By spending 8 hours creating an intense mystical connection between you and an object, you can designate it as your phylactery.<br>When you would die/ be destroyed from hit point loss, you can spend a spell point as an immediate action to transfer your soul to your phylactery, as long as it is in close range. … |

## `sphere-focused-feats` vs `enhancement` (5)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `enhancement.txt`

### Complex Animations (`complex-animations`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L645) vs `enhancement` (`enhancement.txt`, L435, exact)
- **Token match:** recall `0.4667`, precision `0.3182` (15 vs 22 words)
- **Changed numbers/dice/levels:** `++1`
- **On mismatching page only (missing from canonical):** `an additional creation`, `whenever you use animate object`
- **On canonical page only (missing from mismatching):** `enhancement sphere`, `enhance`, `when using the animate object enhancement the animated objects`

| `sphere-focused-feats` (L645) | `enhancement` (L435, exact) |
|---|---|
| ++++ Complex Animations<br>**Prerequisites:** Animate Object.<br>**Benefit:** You gain an additional creation point whenever you use Animate Object. | ++++ Complex Animations<br>**Prerequisites:** Enhancement sphere (Animate Object (enhance)).<br>**Benefit:** When using the Animate Object enhancement, the animated objects you create gain +1 construction point. |

### Enchanted Animation (`enchanted-animation`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L657) vs `enhancement` (`enhancement.txt`, L447, exact)
- **Token match:** recall `0.8806`, precision `0.9516` (67 vs 62 words)
- **Changed numbers/dice/levels:** `-one`
- **On mismatching page only (missing from canonical):** `at least one additional talent from any sphere`
- **On canonical page only (missing from mismatching):** `enhancement sphere`, `enhance`

| `sphere-focused-feats` (L657) | `enhancement` (L447, exact) |
|---|---|
| … **Prerequisites:** Animate Object, at least one additional talent from any sphere.<br>**Benefit:** Whenever you create an animated object, you may spend a spell point to grant it a single use of one of your sphere abilities; if the sphere ability costs spell points to use, you must pay for that cost when granting it.<br>It may use that sphere ability as if you had cast it yourself. | … **Prerequisites:** Enhancement sphere (Animate Object (enhance)).<br>**Benefit:** Whenever you create an animated object, you may spend a spell point to grant it a single use of one of your sphere abilities; if the sphere ability costs spell points to use, you must pay for that cost when granting it.<br>It may use that sphere ability as if you had cast it yourself. |

### Mounted Magician (`mounted-magician`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L663) vs `enhancement` (`enhancement.txt`, L550, exact)
- **Token match:** recall `0.9074`, precision `0.9074` (54 vs 54 words)
- **On mismatching page only (missing from canonical):** `casting class feature enhancement sphere`
- **On canonical page only (missing from mismatching):** `enhancement sphere casting class feature`

| `sphere-focused-feats` (L663) | `enhancement` (L550, exact) |
|---|---|
| ++++ Mounted Magician [Core]<br>**Prerequisites:** Casting class feature, Enhancement sphere, Handle Animal 3 ranks, Ride 3 ranks.<br>**Benefit:** When targeting yourself with an enhancement, your mount also gains the benefits of that enhancement. This lasts as long as you are both enhanced and mounted. If you dismount or are unseated, your mount loses the benefit of your enhancement. | ++++ Mounted Magician<br>**Prerequisites:** Handle Animal 3 ranks, Ride 3 ranks, Enhancement sphere, casting class feature.<br>**Benefit:** When targeting yourself with an enhancement, your mount also gains the benefits of that enhancement. This lasts as long as you are both enhanced and mounted. If you dismount or are unseated, your mount loses the benefit of your enhancement. |

### Solid Illusions (`solid-illusions`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L710) vs `enhancement` (`enhancement.txt`, L600, exact)
- **Token match:** recall `0.9492`, precision `0.549` (59 vs 102 words)
- **Changed negations:** `+unless`
- **On mismatching page only (missing from canonical):** `access to the`
- **On canonical page only (missing from mismatching):** `illusion sphere`, `sensory touch x2`, `any`

| `sphere-focused-feats` (L710) | `enhancement` (L600, exact) |
|---|---|
| ++++ Solid Illusions<br>**Prerequisites:** Access to the Enhancement sphere, Illusionary Touch.<br>**Benefit:** You may enhance illusions you create as if they were actually the creatures and objects they appear to be. … | ++++ Solid Illusions (Dual Sphere)<br>**Prerequisites:** Enhancement sphere, Illusion sphere (Illusionary Touch (sensory, touch) x2).<br>**Benefit:** You may enhance any illusions you create as if they were actually the creatures and objects they appear to be. … |

### Floating Panoply (`floating-panoply`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L1050) vs `enhancement` (`enhancement.txt`, L504, exact)
- **Token match:** recall `0.8462`, precision `0.7674` (39 vs 43 words)
- **Changed numbers/dice/levels:** `-7th`, `+7th`
- **On mismatching page only (missing from canonical):** `caster level 7th enhancing`, `mass enhancement`
- **On canonical page only (missing from mismatching):** `enhancement sphere mass enhancement`, `sphere`, `enhancing telekinesis caster level 7th`

| `sphere-focused-feats` (L1050) | `enhancement` (L504, exact) |
|---|---|
| ++++ Floating Panoply<br>**Prerequisites:** Caster level 7th, Enhancing Telekinesis, Divided Mind, Mass Enhancement<br>**Benefit:** When you use the Enhancing Telekinesis feat, you may spend a spell point to enhance every item you lift with Divided Mind, following the restrictions of Mass Enhancement. | ++++ Floating Panoply<br>**Prerequisites:** Enhancement sphere (Mass Enhancement), Telekinesis sphere (Divided Mind), Enhancing Telekinesis, caster level 7th.<br>**Benefit:** When you use the Enhancing Telekinesis feat, you may spend a spell point to enhance every item you lift with Divided Mind, following the restrictions of Mass Enhancement. |

## `advanced-talents` vs `dark` (4)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `dark.txt`

### Lightless Penumbra (shadow) (`lightless-penumbra`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L392) vs `dark` (`dark.txt`, L374, exact)
- **Token match:** recall `0.9341`, precision `0.5152` (91 vs 165 words)
- **Changed negations:** `+not`
- **On mismatching page only (missing from canonical):** `mein`, `cl or higher`, `mein`
- **On canonical page only (missing from mismatching):** `mien shadow caster level`, `mien`, `caster level`

| `advanced-talents` (L392) | `dark` (L374, exact) |
|---|---|
| … **Prerequisites:** Dark sphere, Shadowed Mein, 1st CL or higher.<br>By spending an additional spell point you may render your Shadowed Mein entirely opaque, protecting the target from harm from daylight, magical or normal, and granting a bonus equal to your CL on saves against light, pattern, and vision-based effects. … | … **Prerequisites:** Dark sphere (Shadowed Mien (shadow)), caster level 1st.<br>By spending an additional spell point you may render your shadowed mien entirely opaque, protecting the target from harm from daylight, magical or normal, and granting a bonus equal to your caster level on saves against light, pattern, and vision-based effects. … |

### Midnight (darkness) (`midnight`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L408) vs `dark` (`dark.txt`, L392, exact)
- **Token match:** recall `0.8929`, precision `0.9259` (28 vs 27 words)
- **On mismatching page only (missing from canonical):** `cl or higher`
- **On canonical page only (missing from mismatching):** `caster level`

| `advanced-talents` (L408) | `dark` (L392, exact) |
|---|---|
| ++++ ##000000\|Midnight (darkness)## [Core]<br>**Prerequisites:** Dark Sphere, Greater Darkness, 10th CL or higher.<br>You may spend 2 additional spell points to increase the area of your darkness to a 2 mile radius. | ++++ Midnight (darkness)<br>**Prerequisites:** Dark sphere (Greater Darkness), caster level 10th.<br>You may spend 2 additional spell points to increase the area of your darkness to a 2 mile radius. |

### Pitch Black (`pitch-black`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L422) vs `dark` (`dark.txt`, L406, exact)
- **Token match:** recall `0.9091`, precision `0.9` (99 vs 100 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `and even see in darkness`, `ft`
- **On canonical page only (missing from mismatching):** `darkness caster level`, `or even see in darkness`, `or`

| `advanced-talents` (L422) | `dark` (L406, exact) |
|---|---|
| … **Prerequisites:** Dark sphere, Pure Darkness, 10th CL or higher<br>Pure Darkness no longer counts against the number of (darkness) talents you may apply to an area of darkness.<br>In addition, when you apply the effects of Pure Darkness to your darkness, you may spend an additional spell point to make an even deeper area of shadow. … | … **Prerequisites:** Dark sphere (Pure Darkness (darkness)), caster level 10th.<br>Pure Darkness no longer counts against the number of (darkness) talents you may apply to an area of darkness.<br>In addition, when you apply the effects of Pure Darkness to your darkness, you may spend an additional spell point to make an even deeper area of shadow. … |

### Shadow Double (shadow) (`shadow-double`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L430) vs `dark` (`dark.txt`, L423, exact)
- **Token match:** recall `0.9811`, precision `0.8725` (265 vs 298 words)
- **Changed numbers/dice/levels:** `+1`
- **On mismatching page only (missing from canonical):** `animated`, `cl or higher`, `cl`
- **On canonical page only (missing from mismatching):** `animated`, `advanced shadow shadow`, `caster level`

| `advanced-talents` (L430) | `dark` (L423, exact) |
|---|---|
| … **Prerequisites:** Dark sphere, Shadow Lurk, Animated Shadow, 15th CL or higher.<br>You may spend 3 spell points as a standard action to split off your shadow to act as an independent creature unwaveringly loyal to you for one hour per CL.<br>Your shadow double has the same attributes and statistics as you do, but half as many hit points, and its copies of your equipment are entirely non-magical. … | … **Prerequisites:** Dark sphere (Animated Shadow (advanced, shadow), Shadow Lurk (shadow)), caster level 15th.<br>You may spend 3 spell points as a standard action to split off your shadow to act as an independent creature unwaveringly loyal to you for one hour per caster level. … |

## `advanced-talents` vs `light` (4)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `light.txt`

### Daylight (light) (`daylight`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1125) vs `light` (`light.txt`, L334, exact)
- **Token match:** recall `0.9302`, precision `0.9524` (43 vs 42 words)
- **On mismatching page only (missing from canonical):** `cl or higher`
- **On canonical page only (missing from mismatching):** `caster level`

| `advanced-talents` (L1125) | `light` (L334, exact) |
|---|---|
| ++++ ##000000\|Daylight (light)## [Core]<br>**Prerequisites:** Light sphere, 10th CL or higher.<br>When causing an object to shed bright light, you may spend 2 additional spell points to cause the object to shed bright light for a 2 mile radius and normal light for 5 miles beyond that. | ++++ Daylight (light)<br>**Prerequisites:** Light sphere, caster level 10th.<br>When causing an object to shed bright light, you may spend 2 additional spell points to cause the object to shed bright light for a 2 mile radius and normal light for 5 miles beyond that. |

### Prismatic Radiance (light) (`prismatic-radiance`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1163) vs `light` (`light.txt`, L372, exact)
- **Token match:** recall `0.9247`, precision `0.8882` (146 vs 152 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `cl`, `cl`
- **On canonical page only (missing from mismatching):** `light`, `caster level`, `table prismatic radiance`

| `advanced-talents` (L1163) | `light` (L372, exact) |
|---|---|
| … **Prerequisites:** Light sphere, Searing Light, Style, 15th CL or higher.<br>By spending three spell points to create bright light, you cause your glow to shed a dazzling array of beautiful and deadly colors.<br>Each round a creature is within the area of this bright light, roll 1d8 to determine what effect the light has on them.<br>\|\|~ 1d8 \|\|~ Color \|\|~ Effect \|\| … | … **Prerequisites:** Light sphere (Searing Light (light), Style), caster level 15th.<br>By spending three spell points to create bright light, you cause your glow to shed a dazzling array of beautiful and deadly colors.<br>Each round a creature is within the area of this bright light, roll 1d8 to determine what effect the light has on them.<br>**Table: Prismatic Radiance**<br>\|\|~ 1d8 \|\|~ Color \|\|~ Effect \|\| … |

### Radiation (light) (`radiation`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1179) vs `light` (`light.txt`, L389, exact)
- **Token match:** recall `0.5051`, precision `0.6494` (99 vs 77 words)
- **Changed numbers/dice/levels:** `-1d2`, `-1`, `-one`, `-two`
- **Changed negations:** `no -> cannot`
- **On mismatching page only (missing from canonical):** `cl or higher`, `sickness which functions`, `a poison that deals 1d2 constitution damage and 1 constitution ...`
- **On canonical page only (missing from mismatching):** `light caster level`, `low`, `described in the radiation blast advanced destruction talent this cannot ...`

| `advanced-talents` (L1179) | `light` (L389, exact) |
|---|---|
| … **Prerequisites:** Light sphere, Irradiance, 10th CL or higher.<br>When you spend a spell point to create bright light with the Irradiance talent, you may spend an additional spell point to create higher energy radiation. … | … **Prerequisites:** Light sphere (Irradiance (light)), caster level 10th.<br>When you spend a spell point to create bright light with the Irradiance talent, you may spend an additional spell point to create higher energy radiation.<br>Creatures in the area who fail the Fortitude save against nausea also contract low radiation, as described in the Radiation Blast advanced Destruction talent. … |

### Star Genesis (`star-genesis`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1185) vs `light` (`light.txt`, L395, exact)
- **Token match:** recall `0.9074`, precision `0.9159` (108 vs 107 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `ft`, `ft`
- **On canonical page only (missing from mismatching):** `caster level`, `feet`, `feet`

| `advanced-talents` (L1185) | `light` (L395, exact) |
|---|---|
| … **Prerequisites:** Light sphere, Intensity Control, 10th CL or higher.<br>When you use the Intensity Control talent you may spend a spell point to increase the radius of your normal and bright light (as well as the distance at which light is increased by one step) by 25 ft. + 5 ft. per 2 levels instead of just by 10 ft. … | … **Prerequisites:** Light sphere (Intensity Control), caster level 10th.<br>When you use the Intensity Control talent you may spend a spell point to increase the radius of your normal and bright light (as well as the distance at which light is increased by one step) by 25 feet + 5 feet per 2 levels instead of just by 10 feet. … |

## `sphere-focused-feats` vs `alteration` (4)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `alteration.txt`

### Cursed Form (`cursed-form`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L20) vs `alteration` (`alteration.txt`, L967, exact)
- **Token match:** recall `0.9545`, precision `0.7683` (66 vs 82 words)
- **Changed numbers/dice/levels:** `-5th`, `+5th`
- **Changed negations:** `+not`, `+only`
- **On mismatching page only (missing from canonical):** `5th`, `or higher`
- **On canonical page only (missing from mismatching):** `5th`, `this feat does not affect the duration of the shapeshift ...`

| `sphere-focused-feats` (L20) | `alteration` (L967, exact) |
|---|---|
| … **Prerequisites:** Alteration sphere, 5th caster level or higher.<br>**Benefit:** You may grant your shapeshift effects the [curse] descriptor.<br>They can only be removed by the Life sphere Break Enchantment talent, spells such as break enchantment, limited wish, miracle, remove curse, or wish, or similarly powerful magic or abilities. … | … **Prerequisites:** Alteration sphere, caster level 5th.<br>**Benefit:** You may grant your shapeshift effects the curse descriptor.<br>They can only be removed by the Life sphere Break Enchantment talent, spells such as break enchantment, limited wish, miracle, remove curse, or wish, or similarly powerful magic or abilities. … |

### Favored Form (`favored-form`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L26) vs `alteration` (`alteration.txt`, L1018, exact)
- **Token match:** recall `0.8627`, precision `0.88` (51 vs 50 words)
- **On mismatching page only (missing from canonical):** `prerequisites`, `that grants a form`, `a different`
- **On canonical page only (missing from mismatching):** `prerequisite`, `transformation`, `another transformation`

| `sphere-focused-feats` (L26) | `alteration` (L1018, exact) |
|---|---|
| ++++ Favored Form<br>**Prerequisites:** Alteration sphere.<br>**Benefit:** Choose one Alteration sphere talent that you possess that grants a form. You may increase the number of traits granted by your shapeshift when granting that form by 1.<br>**Special:** You may take this feat more than once; each time it applies to a different Alteration talent. | ++++ Favored Form<br>**Prerequisite:** Alteration sphere.<br>**Benefit:** Choose one (transformation) Alteration sphere talent that you possess. You may increase the number of traits granted by your shapeshift when granting that form by 1.<br>**Special:** You may take this feat more than once; each time it applies to another (transformation) Alteration talent you possess. |

### Shifting Disguise (`shifting-disguise`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L52) vs `alteration` (`alteration.txt`, L1064, exact)
- **Token match:** recall `0.8611`, precision `0.9894` (216 vs 188 words)
- **On mismatching page only (missing from canonical):** `prerequisites`, `form`, `if your base form changes such as with shapeshift or ...`
- **On canonical page only (missing from mismatching):** `prerequisite`, `transformation`

| `sphere-focused-feats` (L52) | `alteration` (L1064, exact) |
|---|---|
| … **Prerequisites:** Alteration sphere.<br>**Benefit:** You may alter the shape, color, and texture of your body to mimic other creatures. … | … **Prerequisite:** Alteration sphere.<br>**Benefit:** You may alter the shape, color, and texture of your body to mimic other creatures. … |

### Mutagenic Enhancements (`mutagenic-enhancements`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L669) vs `alteration` (`alteration.txt`, L1050, exact)
- **Token match:** recall `0.8919`, precision `0.8354` (74 vs 79 words)
- **Changed numbers/dice/levels:** `-one`
- **On mismatching page only (missing from canonical):** `access to the`, `at least one`, `talent`
- **On canonical page only (missing from mismatching):** `enhancement sphere any`, `ability`, `but this can stack with other polymorph effects`

| `sphere-focused-feats` (L669) | `alteration` (L1050, exact) |
|---|---|
| ++++ Mutagenic Enhancements<br>**Prerequisites:** Access to the Alteration sphere, at least one (enhance) talent.<br>**Benefit:** Whenever you enhance a creature, you may also give them a trait of your choice, just as if you had used shapeshift on them.<br>Doing so makes the enhancement into a polymorph effect. … | ++++ Mutagenic Enhancements (Dual Sphere)<br>**Prerequisites:** Alteration sphere, Enhancement sphere (any (enhance) ability).<br>**Benefit:** Whenever you enhance a creature, you may also give them a trait of your choice, just as if you had used shapeshift on them.<br>Doing so makes the enhancement into a polymorph effect, but this can stack with other polymorph effects. … |

## `sphere-focused-feats` vs `general-feats` (4)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `general-feats.txt`

### Hybrid Transformation (`transformation-hybrid`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L34) vs `general-feats` (`general-feats.txt`, L648, exact)
- **Token match:** recall `0.9808`, precision `0.7158` (208 vs 285 words)
- **Changed negations:** `+cannot`, `+without`, `+nor`, `+not`
- **On mismatching page only (missing from canonical):** `prerequisites`, `the`, `your`
- **On canonical page only (missing from mismatching):** `prerequisite`, `a`, `the`

| `sphere-focused-feats` (L34) | `general-feats` (L648, exact) |
|---|---|
| ++++ Hybrid Transformation<br>**Prerequisites:** Transformation.<br>**Benefit:** When changing into the form granted by your transformation feat, you may instead assume a hybrid form, blending your base form and your transformation form.<br>You gain all natural attacks, special abilities, and movement modes from your transformation form. … | +++ Transformation, Hybrid<br>**Prerequisite:** Transformation.<br>**Benefit:** When changing into a form granted by the Transformation feat, you may instead assume a hybrid form, blending your base form and your transformation form.<br>This cannot be used if your transformation form is already similar to your base form, such as a humanoid using Anthropomorphic Transformation. … |

### Improved Transformation (`transformation-improved`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L44) vs `general-feats` (`general-feats.txt`, L659, exact)
- **Token match:** recall `0.9365`, precision `0.8806` (189 vs 201 words)
- **Changed numbers/dice/levels:** `-5th`, `+5th`, `+one`
- **On mismatching page only (missing from canonical):** `5th`, `or higher`, `form`
- **On canonical page only (missing from mismatching):** `5th`, `transformation`, `spell point`

| `sphere-focused-feats` (L44) | `general-feats` (L659, exact) |
|---|---|
| ++++ Improved Transformation<br>**Prerequisites:** Transformation, 5th Character level or higher. … | +++ Transformation, Improved<br>**Prerequisites:** Transformation, character level 5th. … |

### Transformation (`transformation`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L66) vs `general-feats` (`general-feats.txt`, L626, exact)
- **Token match:** recall `0.7549`, precision `0.5301` (257 vs 366 words)
- **Changed numbers/dice/levels:** `+487`, `+once`, `+one`
- **Changed negations:** `+not`
- **On mismatching page only (missing from canonical):** `grants a form but`, `this form`, `see creature types and form talents on`
- **On canonical page only (missing from mismatching):** `errata the transformation feat ultimate spheres of power pg 487 ...`, `transformation`, `if you choose anthropomorphic transformation and are humanoid or of ...`

| `sphere-focused-feats` (L66) | `general-feats` (L626, exact) |
|---|---|
| ++++ Transformation (Su)<br>**Benefit:** Choose one Alteration sphere talent that grants a form but does not cost a spell point.<br>As a full-round action, you may assume the form of a single creature whose type corresponds to this form talent (see Creature Types and Form Talents on the [[[Alteration]]] page) per the shapeshift ability of the Alteration sphere as a supernatural ability. … | +++ Transformation<br>//Errata:// The Transformation feat (Ultimate Spheres of Power pg. 487) has received an errata, clarifying some interactions and allowing the feat to be taken more than once.<br>**Benefit:** Choose one (transformation) Alteration sphere talent that does not cost a spell point. … |

### Soulfire (`soulfire`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L605) vs `general-feats` (`general-feats.txt`, L554, exact)
- **Token match:** recall `0.8571`, precision `0.866` (98 vs 97 words)
- **Changed numbers/dice/levels:** `-5th`, `+5th`, `-half`, `+half`
- **On mismatching page only (missing from canonical):** `prerequisites destruction sphere 5th`, `or higher`, `half the damage of any destructive blast`
- **On canonical page only (missing from mismatching):** `prerequisite`, `5th`, `if`

| `sphere-focused-feats` (L605) | `general-feats` (L554, exact) |
|---|---|
| … **Prerequisites:** Destruction sphere, 5th caster level or higher<br>Benefit: You may accept 2 or more points of Constitution burn as a free action.<br>Doing so grants 1 temporary spell point per 2 points of burn that expires at the end of your turn.<br>Half the damage of any destructive blast these temporary spell points are spent on becomes untyped damage and the blast bypasses spell resistance. … | … **Prerequisite:** Caster level 5th.<br>**Benefit:** You may accept 2 or more points of Constitution burn as a free action.<br>Doing so grants 1 temporary spell point per 2 points of burn that expires at the end of your turn.<br>If these temporary spell points are spent on a sphere effect that deals damage, half that damage becomes untyped damage and the effect bypasses spell resistance. … |

## `combat-feats` vs `destruction` (3)

Mismatching archive file: `combat-feats.txt` — Canonical archive file: `destruction.txt`

### Energy Snake (`energy-snake`)

- **Pages:** `combat-feats` (`combat-feats.txt`, L142) vs `destruction` (`destruction.txt`, L869, exact)
- **Token match:** recall `0.9398`, precision `0.975` (83 vs 80 words)
- **Changed numbers/dice/levels:** `-2`
- **Changed negations:** `-instead`
- **On mismatching page only (missing from canonical):** `2 spell points instead of`
- **On canonical page only (missing from mismatching):** `spell point`

| `combat-feats` (L142) | `destruction` (L869, exact) |
|---|---|
| … **Benefit:** When using the Energy Sphere blast shape, you may spend 2 spell points instead of 1 to form the energy sphere into a serpent, which grows with every target it damages.<br>Whenever the energy sphere successfully deals damage to a target, its size increases by 1 5-foot square. … | … **Benefit:** When using the Energy Sphere blast shape, you may spend 1 spell point to form the energy sphere into a serpent, which grows with every target it damages.<br>Whenever the energy sphere successfully deals damage to a target, its size increases by 1 5-foot square. … |

### Improved Chain Blast (`improved-chain-blast`)

- **Pages:** `combat-feats` (`combat-feats.txt`, L216) vs `destruction` (`destruction.txt`, L953, exact)
- **Token match:** recall `0.8816`, precision `1` (76 vs 67 words)
- **On mismatching page only (missing from canonical):** `the energy at your fingertips hungers for mass ruin`

| `combat-feats` (L216) | `destruction` (L953, exact) |
|---|---|
| … The energy at your fingertips hungers for mass ruin.<br>**Prerequisites:** Destruction sphere (Chain Blast (blast shape)).<br>**Benefit:** The number of targets you may select with Chain Blast improves to 1 + your caster level (minimum 3). … | … **Prerequisites:** Destruction sphere (Chain Blast (blast shape)).<br>**Benefit:** The number of targets you may select with Chain Blast improves to 1 + your caster level (minimum 3).<br>You may spend an additional spell point when using Chain Blast to force targets to make a Reflex save for half damage rather than making an attack roll against them. … |

### Perpetual Sphere (`perpetual-sphere`)

- **Pages:** `combat-feats` (`combat-feats.txt`, L324) vs `destruction` (`destruction.txt`, L1001, exact)
- **Token match:** recall `1`, precision `0.7077` (46 vs 65 words)
- **Changed negations:** `+not`
- **On canonical page only (missing from mismatching):** `whether or not`, `have spent a spell point it not then it`, `persist after you end concentration you can`

| `combat-feats` (L324) | `destruction` (L1001, exact) |
|---|---|
| … **Benefit:** Whenever you successfully deal damage to a target with your energy sphere, increase its duration by 1 round.<br>You can only extend the sphere’s duration by up to a number of rounds equal to your Destruction caster level. | … **Benefit:** Whenever you successfully deal damage to a target with your energy sphere, increase its duration by 1 round (whether or not you have spent a spell point; it not, then it can persist after you end concentration).<br>You can only extend the sphere’s duration by up to a number of rounds equal to your Destruction caster level. |

## `dual-sphere-feats` vs `alteration` (3)

Mismatching archive file: `dual-sphere-feats.txt` — Canonical archive file: `alteration.txt`

### Deep Cover (`deep-cover`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L94) vs `alteration` (`alteration.txt`, L973, exact)
- **Token match:** recall `0.4211`, precision `0.5063` (95 vs 79 words)
- **Changed numbers/dice/levels:** `-20`
- **Changed negations:** `+no`
- **On mismatching page only (missing from canonical):** `illusionary disguise`, `and become able to assume the guise`, `a specific individual creature your total bonus to disguise checks ...`
- **On canonical page only (missing from mismatching):** `this use`, `and lasts`, `long as the shapeshift does requiring no additional spell points`

| `dual-sphere-feats` (L94) | `alteration` (L973, exact) |
|---|---|
| … **Prerequisites:** Alteration sphere, Illusion sphere, Illusionary Disguise.<br>**Benefit:** In place of an Alteration trait you may apply the effects of your illusionary disguise to your form and become able to assume the guise of a specific individual creature. … | … **Prerequisites:** Alteration sphere, Illusion sphere.<br>**Benefit:** In place of an Alteration trait you may apply the effects of your illusionary disguise to your form.<br>This use of illusionary disguise no longer allows for a Will save to negate upon interaction, and lasts as long as the shapeshift does, requiring no additional spell points or concentration to maintain. … |

### Spirit Form (`spirit-form`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L296) vs `alteration` (`alteration.txt`, L1084, exact)
- **Token match:** recall `0.9792`, precision `0.7015` (48 vs 67 words)
- **On mismatching page only (missing from canonical):** `talent`
- **On canonical page only (missing from mismatching):** `any spirit talent`, `non instantaneous`, `ability you must spend spell points as normal if required ...`

| `dual-sphere-feats` (L296) | `alteration` (L1084, exact) |
|---|---|
| … **Prerequisites:** Alteration sphere, Nature sphere.<br>**Benefit:** When you use shapeshift on a creature, you may also imbue the target with a (spirit) talent.<br>When you apply a (spirit) talent to a target in this way, it counts against the number of traits you may grant with your shapeshift. | … **Prerequisites:** Alteration sphere, Nature sphere (any (spirit) talent).<br>**Benefit:** When you use shapeshift on a creature, you may also imbue the target with a non-instantaneous spirit ability. … |

### Wound Manipulator (`wound-manipulator`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L385) vs `alteration` (`alteration.txt`, L1156, exact)
- **Token match:** recall `0.8125`, precision `0.9123` (64 vs 57 words)
- **On mismatching page only (missing from canonical):** `if you possess`, `greater healing talent they regain`, `time you taken that`
- **On canonical page only (missing from mismatching):** `target regains`, `cure`, `you possess`

| `dual-sphere-feats` (L385) | `alteration` (L1156, exact) |
|---|---|
| … If you possess the Greater Healing talent, they regain an additional hit point per Hit Die for each time you taken that talent.<br>This healing is not positive energy.<br>[[include sop-template]] | … The target regains an additional hit point per Hit Die for each (cure) talent you possess.<br>This healing is not positive energy. |

## `dual-sphere-feats` vs `creation` (3)

Mismatching archive file: `dual-sphere-feats.txt` — Canonical archive file: `creation.txt`

### Enhanced Creation (`enhanced-creation`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L118) vs `creation` (`creation.txt`, L602, exact)
- **Token match:** recall `0.9604`, precision `0.8739` (101 vs 111 words)
- **On mismatching page only (missing from canonical):** `using create to create`
- **On canonical page only (missing from mismatching):** `or shadowstuff armament`, `creating`, `with either the creation sphere or the shadowstuff armament feat`

| `dual-sphere-feats` (L118) | `creation` (L602, exact) |
|---|---|
| … **Prerequisites:** Creation sphere, Enhancement sphere.<br>**Benefit:** When using create to create an object you may enhance the object with one enhancement you possess as part of the same action.<br>You may concentrate on maintaining the enhancement and the creation as part of the same action. … | … **Prerequisites:** Creation sphere or Shadowstuff Armament, Enhancement sphere.<br>**Benefit:** When creating an object with either the Creation sphere or the Shadowstuff Armament feat, you may enhance the object with one enhancement you possess as part of the same action.<br>You may concentrate on maintaining the enhancement and the creation as part of the same action. … |

### Forceful Creation (`forceful-creation`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L158) vs `creation` (`creation.txt`, L636, exact)
- **Token match:** recall `0.8022`, precision `0.9605` (91 vs 76 words)
- **Changed numbers/dice/levels:** `-1`
- **On mismatching page only (missing from canonical):** `as long as`, `maintain concentration you`, `possess lengthened creation by spending`
- **On canonical page only (missing from mismatching):** `spend`, `object`, `a`

| `dual-sphere-feats` (L158) | `creation` (L636, exact) |
|---|---|
| … **Benefit:** When you create an object, as long as you maintain concentration you may initiate and maintain the sustained force or bludgeon Telekinesis abilities as part of creating the object, so long as the object is within the normal limitations of those abilities. … | … **Benefit:** When you create an object, you may initiate and maintain the Sustained Force or Bludgeon telekinesis abilities as part of creating the object, so long as the object is within the normal limitations of those abilities. … |

### Surreinforcement (`surreinforcement`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L308) vs `creation` (`creation.txt`, L696, exact)
- **Token match:** recall `0.8721`, precision `0.6881` (86 vs 109 words)
- **On mismatching page only (missing from canonical):** `and either`, `quasi real matter becomes entangled with actual`, `created`
- **On canonical page only (missing from mismatching):** `class feature`, `when you create`, `with the creation sphere they are laced with shadowstuff that ...`

| `dual-sphere-feats` (L308) | `creation` (L696, exact) |
|---|---|
| … **Prerequisites:** Creation Sphere, Illusion Sphere and either Shadow Infusion or create reality.<br>**Benefit:** Quasi-real matter becomes entangled with actual materials.<br>Objects created with the Creation sphere regain a number of hit points equal to half your Creation caster level at the start of each of your turns and can repair themselves from the broken condition. … | … **Prerequisites:** Creation sphere; Illusion sphere (Shadow Infusion) or create reality class feature.<br>**Benefit:** When you create materials with the Creation sphere, they are laced with shadowstuff that grants you increased control over them. … |

## `protokinesis-feats` vs `telekinesis` (3)

Mismatching archive file: `protokinesis-feats.txt` — Canonical archive file: `telekinesis.txt`

### Force Shield (`force-shield`)

- **Pages:** `protokinesis-feats` (`protokinesis-feats.txt`, L19) vs `telekinesis` (`telekinesis.txt`, L550, exact)
- **Token match:** recall `0.7123`, precision `0.8` (73 vs 65 words)
- **Changed numbers/dice/levels:** `++1`, `+5`
- **Changed negations:** `+except`, `-not`
- **On mismatching page only (missing from canonical):** `prerequisites`, `unlike an actual`, `and does not count as wielding a shield for the ...`
- **On canonical page only (missing from mismatching):** `prerequisite`, `+1 per 5 caster levels in telekinesis this counts as ...`, `except`

| `protokinesis-feats` (L19) | `telekinesis` (L550, exact) |
|---|---|
| … **Prerequisites:** Telekinesis Sphere<br>**Benefit:** By forming a thin field of telekinetic force with your hand as a swift action you can gain a +2 shield bonus to your armor class.<br>Unlike an actual shield it imposes no spell failure or armor check penalty and does not count as wielding a shield for the purposes of class features and other effects. … | … **Prerequisite:** Telekinesis sphere.<br>**Benefit:** By forming a thin field of telekinetic force with your hand as a swift action you can gain a +2 shield bonus to your armor class, +1 per 5 caster levels in Telekinesis.<br>This counts as a shield, except it imposes no spell failure or armor check penalty.<br>You must keep at least one hand free to maintain your force shield. |

### Kinetic Drift (`kinetic-drift`)

- **Pages:** `protokinesis-feats` (`protokinesis-feats.txt`, L31) vs `telekinesis` (`telekinesis.txt`, L570, exact)
- **Token match:** recall `0.9469`, precision `0.9469` (113 vs 113 words)
- **Changed numbers/dice/levels:** `-5th`, `+5th`
- **On mismatching page only (missing from canonical):** `character level 5th`, `ft`, `ft`
- **On canonical page only (missing from mismatching):** `character level 5th`, `foot`, `feet`

| `protokinesis-feats` (L31) | `telekinesis` (L570, exact) |
|---|---|
| … **Prerequisites:** Character level 5th, Telekinesis Sphere, Counterweight<br>**Benefit:** You can float above the ground instead of walking.<br>You can hover up to 1 ft above the ground, allowing you to ignore difficult terrain.<br>When falling you may choose to descend at a slower rate to control your fall and to negate all falling damage you would take. … | … **Prerequisites:** Telekinesis sphere, Counterweight, character level 5th.<br>**Benefit:** You can float above the ground instead of walking.<br>You can hover up to 1 foot above the ground, allowing you to ignore difficult terrain.<br>When falling you may choose to descend at a slower rate to control your fall and to negate all falling damage you would take. … |

### Telekinetic Exoskeleton (`telekinetic-exoskeleton`)

- **Pages:** `protokinesis-feats` (`protokinesis-feats.txt`, L43) vs `telekinesis` (`telekinesis.txt`, L615, exact)
- **Token match:** recall `0.6972`, precision `0.7755` (109 vs 98 words)
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `telekinesis sphere`, `tactile telekinesis you add your casting ability modifier as a ...`, `they do not stack with themselves or other temporary hit ...`
- **On canonical page only (missing from mismatching):** `telekinesis sphere`, `feet`, `tactile telekinesis you add your casting ability modifier as a ...`

| `protokinesis-feats` (L43) | `telekinesis` (L615, exact) |
|---|---|
| … **Prerequisites:** Character level 3rd, Telekinesis Sphere<br>**Benefit:** With your telekinesis you can supplement your physical skills.<br>As a swift action you can give yourself one of the following benefits:<br>* Tactile Telekinesis: You add your casting ability modifier as a bonus to Strength checks, and Climb and Swim checks. … | … **Prerequisites:** Telekinesis sphere, character level 3rd.<br>**Benefit:** With your telekinesis you can supplement your physical skills.<br>As a swift action you can give yourself one of the following benefits:<br>* **Dampening Field:** You gain temporary hit points equal to your casting ability modifier.<br>* **Propelling Force:** You gain a +10 feet enhancement bonus to your movement speeds. … |

## `sphere-focused-feats` vs `blood` (3)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `blood.txt`

### Blood Potion (`blood-potion`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L97) vs `blood` (`blood.txt`, L498, exact)
- **Token match:** recall `1`, precision `0.8308` (54 vs 65 words)
- **On canonical page only (missing from mismatching):** `or the alchemy sphere formulae package`, `is a mental action that`

| `sphere-focused-feats` (L97) | `blood` (L498, exact) |
|---|---|
| … **Prerequisites:** Blood sphere, Brew Potion.<br>**Benefit:** You are able to create potions (or formulae from the Alchemy sphere) within your own blood.<br>They can only target you, but you may activate one as a swift action, or 2 + 1 per 7 character levels as a standard action.<br>This does not provoke attacks of opportunity. | … **Prerequisites:** Blood sphere; Brew Potion or the Alchemy sphere (formulae) package.<br>**Benefit:** You are able to create potions (or formulae from the Alchemy sphere) within your own blood.<br>They can only target you, but you may activate one as a swift action, or 2 + 1 per 7 character levels as a standard action.<br>This is a mental action that does not provoke attacks of opportunity. |

### Construct Armor (`construct-armor`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L125) vs `blood` (`blood.txt`, L522, exact)
- **Token match:** recall `0.9837`, precision `0.9945` (184 vs 182 words)
- **Changed numbers/dice/levels:** `-5th`, `+5th`
- **On mismatching page only (missing from canonical):** `5th`, `or higher`
- **On canonical page only (missing from mismatching):** `5th`

| `sphere-focused-feats` (L125) | `blood` (L522, exact) |
|---|---|
| … **Prerequisites:** Blood sphere, Extract Blood Construct, 5th caster level or higher.<br>**Benefit:** Whenever you use the Extract Blood Construct talent to create a blood construct, you may create that construct around a willing target that is no larger than the construct. … | … **Prerequisites:** Blood sphere (Extract Blood Construct), caster level 5th.<br>**Benefit:** Whenever you use the Extract Blood Construct talent to create a blood construct, you may create that construct around a willing target that is no larger than the construct. … |

### Reservoir (`reservoir`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L142) vs `blood` (`blood.txt`, L605, exact)
- **Token match:** recall `0.944`, precision `0.7108` (125 vs 166 words)
- **Changed numbers/dice/levels:** `half -> 1`, `+2`, `+3`
- **On mismatching page only (missing from canonical):** `prerequisites`, `half`, `affects`
- **On canonical page only (missing from mismatching):** `prerequisite`, `1 2`, `is slain or destroyed while`

| `sphere-focused-feats` (L142) | `blood` (L605, exact) |
|---|---|
| … **Prerequisites:** Blood sphere.<br>**Benefit:** Whenever a creature with Hit Dice of at least half your character level under the affects of your blood control is slain or destroyed, you may spend a move action before the end of your next turn to absorb the creature’s blood, gaining 1 blood point. … | … **Prerequisite:** Blood sphere.<br>**Benefit:** Whenever a creature with Hit Dice of at least 1/2 your character level is slain or destroyed while under the effects of your blood control or by the effects of a blood art you cast or by suffering blood loss you caused, you may spend a move action before the end of your next turn to absorb the creature’s blood, gaining 1 blood point. … |

## `sphere-focused-feats` vs `light` (3)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `light.txt`

### Defiant Radiance (`defiant-radiance`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L814) vs `light` (`light.txt`, L448, exact)
- **Token match:** recall `0.9394`, precision `0.9394` (33 vs 33 words)
- **On mismatching page only (missing from canonical):** `prerequisites`, `making`
- **On canonical page only (missing from mismatching):** `prerequisite`, `attempting`

| `sphere-focused-feats` (L814) | `light` (L448, exact) |
|---|---|
| ++++ Defiant Radiance<br>**Prerequisites:** Light sphere.<br>**Benefit:** You add +2 to your MSB and MSD for the purposes of Light sphere effects. Double this bonus when making an opposed magic skill check against magical darkness effects. | ++++ Defiant Radiance<br>**Prerequisite:** Light sphere.<br>**Benefit:** You add +2 to your MSB and MSD for the purposes of Light sphere effects. Double this bonus when attempting an opposed magic skill check against magical darkness effects. |

### Lightshow (`lightshow`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L820) vs `light` (`light.txt`, L494, exact)
- **Token match:** recall `0.25`, precision `0.4286` (84 vs 49 words)
- **Changed numbers/dice/levels:** `+one`
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `light sphere benefits`, `use your inspiring song class ability`, `your allies`
- **On canonical page only (missing from mismatching):** `light sphere`, `benefit`, `activate a bardic performance`

| `sphere-focused-feats` (L820) | `light` (L494, exact) |
|---|---|
| … **Prerequisites:** Bardic Performance class ability, Light sphere.<br>**Benefits:** When you use your inspiring song class ability, you may cause your allies to glow.<br>You may control which of your allies glow and may change which allies are glowing whenever you maintain your song, but you may not cause this glow to glow brightly. … | … **Prerequisites:** Light sphere, bardic performance class ability.<br>**Benefit:** When you activate a bardic performance, you may cause one ally affected by that performance to glow as part of the same beginning action.<br>You may change which ally is affected by this glow each round you maintain your bardic performance. |

### Searing Brilliance (`searing-brilliance`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L838) vs `light` (`light.txt`, L536, exact)
- **Token match:** recall `0.94`, precision `0.9216` (50 vs 51 words)
- **Changed numbers/dice/levels:** `-5th`, `+5th`
- **On mismatching page only (missing from canonical):** `caster level 5th`
- **On canonical page only (missing from mismatching):** `light caster level 5th`

| `sphere-focused-feats` (L838) | `light` (L536, exact) |
|---|---|
| ++++ Searing Brilliance<br>**Prerequisites:** Caster level 5th, Light sphere, Searing Light.<br>**Benefit:** Your Searing Light now deals 1 point of untyped damage per caster level per round in addition to its fire damage. Undead, oozes, and creatures harmed by daylight take 2 additional points of untyped damage per caster level per round instead. | ++++ Searing Brilliance<br>**Prerequisites:** Light sphere (Searing Light (light)), caster level 5th.<br>**Benefit:** Your Searing Light now deals 1 point of untyped damage per caster level per round in addition to its fire damage. Undead, oozes, and creatures harmed by daylight take 2 additional points of untyped damage per caster level per round instead. |

## `technomancy` vs `casting-traditions` (3)

Mismatching archive file: `technomancy.txt` — Canonical archive file: `casting-traditions.txt`

### Incompatible Energies (`incompatible-energies`)

- **Pages:** `technomancy` (`technomancy.txt`, L776) vs `casting-traditions` (`casting-traditions.txt`, L392, exact)
- **Token match:** recall `0.1786`, precision `0.1389` (56 vs 72 words)
- **Changed numbers/dice/levels:** `+half`, `+1`
- **Changed negations:** `+instead`, `-not`, `-unless`, `+not`
- **On mismatching page only (missing from canonical):** `technology fueled abilities mean that`, `obstruct magic`, `the way most others can`
- **On canonical page only (missing from mismatching):** `the magic of`, `foes adversely affects yours to an extreme degree when calculating ...`, `use half your casting class levels instead of your full ...`

| `technomancy` (L776) | `casting-traditions` (L392, exact) |
|---|---|
| ++++* Incompatible Energies<br>Your technology-fueled abilities mean that you cannot obstruct magic in the way most others can.<br>You automatically fail at attempts made to dispel or counterspell the abilities of casters who do not possess the Techno-Miraculous boon unless you possess the Harmonic Counter feat.<br>You must possess the Techno-Miraculous boon to select this drawback. | ++++ Incompatible Energies [S&P]<br>The magic of your foes adversely affects yours to an extreme degree.<br>When calculating your MSD, you use half your casting class levels instead of your full casting class levels.<br>Whenever a spell you create is successfully dispelled, you cannot spend spell points for 1 round. … |

### Machine Gremlin [ACS:SLB] (`machine-gremlin`)

- **Pages:** `technomancy` (`technomancy.txt`, L787) vs `casting-traditions` (`casting-traditions.txt`, L1187, exact)
- **Token match:** recall `0.9412`, precision `0.9412` (17 vs 17 words)
- **On mismatching page only (missing from canonical):** `power`
- **On canonical page only (missing from mismatching):** `boost`

| `technomancy` (L787) | `casting-traditions` (L1187, exact) |
|---|---|
| ++++* Machine Gremlin [ACS:SLB]<br>Your sprites cannot be used to enhance machinery. You cannot use the power program with your sprites. | ++++ Machine Gremlin<br>Your sprites cannot be used to enhance machinery. You cannot use the Boost program with your sprites. |

### Volatile Sprites [ACS:SLB] (`volatile-sprites`)

- **Pages:** `technomancy` (`technomancy.txt`, L803) vs `casting-traditions` (`casting-traditions.txt`, L1196, exact)
- **Token match:** recall `0.3095`, precision `0.3171` (42 vs 41 words)
- **Changed numbers/dice/levels:** `-one`
- **Changed negations:** `+not`
- **On mismatching page only (missing from canonical):** `whenever someone attempts to use`, `piece`, `equipment that contains one or more of`
- **On canonical page only (missing from mismatching):** `you gain glitch prone sprites as`, `bonus talent but all`, `sprite hosts are always considered`

| `technomancy` (L803) | `casting-traditions` (L1196, exact) |
|---|---|
| ++++* Volatile Sprites [ACS:SLB]<br>Your sprites cause machines to act erratically. Whenever someone attempts to use a piece of equipment that contains one or more of your sprites, the equipment triggers a glitch as if it was timeworn (see the tables below for timeworn technology glitches). | ++++ Volatile Sprites<br>Your sprites cause machines to act erratically. You gain Glitch-Prone Sprites as a bonus talent, but all of your sprite hosts are always considered timeworn for the purpose of triggering glitches. This drawback does not grant any additional bonus talents. |

## `advanced-talents` vs `life` (2)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `life.txt`

### Hypervitalize (`hypervitalize`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1062) vs `life` (`life.txt`, L293, exact)
- **Token match:** recall `0.9014`, precision `0.9065` (355 vs 353 words)
- **On mismatching page only (missing from canonical):** `prerequisite`, `revitalize greater`, `cl or higher`
- **On canonical page only (missing from mismatching):** `prerequisites`, `health cure revitalize caster level`, `or voluntarily gained through helpful effects such as the overclocked ...`

| `advanced-talents` (L1062) | `life` (L293, exact) |
|---|---|
| … **Prerequisite:** Life sphere, Revitalize, Greater Restore, 15th CL or higher.<br>When you use the Revitalize talent on a creature, you may spend 2 additional spell points to make the creature exceptionally vital on a cellular level for the duration of the revitalization. … | … **Prerequisites:** Life sphere (Restore Health (cure), Revitalize), caster level 15th.<br>When you use the Revitalize talent on a creature, you may spend 2 additional spell points to make the creature exceptionally vital on a cellular level for the duration of the revitalization. … |

### Resurrection, Greater (`resurrection-greater`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1102) vs `life` (`life.txt`, L366, exact)
- **Token match:** recall `0.9`, precision `0.7912` (80 vs 91 words)
- **Changed numbers/dice/levels:** `1 -> 10`
- **On mismatching page only (missing from canonical):** `resuscitate`, `regeneration`, `cl or higher`
- **On canonical page only (missing from mismatching):** `break enchantment make whole advanced restore senses cure restore spirit ...`, `advanced resuscitate caster level`, `10 years`

| `advanced-talents` (L1102) | `life` (L366, exact) |
|---|---|
| … **Prerequisites:** Life Sphere, Resuscitate, Resurrection, Regeneration, 15th CL or higher. … | … **Prerequisites:** Life sphere (Break Enchantment, Make Whole (advanced), Restore Senses (cure), Restore Spirit (cure), Resurrection (advanced), Resuscitate), caster level 15th. … |

## `advanced-talents` vs `protection` (2)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `protection.txt`

### Adaptation (aegis) (`adaptation`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1393) vs `protection` (`protection.txt`, L426, exact)
- **Token match:** recall `0.3846`, precision `0.641` (65 vs 39 words)
- **Changed numbers/dice/levels:** `+one`
- **On mismatching page only (missing from canonical):** `breathless`, `cl or higher`, `most environmental conditions they become immune to extreme temperatures toxicity ...`
- **On canonical page only (missing from mismatching):** `aegis ward caster level`, `one damage type of your choice`, `cold electricity`

| `advanced-talents` (L1393) | `protection` (L426, exact) |
|---|---|
| … **Prerequisites:** Protection Sphere, Energy Resistance, Breathless, 10th CL or higher.<br>You may spend 2 spell points to grant a target an aegis that makes them immune to most environmental conditions.<br>They become immune to extreme temperatures, toxicity in the air, and can breath underwater or in a vacuum. … | … **Prerequisites:** Protection sphere (Energy Resistance (aegis, ward)), caster level 10th.<br>You may spend 2 spell points to grant a target an aegis that makes them immune to one damage type of your choice (acid, cold, electricity, fire, or sonic). |

### Complex Glyph (`complex-glyph`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1405) vs `protection` (`protection.txt`, L457, exact)
- **Token match:** recall `0.9731`, precision `0.8972` (260 vs 282 words)
- **On mismatching page only (missing from canonical):** `prerequisite`, `cl or higher`, `cl`
- **On canonical page only (missing from mismatching):** `prerequisites protection sphere`, `caster level`, `caster level`

| `advanced-talents` (L1405) | `protection` (L457, exact) |
|---|---|
| ++++ ##000000\|Complex Glyph## [Abj.<br>HB]<br>**Prerequisite:** Glyph, 5th CL or higher.<br>When you create a glyph, you may substitute an ability that you possess from another sphere in place of a ward.<br>This ability must either target an area, or must have the ability to attack creatures.<br>When triggered, the glyph activates the ability. … | ++++ Complex Glyph<br>**Prerequisites:** Protection sphere (Glyph), caster level 5th.<br>When you create a glyph, you may substitute an ability that you possess from another sphere in place of a ward.<br>This ability must either target an area, or must have the ability to attack creatures.<br>When triggered, the glyph activates the ability. … |

## `advanced-talents` vs `time` (2)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `time.txt`

### Improved Eject (time) (`improved-eject`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1541) vs `time` (`time.txt`, L294, exact)
- **Token match:** recall `0.9512`, precision `n/a` (123 vs 188 words)
- **Changed numbers/dice/levels:** `-17th`
- **On mismatching page only (missing from canonical):** `cl 17th and higher`, `wish or`

| `advanced-talents` (L1541) | `time` (L294, exact) |
|---|---|
| … **Prerequisites:** Time sphere, Eject, 17th CL 17th and higher.<br>You may spend 5 spell points to touch a target and attempt to permanently eject a creature from the space-time continuum unless they succeed on a Will saving throw.<br>The subject remains there in a state of suspended animation unless a freedom spell or Reclamation is cast at the locale where the ejection took place. … | … **Prerequisites:** Time sphere (Eject (time)), caster level 17th.<br>You may spend 5 spell points to touch a target and attempt to permanently eject a creature from the space-time continuum unless they succeed on a Will saving throw.<br>The subject remains there in a state of suspended animation unless a freedom spell or Reclamation is cast at the locale where the ejection took place. … |

### Past Sight (`past-sight`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1548) vs `time` (`time.txt`, L312, exact)
- **Token match:** recall `0.9286`, precision `0.907` (210 vs 215 words)
- **Changed numbers/dice/levels:** `-one`
- **Changed negations:** `+instead`
- **On mismatching page only (missing from canonical):** `cl or higher`, `considering`, `group`
- **On canonical page only (missing from mismatching):** `caster level`, `further in the past`, `considered`

| `advanced-talents` (L1548) | `time` (L312, exact) |
|---|---|
| ++++ Past Sight<br>**Prerequisites:** Time sphere, 5th CL or higher.<br>You peer not only through space, but through time.<br>You may spend one minute and a spell point to view the past of your present location out to close range, viewing the past hour.<br>You gain full sensory information based on the senses you possess. … | ++++ Past Sight [utility]<br>**Prerequisites:** Time sphere, caster level 5th.<br>You peer not only through space, but through time.<br>You may spend one minute and a spell point to view the past of your present location out to close range, viewing the past hour.<br>You gain full sensory information based on the senses you possess. … |

## `advanced-talents` vs `war` (2)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `war.txt`

### Carry the Flag (`carry-the-flag`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1601) vs `war` (`war.txt`, L468, exact)
- **Token match:** recall `0.931`, precision `0.9474` (58 vs 57 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `for`
- **On canonical page only (missing from mismatching):** `caster level`, `from`

| `advanced-talents` (L1601) | `war` (L468, exact) |
|---|---|
| ++++ ##000000\|Carry the Flag##<br>**Prerequisites:** War sphere, 10th CL or higher.<br>If you are the commander of a ship or similar large vessel weighing at least 2,000 pounds, you may create a totem attached to the vessel itself. The area of the totem includes the entire vessel, and extends outward for it to affect any creature within close range of the vessel. | ++++ Carry The Flag<br>**Prerequisites:** War sphere, caster level 10th.<br>If you are the commander of a ship or similar large vessel weighing at least 2,000 pounds, you may create a totem attached to the vessel itself. The area of the totem includes the entire vessel, and extends outward from it to affect any creature within close range of the vessel. |

### Commander (`commander`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1607) vs `war` (`war.txt`, L474, exact)
- **Token match:** recall `0.9063`, precision `0.9355` (32 vs 31 words)
- **On mismatching page only (missing from canonical):** `cl or higher`
- **On canonical page only (missing from mismatching):** `caster level`

| `advanced-talents` (L1607) | `war` (L474, exact) |
|---|---|
| ++++ ##000000\|Commander## [Core]<br>**Prerequisites:** War sphere, 10th CL or higher.<br>If you are the commander of an army, that army gains a +1 bonus to its Offensive Modifier, Defensive Value, and to all morale checks. | ++++ Commander [utility]<br>**Prerequisites:** War sphere, caster level 10th.<br>If you are the commander of an army, that army gains a +1 bonus to its Offensive Modifier, Defensive Value, and to all morale checks. |

## `advanced-talents` vs `warp` (2)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `warp.txt`

### Dimensional Lock (space) (`dimensional-lock`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1660) vs `warp` (`warp.txt`, L301, exact)
- **Token match:** recall `0.9453`, precision `0.938` (128 vs 129 words)
- **On mismatching page only (missing from canonical):** `cl or higher`, `ft`, `cl`
- **On canonical page only (missing from mismatching):** `space caster level`, `foot`, `caster level`

| `advanced-talents` (L1660) | `warp` (L301, exact) |
|---|---|
| … **Prerequisites:** Warp sphere, Plane Manipulator, 15th CL or higher.<br>You may spend 2 spell points to designate a 20-ft radius area centered within Medium range as being completely immune to extradimensional travel. … | … **Prerequisites:** Warp sphere (Plane Manipulator (space)), caster level 15th.<br>You may spend 2 spell points to designate a 20-foot radius area centered within medium range as being completely immune to extradimensional travel. … |

### Portal (`portal`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L1680) vs `warp` (`warp.txt`, L427, exact)
- **Token match:** recall `0.9184`, precision `0.7627` (98 vs 118 words)
- **Changed numbers/dice/levels:** `10th -> 5th`
- **Changed negations:** `+without`
- **On mismatching page only (missing from canonical):** `unwilling`, `10th cl or higher`, `ft`
- **On canonical page only (missing from mismatching):** `mass`, `mass wormhole space caster level 5th`, `feet`

| `advanced-talents` (L1680) | `warp` (L427, exact) |
|---|---|
| … **Prerequisites:** Warp sphere, Unwilling Teleport, 10th CL or higher.<br>When using your teleport ability, you may spend an additional spell point to open a portal between your location and your destination.<br>This portal has a maximum diameter of 5 ft per CL and opens in the air somewhere adjacent to you.<br>The portal lasts as long as you concentrate to a maximum of 1 round per CL. … | … **Prerequisites:** Warp sphere (Mass Teleport [mass], Wormhole (space)), caster level 5th.<br>When using your teleport ability, you may spend an additional spell point to open a portal between your location and your destination.<br>This portal has a maximum diameter of 5 feet per caster level and opens in the air somewhere adjacent to you. … |

## `companion-feats` vs `conjuration` (2)

Mismatching archive file: `companion-feats.txt` — Canonical archive file: `conjuration.txt`

### Armory (`armory`)

- **Pages:** `companion-feats` (`companion-feats.txt`, L7) vs `conjuration` (`conjuration.txt`, L788, exact)
- **Token match:** recall `1`, precision `0.7576` (25 vs 33 words)
- **On canonical page only (missing from mismatching):** `form`, `these weapons function like the original ones`

| `companion-feats` (L7) | `conjuration` (L788, exact) |
|---|---|
| ++++ Armory [Companion]<br>**Prerequisites:** Conjuration sphere, Battle Creature.<br>**Benefit:** A companion that possesses the Battle Creature (form) talent appears with one additional weapon, +1 per 4 caster levels. | ++++ Armory (Companion)<br>**Prerequisites:** Conjuration sphere (Battle Creature (form)).<br>**Benefit:** A companion that possesses the Battle Creature (form) talent appears with one additional weapon, +1 per 4 caster levels. These weapons function like the original ones. |

### Hungry (`hungry`)

- **Pages:** `companion-feats` (`companion-feats.txt`, L17) vs `conjuration` (`conjuration.txt`, L874, exact)
- **Token match:** recall `0.9216`, precision `0.9592` (51 vs 49 words)
- **Changed numbers/dice/levels:** `-10th`, `+10th`
- **On mismatching page only (missing from canonical):** `10th`, `or higher`, `gain`
- **On canonical page only (missing from mismatching):** `10th`, `gains`

| `companion-feats` (L17) | `conjuration` (L874, exact) |
|---|---|
| ++++ Hungry [Combat, Companion]<br>**Prerequisites:** Ravenous Companion, 10th caster level or higher.<br>**Benefit:** When your companion is grappling a creature, it may attempt to use its swallow whole ability as a free action. It gain a +2 competence bonus to CMB and CMD to make and resist grapple checks relating to the swallow whole ability. | ++++ Hungry (Combat, Companion)<br>**Prerequisites:** Ravenous Companion, caster level 10th.<br>**Benefit:** When your companion is grappling a creature, it may attempt to use its swallow whole ability as a free action. It gains a +2 competence bonus to CMB and CMD to make and resist grapple checks relating to the swallow whole ability. |

## `dual-sphere-feats` vs `conjuration` (2)

Mismatching archive file: `dual-sphere-feats.txt` — Canonical archive file: `conjuration.txt`

### Exceptional Ally (`exceptional-ally`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L137) vs `conjuration` (`conjuration.txt`, L816, exact)
- **Token match:** recall `0.9375`, precision `0.9574` (48 vs 47 words)
- **On mismatching page only (missing from canonical):** `access to the`
- **On canonical page only (missing from mismatching):** `enhancement sphere`

| `dual-sphere-feats` (L137) | `conjuration` (L816, exact) |
|---|---|
| ++++ Exceptional Ally<br>**Prerequisites:** Access to the Conjuration sphere, at least one (enhance) talent.<br>**Benefit:** Whenever you summon a companion, you may spend one spell point to enhance them as part of the same standard action. If you do so, the enhancement lasts for the full duration of the summoning effect. | ++++ Exceptional Ally (Dual Sphere)<br>**Prerequisites:** Conjuration sphere, Enhancement sphere (at least one (enhance) talent).<br>**Benefit:** Whenever you summon a companion, you may spend one spell point to enhance them as part of the same standard action. If you do so, the enhancement lasts for the full duration of the summoning effect. |

### Invisible Friend (`invisible-friend`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L213) vs `conjuration` (`conjuration.txt`, L890, exact)
- **Token match:** recall `0.9722`, precision `0.8974` (72 vs 78 words)
- **On mismatching page only (missing from canonical):** `invisibility`, `your`
- **On canonical page only (missing from mismatching):** `suppression glamer`, `form`, `the`

| `dual-sphere-feats` (L213) | `conjuration` (L890, exact) |
|---|---|
| … **Prerequisites:** Illusion sphere, Invisibility, Conjuration sphere, Shadow Creature.<br>**Benefit:** When maintaining a companion with the Shadow Creature talent via concentration, it gains the benefits of your Invisibility talent.<br>As a free action, you may spend a spell point to allow your shadow companion to fully manifest itself. … | … **Prerequisites:** Illusion sphere (Suppression (glamer)), Conjuration sphere (Shadow Creature (form)).<br>**Benefit:** When maintaining a companion with the Shadow Creature talent via concentration, it gains the benefits of the Invisibility glamer from the Suppression talent.<br>As a free action, you may spend a spell point to allow your shadow companion to fully manifest itself. … |

## `dual-sphere-feats` vs `death` (2)

Mismatching archive file: `dual-sphere-feats.txt` — Canonical archive file: `death.txt`

### Sylvan Necromancy (`sylvan-necromancy`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L322) vs `death` (`death.txt`, L924, exact)
- **Token match:** recall `0.9362`, precision `0.88` (94 vs 100 words)
- **On mismatching page only (missing from canonical):** `nature sphere`, `plantlife`, `thorns`
- **On canonical page only (missing from mismatching):** `nature sphere`, `plant`, `hazardous terrain`

| `dual-sphere-feats` (L322) | `death` (L924, exact) |
|---|---|
| … **Prerequisites:** Death sphere, Nature sphere; Expanded Necromancy.<br>**Benefit:** You can use your plantlife geomancing abilities on corpses instead of plants.<br>In addition, you can reanimate dead plant life as zombies (or skeletons, if they are made of wood) with the grab special ability. … | … **Prerequisites:** Death sphere (Expanded Necromancy), Nature sphere.<br>**Benefit:** You can use your (plant) geomancing abilities on corpses instead of plants.<br>In addition, you can reanimate dead plant life as zombies (or skeletons, if they are made of wood) with the grab special ability. … |

### Vudu (`vudu`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L354) vs `death` (`death.txt`, L962, exact)
- **Token match:** recall `0.8767`, precision `0.9014` (73 vs 71 words)
- **Changed numbers/dice/levels:** `-twice`
- **On mismatching page only (missing from canonical):** `twice`, `if you possess the illusionary disguise talent`, `talent`
- **On canonical page only (missing from mismatching):** `sensory touch x2 illusionary disguise ability`, `glamer`

| `dual-sphere-feats` (L354) | `death` (L962, exact) |
|---|---|
| … **Prerequisites:** Death sphere, Illusion sphere, Illusionary Touch (twice).<br>**Benefit:** Anyone struck by your ghost strike takes damage from your Illusionary Touch in addition to any other effects.<br>**Special:** If you possess the Illusionary Disguise talent, your reanimated undead gain the benefits of the Illusionary Disguise talent appearing as they did when they were alive. … | … **Prerequisites:** Death sphere, Illusion sphere (Illusionary Touch (sensory, touch) x2, Illusionary Disguise ability).<br>**Benefit:** Anyone struck by your ghost strike takes damage from your Illusionary Touch in addition to any other effects.<br>**Special:** Your reanimated undead gain the benefits of the Illusionary Disguise glamer appearing as they did when they were alive. … |

## `dual-sphere-feats` vs `destruction` (2)

Mismatching archive file: `dual-sphere-feats.txt` — Canonical archive file: `destruction.txt`

### Illusionary Admixture (`illusionary-blast`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L188) vs `destruction` (`destruction.txt`, L924, exact)
- **Token match:** recall `0.5135`, precision `0.5089` (111 vs 112 words)
- **Changed numbers/dice/levels:** `-twice`, `-one`
- **Changed negations:** `not -> no`, `-nor`, `-not`
- **On mismatching page only (missing from canonical):** `admixture`, `twice`, `using the admixture talent`
- **On canonical page only (missing from mismatching):** `sensory touch x2`, `creating a destructive blast`, `spend an additional spell point to allow`

| `dual-sphere-feats` (L188) | `destruction` (L924, exact) |
|---|---|
| ++++ Illusionary Admixture (Admixture) (Dual Sphere)<br>**Prerequisites:** Destruction sphere, Admixture, Illusion sphere, Illusionary Touch (twice).<br>**Benefit:** When using the Admixture talent, you may have your destructive blast deal nonlethal damage regardless of other effects, blast types or blast shapes applied. … | ++++ Illusionary Blast (Dual Sphere)<br>**Prerequisites:** Destruction sphere, Illusion sphere (Illusionary Touch (sensory, touch) x2). … |

### Primal Blast (`primal-blast`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L265) vs `destruction` (`destruction.txt`, L1007, exact)
- **Token match:** recall `0.9286`, precision `0.3502` (112 vs 297 words)
- **Changed numbers/dice/levels:** `-one`, `+2`, `+1`
- **Changed negations:** `+instead`, `+not`, `+only`
- **On mismatching page only (missing from canonical):** `nature`, `geomancing package at least one`, `package`
- **On canonical page only (missing from mismatching):** `destruction`, `nature sphere any package`, `talent`

| `dual-sphere-feats` (L265) | `destruction` (L1007, exact) |
|---|---|
| … **Prerequisites:** Nature sphere (any geomancing package), at least one (blast type) talent.<br>**Benefit:** When using a blast type from a blast type category corresponding to a geomancing package you possess, you may add your casting ability modifier to any attack rolls and damage rolls of the destructive blast. … | … **Prerequisites:** Destruction sphere (any (blast type) talent), Nature sphere (any package).<br>**Benefit:** When using a (blast type) talent from a blast type category corresponding to a geomancing talent you possess, you may add your casting ability modifier to any attack rolls and damage rolls of the destructive blast. … |

## `dual-sphere-feats` vs `enhancement` (2)

Mismatching archive file: `dual-sphere-feats.txt` — Canonical archive file: `enhancement.txt`

### Natural Enhancement (`natures-enhancement`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L246) vs `enhancement` (`enhancement.txt`, L562, exact)
- **Token match:** recall `0.9474`, precision `0.5373` (38 vs 67 words)
- **Changed negations:** `+only`, `+cannot`
- **On mismatching page only (missing from canonical):** `talent`, `talent`
- **On canonical page only (missing from mismatching):** `any spirit talent`, `non instantaneous`, `ability the target must be a valid choice for both ...`

| `dual-sphere-feats` (L246) | `enhancement` (L562, exact) |
|---|---|
| ++++ Natural Enhancement (Dual Sphere) [Apoc]<br>**Prerequisites:** Enhancement sphere, Nature sphere.<br>**Benefit:** Whenever you enhance a creature, you may also imbue the target with a (spirit) talent.<br>In addition, you may maintain concentration on the enhancement and the (spirit) talent with a single action. | ++++ Nature’s Enhancement (Dual Sphere)<br>**Prerequisites:** Enhancement sphere, Nature sphere (any (spirit) talent).<br>**Benefit:** Whenever you enhance a creature, you may also imbue the target with a non-instantaneous spirit ability.<br>The target must be a valid choice for both the enhancement and spirit ability; you may only target yourself if you cannot target others. … |

### Tribal Mark (`tribal-mark`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L335) vs `enhancement` (`enhancement.txt`, L614, exact)
- **Token match:** recall `0.9328`, precision `0.9911` (119 vs 112 words)
- **On mismatching page only (missing from canonical):** `use your enhance sphere ability to`, `their self`
- **On canonical page only (missing from mismatching):** `themselves`

| `dual-sphere-feats` (L335) | `enhancement` (L614, exact) |
|---|---|
| … **Benefit:** You may use your enhance sphere ability to create enhancements that duplicate the effect of being within totems.<br>The tribal mark works as an enhancement, using your Enhancement caster level.<br>If used on a creature, the creature is treated as if being within the totem that is the basis for the enhancement. … | … **Benefit:** You may create enhancements that duplicate the effect of being within totems.<br>The tribal mark works as an enhancement, using your Enhancement caster level.<br>If used on a creature, the creature is treated as if being within the totem that is the basis for the enhancement. … |

## `dual-sphere-feats` vs `illusion` (2)

Mismatching archive file: `dual-sphere-feats.txt` — Canonical archive file: `illusion.txt`

### Implausible Deniability (`implausible-deniability`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L196) vs `illusion` (`illusion.txt`, L555, exact)
- **Token match:** recall `0.9822`, precision `0.884` (225 vs 250 words)
- **Changed numbers/dice/levels:** `+0`
- **On mismatching page only (missing from canonical):** `and`, `make`, `chose`
- **On canonical page only (missing from mismatching):** `sensory magic`, `complete with`, `including a false intelligence score for this purpose creatures with ...`

| `dual-sphere-feats` (L196) | `illusion` (L555, exact) |
|---|---|
| … **Prerequisites:** Illusion sphere, Manipulate Aura, Programmed Illusion, Mind sphere.<br>**Benefit:** You may have your illusions interact with Detect Thoughts and similar abilities as if they had an Intelligence score of up to twice your caster level.<br>Whenever you place a glamer on a creature, you may spend an additional spell point to create an illusionary mind and false memories. … | … **Prerequisites:** Illusion sphere (Manipulate Aura (sensory, magic), Programmed Illusion), Mind sphere.<br>**Benefit:** You may have your illusions interact with Detect Thoughts and similar abilities as if they had an Intelligence score of up to twice your caster level. … |

### Superpositioned (`superpositioned`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L302) vs `illusion` (`illusion.txt`, L593, exact)
- **Token match:** recall `0.9333`, precision `0.9333` (75 vs 75 words)
- **Changed numbers/dice/levels:** `-5th`, `+5th`
- **On mismatching page only (missing from canonical):** `invisibility`, `5th`, `or higher`
- **On canonical page only (missing from mismatching):** `glamer suppression glamer`, `5th`, `suppression`

| `dual-sphere-feats` (L302) | `illusion` (L593, exact) |
|---|---|
| … **Prerequisites:** Illusion sphere, Decoy, Invisibility, Warp sphere, 5th caster level or higher.<br>**Benefit:** While under the effects of the Invisibility talent, you may use the Warp sphere teleporting only yourself and carried gear as a move action rather than a standard action. … | … **Prerequisites:** Illusion sphere (Decoy (glamer), Suppression (glamer)), Warp sphere, caster level 5th.<br>**Benefit:** While under the effects of the Suppression talent, you may use the Warp sphere teleporting only yourself and carried gear as a move action rather than a standard action. … |

## `dual-sphere-feats` vs `life` (2)

Mismatching archive file: `dual-sphere-feats.txt` — Canonical archive file: `life.txt`

### Benevolence (`benevolence`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L57) vs `life` (`life.txt`, L408, exact)
- **Token match:** recall `0.98`, precision `0.875` (50 vs 56 words)
- **On mismatching page only (missing from canonical):** `use`
- **On canonical page only (missing from mismatching):** `life sphere`, `spend a spell point as`

| `dual-sphere-feats` (L57) | `life` (L408, exact) |
|---|---|
| ++++ Benevolence (Dual Sphere) [Abj. HB]<br>**Prerequisites:** Fount of Life, Protection sphere.<br>**Benefit:** Whenever an ally within range of your cure ability that is under the effects of an aegis is damaged, you may use an immediate action to heal them with hit points from your fount of life. This may keep the target from dying. | ++++ Benevolence (Dual Sphere)<br>**Prerequisites:** Life sphere (Fount Of Life), Protection sphere.<br>**Benefit:** Whenever an ally within range of your cure ability that is under the effects of an aegis is damaged, you may spend a spell point as an immediate action to heal them with hit points from your fount of life. This may keep the target from dying. |

### Vampiric Disruption (`vampiric-disruption`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L348) vs `life` (`life.txt`, L581, exact)
- **Token match:** recall `0.8261`, precision `0.76` (23 vs 25 words)
- **On mismatching page only (missing from canonical):** `death`, `disruption`, `disruption ability`
- **On canonical page only (missing from mismatching):** `life`, `affliction`, `affliction talent`

| `dual-sphere-feats` (L348) | `life` (L581, exact) |
|---|---|
| ++++ Vampiric Disruption (Dual Sphere)<br>**Prerequisites:** Death sphere, Disruption.<br>**Benefit:** Upon successfully using your disruption ability, you may use a swift action to use a Life sphere ability. | ++++ Vampiric Disruption<br>**Prerequisites:** Life sphere (Affliction).<br>**Benefit:** Upon successfully using your Affliction talent, you may use a swift action to use a Life sphere ability on yourself. |

## `mageknight` vs `combat-feats` (2)

Mismatching archive file: `mageknight.txt` — Canonical archive file: `combat-feats.txt`

### Mystic Assault (`mystic-assault`)

- **Pages:** `mageknight` (`mageknight.txt`, L327) vs `combat-feats` (`combat-feats.txt`, L312, exact)
- **Token match:** recall `0.5347`, precision `0.6968` (245 vs 188 words)
- **Changed numbers/dice/levels:** `-first`
- **Changed negations:** `+not`, `+nor`, `-not`, `-nor`
- **On mismatching page only (missing from canonical):** `make a full round attack that replaces`, `using the ability replaces your first attack among your iterative ...`, `then it`
- **On canonical page only (missing from mismatching):** `when making a full attack`, `replace`, `or touch attack roll`

| `mageknight` (L327) | `combat-feats` (L312, exact) |
|---|---|
| ++++ Mystic Assault<br>**Prerequisites:** Casting class feature, base attack bonus +6.<br>**Benefit:** You may spend a spell point to make a full-round attack that replaces the first attack with any sphere ability or supernatural ability that can be used as a standard action and requires an attack roll.<br>You must pay any costs required by this sphere ability or supernatural ability, such as spell points. | +++ Mystic Assault (Combat)<br>**Prerequisites:** Casting class feature, base attack bonus +6.<br>**Benefit:** When making a full attack, you may spend a spell point to replace the first attack with any sphere ability or supernatural ability that can be used as a standard action and requires an attack roll or touch attack roll. … |

### Mystic Assault, Improved (`mystic-assault-improved`)

- **Pages:** `mageknight` (`mageknight.txt`, L335) vs `combat-feats` (`combat-feats.txt`, L319, exact)
- **Token match:** recall `0.9412`, precision `0.9412` (17 vs 17 words)
- **On mismatching page only (missing from canonical):** `prerequisites`
- **On canonical page only (missing from mismatching):** `prerequisite`

| `mageknight` (L335) | `combat-feats` (L319, exact) |
|---|---|
| ++++ Mystic Assault, Improved<br>**Prerequisites:** Mystic Assault.<br>**Benefit:** You do not need to spend a spell point to use mystic assault. | +++ Mystic Assault, Improved (Combat)<br>**Prerequisite:** Mystic Assault.<br>**Benefit:** You do not need to spend a spell point to use mystic assault. |

## `proxy-feats` vs `enhancement` (2)

Mismatching archive file: `proxy-feats.txt` — Canonical archive file: `enhancement.txt`

### Spell Proxy (`spell-proxy`)

- **Pages:** `proxy-feats` (`proxy-feats.txt`, L52) vs `enhancement` (`enhancement.txt`, L662, exact)
- **Token match:** recall `0.9432`, precision `0.9765` (88 vs 85 words)
- **On mismatching page only (missing from canonical):** `circle casting access to the`
- **On canonical page only (missing from mismatching):** `circle casting`

| `proxy-feats` (L52) | `enhancement` (L662, exact) |
|---|---|
| ++++ Spell Proxy<br>**Prerequisites:** Circle Casting, access to the Enhancement sphere.<br>**Benefit:** You gain access to an additional enhancement, which you may use normally:<br>* **Create Proxy:** You may enhance creatures, allowing them to act as aiding casters as if they themselves possessed the Circle Casting feat.<br>They do not need to have any magic talents or a spell pool to do so. … | ++++ Spell Proxy (Proxy)<br>**Prerequisites:** Enhancement sphere, Circle Casting.<br>**Benefit:** You gain access to an additional enhancement, which you may use normally:<br>__Create Proxy:__ You may enhance creatures, allowing them to act as aiding casters as if they themselves possessed the Circle Casting feat.<br>They do not need to have any magic talents or a spell pool to do so. … |

### Spell Proxy, Extended (`spell-proxy-extended`)

- **Pages:** `proxy-feats` (`proxy-feats.txt`, L62) vs `enhancement` (`enhancement.txt`, L672, exact)
- **Token match:** recall `0.931`, precision `0.8182` (29 vs 33 words)
- **On mismatching page only (missing from canonical):** `ft`, `ft`
- **On canonical page only (missing from mismatching):** `enhancement sphere circle casting`, `feet`, `feet`

| `proxy-feats` (L62) | `enhancement` (L672, exact) |
|---|---|
| ++++ Spell Proxy, Extended<br>**Prerequisites:** At least one Proxy feat.<br>**Benefit:** The benefits of your Proxy feats apply to creatures within 60 ft.<br>**Normal:** Proxy feats only apply to creatures within 30 ft. | ++++ Spell Proxy, Extended (Proxy)<br>**Prerequisites:** Enhancement sphere, Circle Casting, at least one Proxy feat.<br>**Benefit:** The benefits of your proxy feats apply to creatures within 60 feet.<br>**Normal:** Proxy feats only apply to creatures within 30 feet. |

## `rituals` vs `ritual-feats` (2)

Mismatching archive file: `rituals.txt` — Canonical archive file: `ritual-feats.txt`

### Ritual Master (`ritual-master`)

- **Pages:** `rituals` (`rituals.txt`, L220) vs `ritual-feats` (`ritual-feats.txt`, L22, exact)
- **Token match:** recall `0.9048`, precision `0.9048` (21 vs 21 words)
- **On mismatching page only (missing from canonical):** `ritual caster`
- **On canonical page only (missing from mismatching):** `ritual caster`

| `rituals` (L220) | `ritual-feats` (L22, exact) |
|---|---|
| ++++ Ritual Master<br>**Prerequisites:** Ritual Caster, casting class feature.<br>**Benefit:** You may use your MSB in place of your caster level when using rituals. | ++++ Ritual Master [Core]<br>**Prerequisites:** Casting class feature, Ritual Caster.<br>**Benefit:** You may use your MSB in place of your caster level when using rituals. |

### Spell Dabbler (`spell-dabbler`)

- **Pages:** `rituals` (`rituals.txt`, L232) vs `ritual-feats` (`ritual-feats.txt`, L35, exact)
- **Token match:** recall `0.7373`, precision `1` (217 vs 160 words)
- **Changed numbers/dice/levels:** `-10`, `-1`
- **On mismatching page only (missing from canonical):** `note ritualized spells that are prepared using the spell dabbler ...`

| `rituals` (L232) | `ritual-feats` (L35, exact) |
|---|---|
| … **Note:** Ritualized spells that are prepared using the Spell Dabbler feat are cast as spells, usually reducing both their casting time and material cost.<br>For example, animal messenger, a ritualized spell, prepared with the Spell Dabbler feat would have its casting time reduced from 10 minutes (the ritual's casting time) to 1 minute (the spell's casting time). … | … ^^**Wiki Note:** Many rituals have listed costs.<br>However, these "costly" components are regular material costs if they match the price by level on the Material Cost & Casting Time table.<br>Spell Dabbler allows you to bypass these costs.<br>If a ritual has an expensive component that doesn't match its price by level, Spell Dabbler does not allow you to bypass it. … |

## `soul-weaver` vs `channeling-feats` (2)

Mismatching archive file: `soul-weaver.txt` — Canonical archive file: `channeling-feats.txt`

### Channel Destruction (`channel-destruction`)

- **Pages:** `soul-weaver` (`soul-weaver.txt`, L195) vs `channeling-feats` (`channeling-feats.txt`, L45, exact)
- **Token match:** recall `1`, precision `0.881` (185 vs 210 words)
- **Changed numbers/dice/levels:** `+one`
- **On canonical page only (missing from mismatching):** `you may spend a spell point to increase the damage ...`

| `soul-weaver` (L195) | `channeling-feats` (L45, exact) |
|---|---|
| ++++ Channel Destruction<br>**Prerequisites:** Destruction sphere, Channel Energy class feature<br>**Benefit:** You may imbue your channel energy with a blast type talent.<br>This channeled energy may only be used to harm, but affects all creatures in the area, not just living or undead. … | +++ Channel Destruction (Channeling)<br>**Prerequisites:** Destruction sphere, channel energy class feature.<br>**Benefit:** You may imbue your channel energy with a blast type talent.<br>This channeled energy may only be used to harm, but affects all creatures in the area, not just living or undead. … |

### Channel Life (`channel-life`)

- **Pages:** `soul-weaver` (`soul-weaver.txt`, L209) vs `channeling-feats` (`channeling-feats.txt`, L54, exact)
- **Token match:** recall `0.4896`, precision `0.6714` (96 vs 70 words)
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `a spell point in addition to`, `do not need to pay the cost associated with mass ...`, `the channeled`
- **On canonical page only (missing from mismatching):** `spell point`, `may target any creature that is`, `your channel`

| `soul-weaver` (L209) | `channeling-feats` (L54, exact) |
|---|---|
| ++++ Channel Life<br>**Prerequisites:** Life sphere, channel energy class feature.<br>**Benefit:** You may channel energy and augment it with your Life sphere abilities.<br>You must spend a spell point in addition to the normal cost of the ability, but do not need to pay the cost associated with Mass Healing or Mass Restore. … | +++ Channel Life (Channeling)<br>**Prerequisites:** Life sphere, channel energy class feature.<br>**Benefit:** You may channel energy and augment it with your Life sphere abilities.<br>You must spend the normal spell point cost of the ability, but may target any creature that is affected by your channel energy, even if they would normally be out of range of your ability. … |

## `sphere-focused-feats` vs `dark` (2)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `dark.txt`

### Hypnotic Darkness (`hypnotic-darkness`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L318) vs `dark` (`dark.txt`, L514, exact)
- **Token match:** recall `0.8478`, precision `0.8864` (46 vs 44 words)
- **On mismatching page only (missing from canonical):** `mind sphere`, `and suggestions`, `fascinate`
- **On canonical page only (missing from mismatching):** `blot darkness mind sphere`, `charms`

| `sphere-focused-feats` (L318) | `dark` (L514, exact) |
|---|---|
| ++++ Hypnotic Darkness<br>**Prerequisites:** Dark sphere, Mind sphere, Looming Darkness.<br>**Benefit:** Those within your darkness are particularly vulnerable to your charms and suggestions. Your areas of darkness and blot are always treated as if imbued with Looming Darkness when you use the Confusion, Fascinate, Fear, or Sleep Mind talents. | ++++ Hypnotic Darkness (Dual Sphere)<br>**Prerequisites:** Dark sphere (Looming Darkness (blot, darkness)), Mind sphere.<br>**Benefit:** Those within your darkness are particularly vulnerable to your charms. Your areas of darkness and blot are always treated as if imbued with Looming Darkness when you use the Confusion, Fear, or Sleep charms. |

### Shadow Feast (`shadow-feast`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L342) vs `dark` (`dark.txt`, L558, exact)
- **Token match:** recall `0.9104`, precision `1` (134 vs 122 words)
- **Changed negations:** `-only`
- **On mismatching page only (missing from canonical):** `the`, `these spell points can only be spent on dark sphere ...`

| `sphere-focused-feats` (L342) | `dark` (L558, exact) |
|---|---|
| … Spell points gained this way are available immediately, but the the ability burn does not take effect until the end of your turn.<br>These spell points can only be spent on Dark sphere talents.<br>Your shadow disappears until the burn heals, and you are immune to any spells or abilities that manipulate or target your shadow until it returns. … | … Spell points gained this way are available immediately, but the ability burn does not take effect until the end of your turn.<br>Your shadow disappears until the burn heals, and you are immune to any spells or abilities that manipulate or target your shadow until it returns.<br>Any items stored in your shadow stash are inaccessible until your shadow returns. |

## `sphere-focused-feats` vs `divination` (2)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `divination.txt`

### Practiced Seer (`practiced-seer`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L622) vs `divination` (`divination.txt`, L858, exact)
- **Token match:** recall `0.7895`, precision `1` (38 vs 30 words)
- **Changed numbers/dice/levels:** `-one`
- **On mismatching page only (missing from canonical):** `one or more sense talents or abilities`, `msb`

| `sphere-focused-feats` (L622) | `divination` (L858, exact) |
|---|---|
| ++++ Practiced Seer<br>**Prerequisite:** Divination sphere, one or more (sense) talents or abilities.<br>**Benefit:** You may use your magic skill bonus (MSB) or caster level, whichever is higher for the purposes of determining the duration of Divination (sense) talents or abilities. | ++++ Practiced Seer<br>**Prerequisite:** Divination sphere.<br>**Benefit:** You may use your magic skill bonus or caster level, whichever is higher for the purposes of determining the duration of Divination (sense) talents or abilities. |

### Tabulated Mind (`tabulated-mind`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L628) vs `divination` (`divination.txt`, L908, exact)
- **Token match:** recall `0.9456`, precision `0.8688` (147 vs 160 words)
- **Changed negations:** `+without`
- **On mismatching page only (missing from canonical):** `sphere focus divination`, `effect`, `or move`
- **On canonical page only (missing from mismatching):** `effects`, `without spending a spell point to a standard action allowing ...`, `fullround`

| `sphere-focused-feats` (L628) | `divination` (L908, exact) |
|---|---|
| … **Prerequisite:** Divination sphere, Sphere Focus (Divination).<br>**Benefit:** When you concentrate to maintain a divine effect, you are no longer considered flat-footed due to maintaining concentration, and may also take swift or immediate actions during the same action. … | … **Prerequisite:** Divination sphere.<br>**Benefit:** When you concentrate to maintain a divine effect, you are no longer considered flat-footed due to maintaining concentration, and may also take swift or immediate actions during the same action. … |

## `sphere-focused-feats` vs `protection` (2)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `protection.txt`

### Companionship (`companionship`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L977) vs `protection` (`protection.txt`, L689, exact)
- **Token match:** recall `0.9298`, precision `0.9298` (57 vs 57 words)
- **Changed numbers/dice/levels:** `-3rd`, `+3rd`
- **On mismatching page only (missing from canonical):** `paladin 3rd level`, `ft`
- **On canonical page only (missing from mismatching):** `3rd level paladin`, `feet`

| `sphere-focused-feats` (L977) | `protection` (L689, exact) |
|---|---|
| ++++ Companionship [Abj. HB]<br>**Prerequisites:** Paladin 3rd level, Protection sphere.<br>**Benefit:** When you use an aegis on an ally, they are considered physically closer to you. Any supernatural class ability you gain as a paladin treats the ally as being within 5 ft. of you, provided you have line of sight to them and are not required to physically touch them. | ++++ Companionship<br>**Prerequisites:** Protection sphere, 3rd-level paladin.<br>**Benefit:** When you use an aegis on an ally, they are considered physically closer to you. Any supernatural class ability you gain as a paladin treats the ally as being within 5 feet of you, provided you have line of sight to them and are not required to physically touch them. |

### Energy Reflection (`energy-reflection`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L989) vs `protection` (`protection.txt`, L723, exact)
- **Token match:** recall `0.9804`, precision `0.8333` (51 vs 60 words)
- **On mismatching page only (missing from canonical):** `suffers`
- **On canonical page only (missing from mismatching):** `protection sphere`, `aegis ward`, `you may choose for`

| `sphere-focused-feats` (L989) | `protection` (L723, exact) |
|---|---|
| ++++ Energy Reflection [Abj.<br>HB]<br>**Prerequisites:** Energy Resistance.<br>**Benefit:** Whenever a creature attacks the bearer of your Energy Resistance aegis, and the damage is reduced by that aegis, that creature suffers damage equal to the amount of damage reduced by the Energy Resistance aegis.<br>The damage is of the same type as it was originally inflicted. | ++++ Energy Reflection<br>**Prerequisites:** Protection sphere (Energy Resistance (aegis, ward)).<br>**Benefit:** Whenever a creature attacks the bearer of your Energy Resistance aegis, and the damage is reduced by that aegis, you may choose for that creature to suffer damage equal to the amount of damage reduced by the Energy Resistance aegis. … |

## `sphere-focused-feats` vs `war` (2)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `war.txt`

### Hail (`hail`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L1113) vs `war` (`war.txt`, L557, exact)
- **Token match:** recall `1`, precision `0.7838` (29 vs 37 words)
- **On canonical page only (missing from mismatching):** `casting class feature ability to gain martial focus`

| `sphere-focused-feats` (L1113) | `war` (L557, exact) |
|---|---|
| ++++ Hail<br>**Prerequisites:** War sphere, mystic focus.<br>**Benefit:** You may spend a spell point to rally an ally who has the ability to gain martial focus to restore their martial focus. | ++++ Hail<br>**Prerequisites:** War sphere, Mystic Focus, casting class feature, ability to gain martial focus.<br>**Benefit:** You may spend a spell point to rally an ally who has the ability to gain martial focus to restore their martial focus. |

### Totem of Undoing (`totem-of-undoing`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L1172) vs `war` (`war.txt`, L643, exact)
- **Token match:** recall `0.4528`, precision `0.5549` (212 vs 173 words)
- **Changed numbers/dice/levels:** `-10th`, `+10th`, `+2`, `+1`
- **Changed negations:** `-not`, `-without`, `+no`, `+not`, `-cannot`, `-no`
- **On mismatching page only (missing from canonical):** `10th`, `or higher`, `a`
- **On canonical page only (missing from mismatching):** `10th`, `2`, `points`

| `sphere-focused-feats` (L1172) | `war` (L643, exact) |
|---|---|
| … **Prerequisites:** War sphere, 10th caster level or higher.<br>**Benefit:** You must spend a spell point to create a totem of undoing.<br>Enemy creatures must make a Fortitude save or become faded for as long as they remain within the totem.<br>A faded creature has become less real and less material than before.<br>This is similar to being incorporeal, but the influence is reversed. … | … **Prerequisites:** War sphere, caster level 10th.<br>**Benefit:** You must spend 2 spell points to create a totem of undoing.<br>Enemy creatures must succeed at a Fortitude save or become faded for as long as they remain within the totem.<br>Leaving the area of the totem ends this effect, but they must save again if they re-enter the area. … |

## `sphere-focused-feats` vs `weather` (2)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `weather.txt`

### Mantled Caster (`mantled-caster`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L1222) vs `weather` (`weather.txt`, L701, exact)
- **Token match:** recall `0.9032`, precision `0.9655` (62 vs 58 words)
- **Changed numbers/dice/levels:** `-one`, `5 -> +5`
- **On mismatching page only (missing from canonical):** `at least one`, `5 or higher`
- **On canonical page only (missing from mismatching):** `any`, `+5`

| `sphere-focused-feats` (L1222) | `weather` (L701, exact) |
|---|---|
| ++++ Mantled Caster<br>**Prerequisites:** Weather sphere, at least one (mantle) talent, magic skill bonus 5 or higher.<br>**Benefit:** For the purposes of your (mantle) talents you are always treated as being under the effect of your mantle and gain benefits from any (mantle) talents as if the weather were one step more severe. This does not apply to other creatures you bestow your mantle on. | ++++ Mantled Caster<br>**Prerequisites:** Weather sphere, any (mantle) talent, magic skill bonus +5.<br>**Benefit:** For the purposes of your (mantle) talents you are always treated as being under the effect of your mantle and gain benefits from any (mantle) talents as if the weather were one step more severe. This does not apply to other creatures you bestow your mantle on. |

### Tornado Companion (`tornado-companion`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L1234) vs `weather` (`weather.txt`, L719, exact)
- **Token match:** recall `0.6889`, precision `0.2366` (90 vs 262 words)
- **Changed numbers/dice/levels:** `+50`, `++3`, `+1d4`, `+16`, `+17`, `+3` (+2 more)
- **Changed negations:** `+cannot`, `+no`, `+not`, `+instead`
- **On mismatching page only (missing from canonical):** `class feature that functions as the druid`, `ability including animal companion divine bond mount hunters bond animal ...`, `sphere`
- **On canonical page only (missing from mismatching):** `tornado companion starting statistics size large speed fly 50 ft ...`, `pathfinder rpg`, `appendix 3 glossary note as a construct a tornado companion ...`

| `sphere-focused-feats` (L1234) | `weather` (L719, exact) |
|---|---|
| … **Prerequisites:** Weather sphere; class feature that functions as the druid animal companion ability (including animal companion, divine bond (mount), hunter’s bond (animal companion), nature’s bond (animal companion), and the mount class feature) with an effective druid level of 7.<br>**Benefit:** You can select a tornado to serve as your companion. … | … **Prerequisites:** Weather sphere; animal companion with an effective druid level of 7.<br>**Benefit:** You can select a tornado to serve as your companion.<br>You acquire and advance this creature in the same way as the companion detailed in the class feature used as a prerequisite for this feat.<br>You can also dismiss the creature as dictated by your class feature.<br>+++++ Tornado (companion) … |

## `admixture-feats` vs `destruction` (1)

Mismatching archive file: `admixture-feats.txt` — Canonical archive file: `destruction.txt`

### Generative Admixture (`generative-admixture`)

- **Pages:** `admixture-feats` (`admixture-feats.txt`, L95) vs `destruction` (`destruction.txt`, L1191, exact)
- **Token match:** recall `0.9082`, precision `0.957` (98 vs 93 words)
- **On mismatching page only (missing from canonical):** `divided creation`, `with the mass alter option`, `divided creation`
- **On canonical page only (missing from mismatching):** `altering burst`, `altering burst`

| `admixture-feats` (L95) | `destruction` (L1191, exact) |
|---|---|
| … If you possess the Divided Creation talent with the Mass Alter option, you may apply alter to any targets damaged, up to your maximum targets from Divided Creation.<br>Alternatively, you may spend an additional spell point to create an object in the target’s square or another affected square, or create multiple objects if you possess the Divided Creation talent with the Multiple Creations option. | … If you possess the Altering Burst talent, you may apply alter to any targets damaged, up to your maximum targets from Altering Burst.<br>Alternatively, you may spend an additional spell point to create an object in the target’s square or another affected square, or create multiple objects if you possess the Divided Creation talent with the Multiple Creations option. |

## `advanced-talents` vs `blood` (1)

Mismatching archive file: `advanced-talents.txt` — Canonical archive file: `blood.txt`

### Puppet Master (`puppet-master`)

- **Pages:** `advanced-talents` (`advanced-talents.txt`, L145) vs `blood` (`blood.txt`, L448, exact)
- **Token match:** recall `0.9118`, precision `0.8611` (34 vs 36 words)
- **On mismatching page only (missing from canonical):** `cl or higher`
- **On canonical page only (missing from mismatching):** `sphere blood`, `quicken caster level`

| `advanced-talents` (L145) | `blood` (L448, exact) |
|---|---|
| ++++ Puppet Master<br>**Prerequisites:** Blood Puppet, 10th CL or higher.<br>When spending an action to direct your blood puppet, you may have all creatures under your control perform the same action if it is possible for them. | ++++ Puppet Master<br>**Prerequisites:** Blood sphere (Blood Puppet (quicken)), caster level 10th.<br>When spending an action to direct your blood puppet, you may have all creatures under your control perform the same action if it is possible for them. |

## `alteration` vs `general-feats` (1)

Mismatching archive file: `alteration.txt` — Canonical archive file: `general-feats.txt`

### Transformation (`transformation`)

- **Pages:** `alteration` (`alteration.txt`, L1098) vs `general-feats` (`general-feats.txt`, L626, exact)
- **Token match:** recall `0`, precision `0` (36 vs 366 words)
- **Changed numbers/dice/levels:** `+487`, `+once`, `+one`
- **Changed negations:** `only -> not`
- **On mismatching page only (missing from canonical):** `see general feats the transformation feat is not a sphere ...`
- **On canonical page only (missing from mismatching):** `errata the transformation feat ultimate spheres of power pg 487 ...`

| `alteration` (L1098) | `general-feats` (L626, exact) |
|---|---|
| … See [[[General Feats]]].<br>(The Transformation feat is not a sphere-focused feat because it does not actually use the Alteration sphere - it only provides similar effects.<br>For this reason, it is on the General feats page.) | … //Errata:// The Transformation feat (Ultimate Spheres of Power pg. 487) has received an errata, clarifying some interactions and allowing the feat to be taken more than once.<br>**Benefit:** Choose one (transformation) Alteration sphere talent that does not cost a spell point. … |

## `armorist` vs `mythic-spheres-3` (1)

Mismatching archive file: `armorist.txt` — Canonical archive file: `mythic-spheres-3.txt`

### Sphere Focus (`sphere-focus`)

- **Pages:** `armorist` (`armorist.txt`, L524) vs `mythic-spheres-3` (`mythic-spheres-3.txt`, L237, exact)
- **Token match:** recall `0.5957`, precision `0.3457` (47 vs 81 words)
- **Changed numbers/dice/levels:** `+once`, `+first`
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `prerequisite casting class feature benefit`, `a`, `bonus`
- **On canonical page only (missing from mismatching):** `have sphere focus in you`, `an additional`, `this stacks with all other increases to saving throw dcs`

| `armorist` (L524) | `mythic-spheres-3` (L237, exact) |
|---|---|
| ++++ Sphere Focus<br>**Prerequisite:** Casting class feature.<br>**Benefit:** Choose a sphere.<br>You gain a +1 bonus to saving throw DCs for all abilities from that sphere.<br>You may take this feat multiple times.<br>The effects do not stack.<br>Each time it is gained, apply this benefit to a different sphere. | ++++ Sphere Focus (Mythic)<br>Choose a sphere you have Sphere Focus in.<br>You gain an additional +1 to saving throw DCs for all abilities from that sphere; this stacks with all other increases to saving throw DCs.<br>You may take this mythic feat more than once; each time you do, apply its effects to a different sphere you have Sphere Focus in. … |

## `boxing` vs `using-spheres-of-might` (1)

Mismatching archive file: `boxing.txt` — Canonical archive file: `using-spheres-of-might.txt`

### Unarmed Combatants (`unarmed-combatants`)

- **Pages:** `boxing` (`boxing.txt`, L43) vs `using-spheres-of-might` (`using-spheres-of-might.txt`, L285, exact)
- **Token match:** recall `1`, precision `0.6797` (104 vs 153 words)
- **Changed numbers/dice/levels:** `+1`, `+3`, `+1d3`, `+1d4`, `+1d6`, `+4` (+2 more)
- **On canonical page only (missing from mismatching):** `table practitioner unarmed damage level damage small practitioner damage medium ...`

| `boxing` (L43) | `using-spheres-of-might` (L285, exact) |
|---|---|
| … In addition, any practitioner with at least 1 talent in an unarmed sphere gains the benefits of the Improved Unarmed Strike feat. | … In addition, any practitioner with at least 1 talent in an unarmed sphere gains the benefits of the Improved Unarmed Strike feat.<br>++++ Table: Practitioner Unarmed Damage<br>\|\|~ Level \|\|~ Damage (Small Practitioner) \|\|~ Damage (Medium Practitioner) \|\|~ Damage (Large Practitioner) \|\|<br>\|\| 1-3 talents \|\| 1d3 \|\| 1d4 \|\| 1d6 \|\|<br>\|\| 4-7 talents \|\| 1d4 \|\| 1d6 \|\| 1d8 \|\|<br>\|\| 8-11 talents \|\| 1d6 \|\| 1d8 \|\| 2d6 \|\| … |

## `brute` vs `using-spheres-of-might` (1)

Mismatching archive file: `brute.txt` — Canonical archive file: `using-spheres-of-might.txt`

### Unarmed Combatants (`unarmed-combatants`)

- **Pages:** `brute` (`brute.txt`, L34) vs `using-spheres-of-might` (`using-spheres-of-might.txt`, L285, exact)
- **Token match:** recall `1`, precision `0.6797` (104 vs 153 words)
- **Changed numbers/dice/levels:** `+1`, `+3`, `+1d3`, `+1d4`, `+1d6`, `+4` (+2 more)
- **On canonical page only (missing from mismatching):** `table practitioner unarmed damage level damage small practitioner damage medium ...`

| `brute` (L34) | `using-spheres-of-might` (L285, exact) |
|---|---|
| … In addition, any practitioner with at least 1 talent in an unarmed sphere gains the benefits of the Improved Unarmed Strike feat. | … In addition, any practitioner with at least 1 talent in an unarmed sphere gains the benefits of the Improved Unarmed Strike feat.<br>++++ Table: Practitioner Unarmed Damage<br>\|\|~ Level \|\|~ Damage (Small Practitioner) \|\|~ Damage (Medium Practitioner) \|\|~ Damage (Large Practitioner) \|\|<br>\|\| 1-3 talents \|\| 1d3 \|\| 1d4 \|\| 1d6 \|\|<br>\|\| 4-7 talents \|\| 1d4 \|\| 1d6 \|\| 1d8 \|\|<br>\|\| 8-11 talents \|\| 1d6 \|\| 1d8 \|\| 2d6 \|\| … |

## `champion-feats` vs `warp` (1)

Mismatching archive file: `champion-feats.txt` — Canonical archive file: `warp.txt`

### Dimensional Athlete (`dimensional-athlete`)

- **Pages:** `champion-feats` (`champion-feats.txt`, L208) vs `warp` (`warp.txt`, L651, exact)
- **Token match:** recall `0.7826`, precision `0.973` (92 vs 74 words)
- **Changed negations:** `-only`, `-not`
- **On mismatching page only (missing from canonical):** `teleportation`, `teleportation`, `authors note this feat only refers to the warp sphere ...`
- **On canonical page only (missing from mismatching):** `teleporting`, `teleporting`

| `champion-feats` (L208) | `warp` (L651, exact) |
|---|---|
| … You may apply talents with the (motion) tag to teleportation as if it were movement, treating distance teleported as distance moved.<br>In addition, the AC bonus from the Mobility talent applies to any attacks of opportunity provoked by casting teleport.<br>Teleportation is treated as its own unique movement mode, and does not work with abilities that require a different movement mode to function. … | … You may apply talents with the (motion) tag to teleporting as if it were movement, treating distance teleported as distance moved.<br>In addition, the AC bonus from the Mobility talent applies to any attacks of opportunity provoked by casting teleport.<br>Teleporting is treated as its own unique movement mode, and does not work with abilities that require a different movement mode to function. |

## `channeling-feats` vs `death` (1)

Mismatching archive file: `channeling-feats.txt` — Canonical archive file: `death.txt`

### Channeled Detonation (`channeled-detonation`)

- **Pages:** `channeling-feats` (`channeling-feats.txt`, L69) vs `death` (`death.txt`, L695, exact)
- **Token match:** recall `0.7931`, precision `0.9426` (145 vs 122 words)
- **Changed numbers/dice/levels:** `-30`
- **On mismatching page only (missing from canonical):** `within 30 feet`, `if you possess the masters presence dominion talent you may ...`
- **On canonical page only (missing from mismatching):** `or your dominion range whichever is greater`

| `channeling-feats` (L69) | `death` (L695, exact) |
|---|---|
| +++ Channeled Detonation (Channeling) [Gravecaller's HB]<br>You can overcharge your connection with your undead using your channel energy ability.<br>**Prerequisites:** Death sphere, ability to channel negative energy, caster level 5th. … | ++++ Channeled Detonation (Channeling)<br>You can overcharge your connection with your undead using your channel energy ability.<br>**Prerequisites:** Death sphere, ability to channel negative energy, caster level 5th. … |

## `combat-feats` vs `illusion` (1)

Mismatching archive file: `combat-feats.txt` — Canonical archive file: `illusion.txt`

### Weird Assault (`weird-assault`)

- **Pages:** `combat-feats` (`combat-feats.txt`, L629) vs `illusion` (`illusion.txt`, L637, exact)
- **Token match:** recall `0.875`, precision `0.7273` (64 vs 77 words)
- **Changed negations:** `+not`
- **On mismatching page only (missing from canonical):** `you may end`, `the`, `as a swift action`
- **On canonical page only (missing from mismatching):** `combat`, `and have`, `active you can dismiss the effect`

| `combat-feats` (L629) | `illusion` (L637, exact) |
|---|---|
| … **Special:** If you possess the Weird Defense feat, you may end its effect instead of suppressing two decoys to use the Mage Feint talent as a swift action | … **Special:** If you possess the Weird Defense (Combat) feat and have its effect active, you can dismiss the effect instead of suppressing two decoys to use Mage Feint talent; using Mage Feint in this fashion does not require any additional actions. |

## `companion-feats` vs `alteration` (1)

Mismatching archive file: `companion-feats.txt` — Canonical archive file: `alteration.txt`

### Web Mastery (`web-mastery`)

- **Pages:** `companion-feats` (`companion-feats.txt`, L59) vs `alteration` (`alteration.txt`, L1148, exact)
- **Token match:** recall `0.8506`, precision `0.6167` (87 vs 120 words)
- **Changed numbers/dice/levels:** `+twice`
- **On mismatching page only (missing from canonical):** `conjuration`, `spinner`, `your companion`
- **On canonical page only (missing from mismatching):** `alteration`, `vermin transformation transformation or`, `bestial trait`

| `companion-feats` (L59) | `alteration` (L1148, exact) |
|---|---|
| ++++ Web Mastery [Combat, Companion]<br>**Prerequisites:** Conjuration sphere, Web Spinner.<br>**Benefit:** Your companion may use its web ability a number of times per minute equal to its Constitution modifier.<br>Additionally, as a full-round action, your companion may render a creature that is entangled by its web and within its reach helpless. … | ++++ Web Mastery (Combat)<br>**Prerequisites:** Alteration sphere (Vermin Transformation (transformation)) or web bestial trait.<br>**Benefit:** If you possess the web bestial trait, increase the number of times per day you may use the web bestial trait by twice your Constitution modifier. … |

## `conjuration` vs `hedgewitch` (1)

Mismatching archive file: `conjuration.txt` — Canonical archive file: `hedgewitch.txt`

### Familiar (`hedgewitch-familiar`)

- **Pages:** `conjuration` (`conjuration.txt`, L166) vs `hedgewitch` (`hedgewitch.txt`, L97, exact)
- **Token match:** recall `0.0758`, precision `0.125` (66 vs 40 words)
- **Changed numbers/dice/levels:** `-half`, `-2`, `-0`, `-1`
- **Changed negations:** `-only`
- **On mismatching page only (missing from canonical):** `your companion only`, `half its normal hit dice rounded down effectively treating your ...`, `half what it is when`
- **On canonical page only (missing from mismatching):** `the hedgewitch`, `a familiar as the wizard class feature using her hedgewitch`, `her wizard level for this purpose this stacks with all ...`

| `conjuration` (L166) | `hedgewitch` (L97, exact) |
|---|---|
| ++++ Familiar<br>Your companion only gains half its normal Hit Dice (rounded down), effectively treating your caster level as half what it is when determining its abilities, but has the spell point cost to summon it reduced by 2 (minimum 0). If the companion would normally only have 1 Hit Die, it still has 1 Hit Die, but receives half its normal hit points (rounded down, minimum 1). | ++++ Familiar<br>The hedgewitch gains a familiar as the wizard class feature, using her hedgewitch level as her wizard level for this purpose. This stacks with all class levels from different classes granting a familiar for the purpose of determining the benefits. |

## `daredevil` vs `body-control` (1)

Mismatching archive file: `daredevil.txt` — Canonical archive file: `body-control.txt`

### Push Through (`push-through`)

- **Pages:** `daredevil` (`daredevil.txt`, L66) vs `body-control` (`body-control.txt`, L151, exact)
- **Token match:** recall `0.1563`, precision `0.0735` (32 vs 68 words)
- **Changed numbers/dice/levels:** `-1`, `+one`
- **On mismatching page only (missing from canonical):** `daredevil`, `enter an adrenaline rush while fatigued`, `exhausted but doing so makes them exhausted if already`
- **On canonical page only (missing from mismatching):** `whenever you attempt to endure a condition and are still ...`, `condition for as long as you maintain the meditate approach ...`, `still prevent you from taking certain actions`

| `daredevil` (L66) | `body-control` (L151, exact) |
|---|---|
| … The daredevil can enter an adrenaline rush while fatigued or exhausted, but doing so makes them exhausted (if already fatigued) or unconscious for 1 minute (if already exhausted) after the adrenaline rush. | … Whenever you attempt to endure a condition and are still affected by it, you can ignore any numerical penalties associated with the condition for as long as you maintain the meditate approach (although they can still prevent you from taking certain actions or activating abilities like fatigued preventing a barbarian's rage). … |

## `dual-sphere-feats` vs `fate` (1)

Mismatching archive file: `dual-sphere-feats.txt` — Canonical archive file: `fate.txt`

### Sanctified Vigilance (`sanctified-vigilance`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L278) vs `fate` (`fate.txt`, L833, exact)
- **Token match:** recall `0.9318`, precision `0.9762` (44 vs 42 words)
- **Changed numbers/dice/levels:** `-one`
- **On mismatching page only (missing from canonical):** `at least one`
- **On canonical page only (missing from mismatching):** `any`

| `dual-sphere-feats` (L278) | `fate` (L833, exact) |
|---|---|
| ++++ Sanctified Vigilance (Dual Sphere)<br>**Prerequisites:** Fate sphere, War sphere, at least one (rally) talent.<br>**Benefit:** You may use rallies on allies within the area of your consecrations even if you do not share a mandate with them and they are not within range of one of your totems. | ++++ Sanctified Vigilance (Dual Sphere)<br>**Prerequisites:** Fate sphere, War sphere (any (rally) talent).<br>**Benefit:** You may use rallies on allies within the area of your consecrations even if you do not share a mandate with them and they are not within range of one of your totems. |

## `dual-sphere-feats` vs `light` (1)

Mismatching archive file: `dual-sphere-feats.txt` — Canonical archive file: `light.txt`

### Beam Propulsion (`beam-propulsion`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L51) vs `light` (`light.txt`, L416, exact)
- **Token match:** recall `0.75`, precision `0.8298` (104 vs 94 words)
- **Changed numbers/dice/levels:** `-one`
- **On mismatching page only (missing from canonical):** `may`, `concentration on`, `your`
- **On canonical page only (missing from mismatching):** `if using area glow`, `can lift multiple objects if you`, `possess divided mind you may`

| `dual-sphere-feats` (L51) | `light` (L416, exact) |
|---|---|
| … You may also concentrate to maintain concentration on the bright light of your glow and your telekinesis with a single action, though this increases the action needed to maintain concentration by one step (usually from a standard action to a full-round action). | … If using Area Glow, you can lift multiple objects if you also possess Divided Mind.<br>You may concentrate to maintain the bright light of this glow and your telekinesis with a single action. |

## `dual-sphere-feats` vs `nature-2` (1)

Mismatching archive file: `dual-sphere-feats.txt` — Canonical archive file: `nature-2.txt`

### Luminous Flame (`luminous-flame`)

- **Pages:** `dual-sphere-feats` (`dual-sphere-feats.txt`, L227) vs `nature-2` (`nature-2.txt`, L240, exact)
- **Token match:** recall `0.8889`, precision `0.8511` (45 vs 47 words)
- **On mismatching page only (missing from canonical):** `geomancing`, `in addition`, `any`
- **On canonical page only (missing from mismatching):** `package`, `or affect fire`, `this`

| `dual-sphere-feats` (L227) | `nature-2` (L240, exact) |
|---|---|
| ++++ Luminous Flame (Dual Sphere) [Apoc]<br>**Prerequisites:** Light sphere, Nature sphere (fire geomancing).<br>**Benefit:** Whenever you use the create fire geomancing ability, you may also cause the fire to glow. In addition, you may maintain concentration of any fire geomancy and the bright light of the glow with a single action. | ++++ Luminous Flame (Dual Sphere)<br>**Prerequisites:** Light sphere, Nature sphere ((fire) package).<br>**Benefit:** Whenever you use the Create Fire or Affect Fire geomancing ability, you may also cause the fire to glow. You may maintain concentration of this (fire) geomancing ability and the bright light of the glow with a single action. |

## `elementalist` vs `mythic-spheres-3` (1)

Mismatching archive file: `elementalist.txt` — Canonical archive file: `mythic-spheres-3.txt`

### Sphere Focus (`sphere-focus`)

- **Pages:** `elementalist` (`elementalist.txt`, L172) vs `mythic-spheres-3` (`mythic-spheres-3.txt`, L237, exact)
- **Token match:** recall `0.5957`, precision `0.3457` (47 vs 81 words)
- **Changed numbers/dice/levels:** `+once`, `+first`
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `prerequisite casting class feature benefit`, `a`, `bonus`
- **On canonical page only (missing from mismatching):** `have sphere focus in you`, `an additional`, `this stacks with all other increases to saving throw dcs`

| `elementalist` (L172) | `mythic-spheres-3` (L237, exact) |
|---|---|
| ++++ Sphere Focus<br>**Prerequisite:** Casting class feature.<br>**Benefit:** Choose a sphere.<br>You gain a +1 bonus to saving throw DCs for all abilities from that sphere.<br>You may take this feat multiple times.<br>The effects do not stack.<br>Each time it is gained, apply this benefit to a different sphere. | ++++ Sphere Focus (Mythic)<br>Choose a sphere you have Sphere Focus in.<br>You gain an additional +1 to saving throw DCs for all abilities from that sphere; this stacks with all other increases to saving throw DCs.<br>You may take this mythic feat more than once; each time you do, apply its effects to a different sphere you have Sphere Focus in. … |

## `eliciter` vs `mythic-spheres-3` (1)

Mismatching archive file: `eliciter.txt` — Canonical archive file: `mythic-spheres-3.txt`

### Sphere Focus (`sphere-focus`)

- **Pages:** `eliciter` (`eliciter.txt`, L353) vs `mythic-spheres-3` (`mythic-spheres-3.txt`, L237, exact)
- **Token match:** recall `0.5957`, precision `0.3457` (47 vs 81 words)
- **Changed numbers/dice/levels:** `+once`, `+first`
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `prerequisite casting class feature benefit`, `a`, `bonus`
- **On canonical page only (missing from mismatching):** `have sphere focus in you`, `an additional`, `this stacks with all other increases to saving throw dcs`

| `eliciter` (L353) | `mythic-spheres-3` (L237, exact) |
|---|---|
| ++++ Sphere Focus<br>**Prerequisite:** Casting class feature.<br>**Benefit:** Choose a sphere.<br>You gain a +1 bonus to saving throw DCs for all abilities from that sphere.<br>You may take this feat multiple times.<br>The effects do not stack.<br>Each time it is gained, apply this benefit to a different sphere. | ++++ Sphere Focus (Mythic)<br>Choose a sphere you have Sphere Focus in.<br>You gain an additional +1 to saving throw DCs for all abilities from that sphere; this stacks with all other increases to saving throw DCs.<br>You may take this mythic feat more than once; each time you do, apply its effects to a different sphere you have Sphere Focus in. … |

## `eliciter` vs `sphere-focused-feats` (1)

Mismatching archive file: `eliciter.txt` — Canonical archive file: `sphere-focused-feats.txt`

### Dynopathy (`dynopathy`)

- **Pages:** `eliciter` (`eliciter.txt`, L302) vs `sphere-focused-feats` (`sphere-focused-feats.txt`, L887, exact)
- **Token match:** recall `0.9783`, precision `0.9375` (46 vs 48 words)
- **Changed numbers/dice/levels:** `+5th`, `-5th`
- **On mismatching page only (missing from canonical):** `5th`
- **On canonical page only (missing from mismatching):** `5th`, `or higher`

| `eliciter` (L302) | `sphere-focused-feats` (L887, exact) |
|---|---|
| ++++ Dynopathy<br>**Prerequisites:** Mind sphere, emotion class feature, caster level 5th.<br>**Benefit:** You may fuel raw magical energy from your spell pool and into your emotion class feature. You may spend a spell point instead of a daily use of an emotion for emotions with limited daily uses. | ++++ Dynopathy<br>**Prerequisites:** Mind sphere, emotion class feature, 5th caster level or higher.<br>**Benefit:** You may fuel raw magical energy from your spell pool and into your emotion class feature. You may spend a spell point instead of a daily use of an emotion for emotions with limited daily uses. |

## `equipment` vs `weather` (1)

Mismatching archive file: `equipment.txt` — Canonical archive file: `weather.txt`

### Lightning Rod (`lightning-rod`)

- **Pages:** `equipment` (`equipment.txt`, L20) vs `weather` (`weather.txt`, L349, exact)
- **Token match:** recall `0.1158`, precision `0.1222` (95 vs 90 words)
- **Changed numbers/dice/levels:** `-50`, `-2`, `+4`, `-25`, `60 -> 2d4`, `++1d4` (+1 more)
- **Changed negations:** `-not`, `-instead`, `-no`
- **On mismatching page only (missing from canonical):** `price 50 gp weight 2 lb`, `lightning rod protects a permanent structure anchored to the ground ...`, `any lightning bolts whether from natural`
- **On canonical page only (missing from mismatching):** `when`, `creature bearing your mantle is in an area of wind`, `precipitation of severity level 4`

| `equipment` (L20) | `weather` (L349, exact) |
|---|---|
| ++++ Lightning Rod<br>**Price** 50 gp; **Weight** 2 lb.<br>A lightning rod protects a permanent structure anchored to the ground from lightning. … | ++++ Lightning Rod (mantle, storm) … |

## `fate` vs `conjuration` (1)

Mismatching archive file: `fate.txt` — Canonical archive file: `conjuration.txt`

### Heroic Companion (`heroic-companion`)

- **Pages:** `fate` (`fate.txt`, L968) vs `conjuration` (`conjuration.txt`, L858, exact)
- **Token match:** recall `0.5897`, precision `0.7188` (39 vs 32 words)
- **On mismatching page only (missing from canonical):** `prerequisites class feature that functions as the druids`, `ability a`, `an eidolon`
- **On canonical page only (missing from mismatching):** `prerequisite beastmastery sphere conjuration sphere`, `eidolon`, `animal`

| `fate` (L968) | `conjuration` (L858, exact) |
|---|---|
| ++++ Heroic Companion (Luck)<br>**Prerequisites:** Class feature that functions as the druid’s animal companion ability, a familiar, an eidolon, or the Conjuration sphere.<br>**Benefit:** Your companion creatures, familiar, eidolon, and Conjuration companions can spend your hero points as if they were their own. | ++++ Heroic Companion<br>**Prerequisite:** Beastmastery sphere, Conjuration sphere, animal companion, familiar, or eidolon.<br>**Benefit:** Your animal companion, animal allies, familiar, eidolon, and Conjuration companions can spend your hero points as if they were their own. |

## `fey-adept` vs `mythic-spheres-3` (1)

Mismatching archive file: `fey-adept.txt` — Canonical archive file: `mythic-spheres-3.txt`

### Sphere Focus (`sphere-focus`)

- **Pages:** `fey-adept` (`fey-adept.txt`, L380) vs `mythic-spheres-3` (`mythic-spheres-3.txt`, L237, exact)
- **Token match:** recall `0.5957`, precision `0.3457` (47 vs 81 words)
- **Changed numbers/dice/levels:** `+once`, `+first`
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `prerequisite casting class feature benefit`, `a`, `bonus`
- **On canonical page only (missing from mismatching):** `have sphere focus in you`, `an additional`, `this stacks with all other increases to saving throw dcs`

| `fey-adept` (L380) | `mythic-spheres-3` (L237, exact) |
|---|---|
| ++++ Sphere Focus<br>**Prerequisite:** Casting class feature.<br>**Benefit:** Choose a sphere.<br>You gain a +1 bonus to saving throw DCs for all abilities from that sphere.<br>You may take this feat multiple times.<br>The effects do not stack.<br>Each time it is gained, apply this benefit to a different sphere. | ++++ Sphere Focus (Mythic)<br>Choose a sphere you have Sphere Focus in.<br>You gain an additional +1 to saving throw DCs for all abilities from that sphere; this stacks with all other increases to saving throw DCs.<br>You may take this mythic feat more than once; each time you do, apply its effects to a different sphere you have Sphere Focus in. … |

## `fey-adept` vs `sphere-focused-feats` (1)

Mismatching archive file: `fey-adept.txt` — Canonical archive file: `sphere-focused-feats.txt`

### Shrouding Aegis (`shrouding-aegis`)

- **Pages:** `fey-adept` (`fey-adept.txt`, L371) vs `sphere-focused-feats` (`sphere-focused-feats.txt`, L1025, exact)
- **Token match:** recall `0.9442`, precision `0.9637` (197 vs 193 words)
- **On mismatching page only (missing from canonical):** `shadowstuff`, `shrouding aegis`, `attempt`
- **On canonical page only (missing from mismatching):** `shadow stuff`, `shroud`, `make`

| `fey-adept` (L371) | `sphere-focused-feats` (L1025, exact) |
|---|---|
| ++++ Shrouding Aegis<br>**Prerequisites:** Protection sphere, shadowstuff class feature.<br>**Benefit:** You may spend a point of shadowstuff to create a shrouding aegis.<br>A shrouding aegis protects its bearer through the use of illusion by either obscuring their image, making them appear in a slightly different location, or disguising their movements. … | ++++ Shrouding Aegis [Abj.<br>HB]<br>**Prerequisites:** Protection sphere, shadowstuff class feature.<br>**Benefit:** You may spend a point of shadow stuff to create a shrouding aegis.<br>A shrouding aegis protects its bearer through the use of illusion by either obscuring their image, making them appear in a slightly different location, or disguising their movements. … |

## `general-feats` vs `drawback-feats` (1)

Mismatching archive file: `general-feats.txt` — Canonical archive file: `drawback-feats.txt`

### Inspired Learning, Improved (`inspired-learning-improved`)

- **Pages:** `general-feats` (`general-feats.txt`, L374) vs `drawback-feats` (`drawback-feats.txt`, L317, exact)
- **Token match:** recall `0.95`, precision `0.987` (80 vs 77 words)
- **Changed numbers/dice/levels:** `+once`
- **On mismatching page only (missing from canonical):** `at`, `an additional time`
- **On canonical page only (missing from mismatching):** `once`

| `general-feats` (L374) | `drawback-feats` (L317, exact) |
|---|---|
| … The maximum number of talents you may have at a time from Inspired Learning increases by 1.<br>**Special:** You may select this feat an additional time for every 7 points of MSB you possess.<br>Its effects stack.<br>If you possess the Unreliable Training drawback, you may select this feat as a drawback feat.<br>^^**Source:** Baron’s Glorious Arena^^ | … The maximum number of talents you may have a time from Inspired Learning increases by 1.<br>**Special:** You may select this feat once for every 7 points of MSB you possess.<br>Its effects stack.<br>If you possess the Unreliable Training drawback, you may select this feat as a drawback feat.<br>^^**Source:** Baron’s Glorious Arena^^ |

## `general-feats` vs `mythic-spheres-3` (1)

Mismatching archive file: `general-feats.txt` — Canonical archive file: `mythic-spheres-3.txt`

### Oneiric Assault (`oneiric-assault`)

- **Pages:** `general-feats` (`general-feats.txt`, L431) vs `mythic-spheres-3` (`mythic-spheres-3.txt`, L209, exact)
- **Token match:** recall `0.0116`, precision `0.0563` (344 vs 71 words)
- **Changed numbers/dice/levels:** `-10th`, `two -> 10th`, `-2`, `-24`, `-once`, `-1`
- **Changed negations:** `neither -> no`, `-cannot`
- **On mismatching page only (missing from canonical):** `prerequisites dreamspace caster level 10th benefit when you are in ...`, `and separating the two dreamscapes if they are merged the ...`
- **On canonical page only (missing from mismatching):** `prerequisite dreamspace oneiric assault caster level 10th when you leave ...`

| `general-feats` (L431) | `mythic-spheres-3` (L209, exact) |
|---|---|
| +++ Oneiric Assault [Alienist HB]<br>**Prerequisites:** Dreamspace, caster level 10th.<br>**Benefit:** When you are in the dreamscape of another creature, you may target that creature’s real body with a single magic sphere effect as if you were adjacent to the creature. … | ++++ Oneiric Assault (Mythic) [Alienist HB]<br>**Prerequisite:** Dreamspace, Oneiric Assault, caster level 10th.<br>When you leave a dream as a result of using Oneiric Assault, you may move to another dreamscape whose location you know rather than returning to your own dreamscape. … |

## `hedgewitch` vs `mythic-spheres-3` (1)

Mismatching archive file: `hedgewitch.txt` — Canonical archive file: `mythic-spheres-3.txt`

### Sphere Focus (`sphere-focus`)

- **Pages:** `hedgewitch` (`hedgewitch.txt`, L871) vs `mythic-spheres-3` (`mythic-spheres-3.txt`, L237, exact)
- **Token match:** recall `0.5957`, precision `0.3457` (47 vs 81 words)
- **Changed numbers/dice/levels:** `+once`, `+first`
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `prerequisite casting class feature benefit`, `a`, `bonus`
- **On canonical page only (missing from mismatching):** `have sphere focus in you`, `an additional`, `this stacks with all other increases to saving throw dcs`

| `hedgewitch` (L871) | `mythic-spheres-3` (L237, exact) |
|---|---|
| ++++ Sphere Focus<br>**Prerequisite:** Casting class feature.<br>**Benefit:** Choose a sphere.<br>You gain a +1 bonus to saving throw DCs for all abilities from that sphere.<br>You may take this feat multiple times.<br>The effects do not stack.<br>Each time it is gained, apply this benefit to a different sphere. | ++++ Sphere Focus (Mythic)<br>Choose a sphere you have Sphere Focus in.<br>You gain an additional +1 to saving throw DCs for all abilities from that sphere; this stacks with all other increases to saving throw DCs.<br>You may take this mythic feat more than once; each time you do, apply its effects to a different sphere you have Sphere Focus in. … |

## `mageknight` vs `mythic-spheres-3` (1)

Mismatching archive file: `mageknight.txt` — Canonical archive file: `mythic-spheres-3.txt`

### Sphere Focus (`sphere-focus`)

- **Pages:** `mageknight` (`mageknight.txt`, L347) vs `mythic-spheres-3` (`mythic-spheres-3.txt`, L237, exact)
- **Token match:** recall `0.5957`, precision `0.3457` (47 vs 81 words)
- **Changed numbers/dice/levels:** `+once`, `+first`
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `prerequisite casting class feature benefit`, `a`, `bonus`
- **On canonical page only (missing from mismatching):** `have sphere focus in you`, `an additional`, `this stacks with all other increases to saving throw dcs`

| `mageknight` (L347) | `mythic-spheres-3` (L237, exact) |
|---|---|
| ++++ Sphere Focus [Core]<br>**Prerequisite:** Casting class feature.<br>**Benefit:** Choose a sphere.<br>You gain a +1 bonus to saving throw DCs for all abilities from that sphere.<br>You may take this feat multiple times.<br>The effects do not stack. each time it is gained, apply this benefit to a different sphere. | ++++ Sphere Focus (Mythic)<br>Choose a sphere you have Sphere Focus in.<br>You gain an additional +1 to saving throw DCs for all abilities from that sphere; this stacks with all other increases to saving throw DCs.<br>You may take this mythic feat more than once; each time you do, apply its effects to a different sphere you have Sphere Focus in. … |

## `magical-items` vs `casting-traditions` (1)

Mismatching archive file: `magical-items.txt` — Canonical archive file: `casting-traditions.txt`

### Area-Bound (`area-bound`)

- **Pages:** `magical-items` (`magical-items.txt`, L566) vs `casting-traditions` (`casting-traditions.txt`, L94, exact)
- **Token match:** recall `0.1297`, precision `0.31` (239 vs 100 words)
- **Changed numbers/dice/levels:** `-1`, `5 -> 20`, `+1`, `+2`, `-once`, `-24` (+2 more)
- **Changed negations:** `-only`, `-without`, `+no`
- **On mismatching page only (missing from canonical):** `area bound items`, `attuned`, `leyline intersection or`
- **On canonical page only (missing from mismatching):** `you`, `mystically bonded`, `notable`

| `magical-items` (L566) | `casting-traditions` (L94, exact) |
|---|---|
| … Area-Bound items are attuned to a single location, such as a cave, leyline intersection, or magical tower.<br>The item only functions when within 1 mile per caster level of that spot, though creators may choose to lower this maximum distance when crafting the item. … | … You are mystically bonded to a single notable location such as a cave, large tree, spring, a magical laboratory or prominent stone formation and draw your magic from it.<br>You must remain within a number of miles equal to your MSB to use your magic normally.<br>Using magic outside this area requires you to attempt a concentration check (DC 20 + 1/2 the caster level) to produce the desired effect. … |

## `magical-items` vs `item-creation-feats` (1)

Mismatching archive file: `magical-items.txt` — Canonical archive file: `item-creation-feats.txt`

### Capture Spell (replaces Scribe Scroll) (`capture-spell`)

- **Pages:** `magical-items` (`magical-items.txt`, L929) vs `item-creation-feats` (`item-creation-feats.txt`, L30, exact)
- **Token match:** recall `0.604`, precision `1` (149 vs 90 words)
- **Changed numbers/dice/levels:** `-10`
- **On mismatching page only (missing from canonical):** `wiki note if activating a scroll through the use magic ...`

| `magical-items` (L929) | `item-creation-feats` (L30, exact) |
|---|---|
| +++ Capture Spell (replaces Scribe Scroll)<br>**Prerequisites:** Caster level 1st.<br>**Benefits:** A character who possesses this feat can create scrolls.<br>In addition to ritual scrolls (which function the same as scrolls from the core Pathfinder Roleplaying Game), they can create scrolls using the talent-based item creation system. … | +++ Capture Spell (replaces Scribe Scroll) (Item Creation)<br>**Prerequisites:** Caster level 1st.<br>**Benefits:** A character who possesses this feat can create scrolls.<br>In addition to ritual scrolls (which function the same as scrolls from the core Pathfinder Roleplaying Game), they can create scrolls using the talent-based item creation system. … |

## `marvelous-items-2` vs `compounds` (1)

Mismatching archive file: `marvelous-items-2.txt` — Canonical archive file: `compounds.txt`

### Seed Of Life (`seed-of-life`)

- **Pages:** `marvelous-items-2` (`marvelous-items-2.txt`, L1010) vs `compounds` (`compounds.txt`, L1186, exact)
- **Token match:** recall `0.2423`, precision `0.2386` (194 vs 197 words)
- **Changed numbers/dice/levels:** `28000 -> 5000`, `+0`, `-10`, `-once`, `+24`, `+1` (+2 more)
- **Changed negations:** `+no`, `+only`, `-except`, `+cannot`
- **On mismatching page only (missing from canonical):** `nature`, `28000`, `10 lb`
- **On canonical page only (missing from mismatching):** `life`, `5000`, `0`

| `marvelous-items-2` (L1010) | `compounds` (L1186, exact) |
|---|---|
| … **Aura** moderate Nature; **CL** 10th<br>**Slot** none; **Price** 28,000 gp; **Weight** 1/10 lb.<br>This tiny seed contains a truly enormous amount of natural energies.<br>Once a day, as a standard action, a creature can place a seed of life within a sufficiently-large area of natural elements and create an elemental from it.<br>This functions as the Nature sphere Zoetic Geomancy advanced talent. … | … **Aura** moderate Life; **CL** 10th<br>**Slot** none; **Price** 5,000 gp; **Weight** 0.1 lbs.<br>**Description**<br>This seed (harvested from a dryad’s tree) is attuned to the forces of life, and if carefully prepared and planted inside the heart of a creature that died within 24 hours, can even return them to life. … |

## `nature-2` vs `general-feats` (1)

Mismatching archive file: `nature-2.txt` — Canonical archive file: `general-feats.txt`

### Mage of Spore and Fungus [DRS] (`mage-of-spore-and-fungus`)

- **Pages:** `nature-2` (`nature-2.txt`, L259) vs `general-feats` (`general-feats.txt`, L410, exact)
- **Token match:** recall `0`, precision `0` (7 vs 469 words)
- **Changed numbers/dice/levels:** `+1`, `+0`, `+second`, `+3`, `++1`, `+1d6` (+2 more)
- **Changed negations:** `+instead`, `+no`
- **On mismatching page only (missing from canonical):** `see general feats for the full feat`
- **On canonical page only (missing from mismatching):** `prerequisites nature sphere plant package plant mastery benefit you can ...`

| `nature-2` (L259) | `general-feats` (L410, exact) |
|---|---|
| … See [http://spheresofpower.wikidot.com/general-feats#toc45 General Feats] for the full feat . | … **Prerequisites:** Nature sphere ((plant) package), Plant Mastery.<br>**Benefit:** You can use fungi and dead plant life instead of the normal requirements for your plant package abilities.<br>Additionally, you gain the following additions or improvements to the corresponding Nature sphere abilities and talents. … |

## `old-divination` vs `divination` (1)

Mismatching archive file: `old-divination.txt` — Canonical archive file: `divination.txt`

### Logos (`logos`)

- **Pages:** `old-divination` (`old-divination.txt`, L389) vs `divination` (`divination.txt`, L449, exact)
- **Token match:** recall `1`, precision `0.514` (55 vs 107 words)
- **On canonical page only (missing from mismatching):** `while this sense is active you may understand languages even ...`

| `old-divination` (L389) | `divination` (L449, exact) |
|---|---|
| … You do not learn the creature’s language, but instead every creature hears you speak in whatever language is most comfortable for it. | … You do not learn the creature’s language, but instead every creature hears you speak in whatever language is most comfortable for it.<br>While this sense is active, you may understand languages even if you lack the senses to normally interpret them. … |

## `open-hand` vs `using-spheres-of-might` (1)

Mismatching archive file: `open-hand.txt` — Canonical archive file: `using-spheres-of-might.txt`

### Unarmed Combatants (`unarmed-combatants`)

- **Pages:** `open-hand` (`open-hand.txt`, L31) vs `using-spheres-of-might` (`using-spheres-of-might.txt`, L285, exact)
- **Token match:** recall `1`, precision `0.6797` (104 vs 153 words)
- **Changed numbers/dice/levels:** `+1`, `+3`, `+1d3`, `+1d4`, `+1d6`, `+4` (+2 more)
- **On canonical page only (missing from mismatching):** `table practitioner unarmed damage level damage small practitioner damage medium ...`

| `open-hand` (L31) | `using-spheres-of-might` (L285, exact) |
|---|---|
| … In addition, any practitioner with at least 1 talent in an unarmed sphere gains the benefits of the Improved Unarmed Strike feat. | … In addition, any practitioner with at least 1 talent in an unarmed sphere gains the benefits of the Improved Unarmed Strike feat.<br>++++ Table: Practitioner Unarmed Damage<br>\|\|~ Level \|\|~ Damage (Small Practitioner) \|\|~ Damage (Medium Practitioner) \|\|~ Damage (Large Practitioner) \|\|<br>\|\| 1-3 talents \|\| 1d3 \|\| 1d4 \|\| 1d6 \|\|<br>\|\| 4-7 talents \|\| 1d4 \|\| 1d6 \|\| 1d8 \|\|<br>\|\| 8-11 talents \|\| 1d6 \|\| 1d8 \|\| 2d6 \|\| … |

## `shifter` vs `mythic-spheres-3` (1)

Mismatching archive file: `shifter.txt` — Canonical archive file: `mythic-spheres-3.txt`

### Sphere Focus (`sphere-focus`)

- **Pages:** `shifter` (`shifter.txt`, L443) vs `mythic-spheres-3` (`mythic-spheres-3.txt`, L237, exact)
- **Token match:** recall `0.5957`, precision `0.3457` (47 vs 81 words)
- **Changed numbers/dice/levels:** `+once`, `+first`
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `prerequisite casting class feature benefit`, `a`, `bonus`
- **On canonical page only (missing from mismatching):** `have sphere focus in you`, `an additional`, `this stacks with all other increases to saving throw dcs`

| `shifter` (L443) | `mythic-spheres-3` (L237, exact) |
|---|---|
| ++++ Sphere Focus<br>**Prerequisite:** Casting class feature.<br>**Benefit:** Choose a sphere.<br>You gain a +1 bonus to saving throw DCs for all abilities from that sphere.<br>You may take this feat multiple times.<br>The effects do not stack.<br>Each time it is gained, apply this benefit to a different sphere. | ++++ Sphere Focus (Mythic)<br>Choose a sphere you have Sphere Focus in.<br>You gain an additional +1 to saving throw DCs for all abilities from that sphere; this stacks with all other increases to saving throw DCs.<br>You may take this mythic feat more than once; each time you do, apply its effects to a different sphere you have Sphere Focus in. … |

## `sphere-focused-feats` vs `conjuration` (1)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `conjuration.txt`

### Mind over Manners (`mind-over-manners`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L189) vs `conjuration` (`conjuration.txt`, L926, exact)
- **Token match:** recall `0.881`, precision `0.7708` (42 vs 48 words)
- **On mismatching page only (missing from canonical):** `summoning`, `outsiders`, `making`
- **On canonical page only (missing from mismatching):** `call planar creature`, `called creatures`, `attempting`

| `sphere-focused-feats` (L189) | `conjuration` (L926, exact) |
|---|---|
| ++++ Mind over Manners<br>**Prerequisites:** Conjuration sphere, Summoning.<br>**Benefit:** You may use your casting ability modifier in place of your Charisma modifier when determining the DCs for Charisma checks made by outsiders and for making opposed Charisma checks against outsiders when using the Summoning advanced talent.<br>[[# creation-feats]] | ++++ Mind Over Manners<br>**Prerequisites:** Conjuration sphere (Call Planar Creature).<br>**Benefit:** You may use your casting ability modifier in place of your Charisma modifier when determining the DCs for Charisma checks made by called creatures and for attempting opposed Charisma checks against called creatures when using the Call Planar Creature advanced talent. |

## `sphere-focused-feats` vs `drawback-feats` (1)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `drawback-feats.txt`

### Wild Casting (`wild-casting`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L74) vs `drawback-feats` (`drawback-feats.txt`, L762, exact)
- **Token match:** recall `0.8519`, precision `0.6571` (27 vs 35 words)
- **On mismatching page only (missing from canonical):** `prerequisites alteration sphere`, `drawbacks`
- **On canonical page only (missing from mismatching):** `prerequisite`, `casting drawback`, `drawback`

| `sphere-focused-feats` (L74) | `drawback-feats` (L762, exact) |
|---|---|
| ++++ Wild Casting<br>**Prerequisites:** Alteration sphere, Somatic or Verbal Casting drawbacks.<br>**Benefit:** You may supply somatic and verbal components even when in a form not normally able to do so.<br>[[# blood-feats]] | +++ Wild Casting (Drawback)<br>**Prerequisite:** Somatic Casting drawback or Verbal Casting drawback.<br>**Benefit:** You may supply somatic and verbal components even when in a form not normally able to do so, such as when subject to a polymorph effect. |

## `sphere-focused-feats` vs `illusion` (1)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `illusion.txt`

### Tactile Illusion (`tactile-illusion`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L716) vs `illusion` (`illusion.txt`, L615, exact)
- **Token match:** recall `0.972`, precision `0.9455` (107 vs 110 words)
- **Changed numbers/dice/levels:** `-twice`
- **On mismatching page only (missing from canonical):** `illusory touch twice`
- **On canonical page only (missing from mismatching):** `illusionary touch sensory touch x2`, `to`

| `sphere-focused-feats` (L716) | `illusion` (L615, exact) |
|---|---|
| ++++ Tactile Illusion<br>**Prerequisites:** Illusion Sphere, Telekinesis Sphere, Illusory Touch (twice), Finesse<br>**Benefit:** By weaving your illusions together with a hint of telekinetic force you can allow them to exert force more appropriate to their apparent nature. … | ++++ Tactile Illusion (Dual Sphere)<br>**Prerequisites:** Illusion sphere (Illusionary Touch (sensory, touch) x2), Telekinesis sphere (Finesse).<br>**Benefit:** By weaving your illusions together with a hint of telekinetic force you can allow them to exert force more appropriate to their apparent nature. … |

## `sphere-focused-feats` vs `mind` (1)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `mind.txt`

### Backdoor Control (`backdoor-control`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L867) vs `mind` (`mind.txt`, L689, exact)
- **Token match:** recall `1`, precision `0.8358` (56 vs 67 words)
- **On canonical page only (missing from mismatching):** `enhancement sphere`, `enhance mind sphere`, `successfully`

| `sphere-focused-feats` (L867) | `mind` (L689, exact) |
|---|---|
| ++++ Backdoor Control<br>**Prerequisites:** Bestow Intelligence, Expanded Charm<br>**Benefit:** Whenever you use a charm against a creature or object you used Bestow Intelligence on, requests you make that would normally be against their nature are instead treated as things they wouldn’t normally do.<br>This increased control extends to creatures you create through Bestow Life or Give Magic Life. | ++++ Backdoor Control (Dual Sphere)<br>**Prerequisites:** Enhancement sphere (Bestow Intelligence (enhance)), Mind sphere (Expanded Charm).<br>**Benefit:** Whenever you use a charm against a creature or object you successfully used Bestow Intelligence on, requests you make that would normally be against their nature are instead treated as things they would not normally do. … |

## `sphere-focused-feats` vs `telekinesis` (1)

Mismatching archive file: `sphere-focused-feats.txt` — Canonical archive file: `telekinesis.txt`

### Skillful Force (`skillful-force`)

- **Pages:** `sphere-focused-feats` (`sphere-focused-feats.txt`, L1070) vs `telekinesis` (`telekinesis.txt`, L486, exact)
- **Token match:** recall `0.8776`, precision `0.8269` (49 vs 52 words)
- **On mismatching page only (missing from canonical):** `in addition tools you mimic with`
- **On canonical page only (missing from mismatching):** `steal or`, `or steal`, `when using`

| `sphere-focused-feats` (L1070) | `telekinesis` (L486, exact) |
|---|---|
| ++++ Skillful Force<br>**Prerequisites:** Telekinesis Sphere, Finesse, Telekinetic Tools<br>**Benefit:** When using your telekinesis to perform skill checks as described in Finesse you do not suffer the normal -5 skill check penalty. In addition, tools you mimic with Telekinetic Tools are effectively masterwork and grant a +2 circumstance bonus on related checks.<br>[[# time-feats]] | ++++ Skillful Force<br>**Prerequisites:** Telekinesis sphere (Finesse, Steal, or Telekinetic Tools).<br>**Benefit:** When using your telekinesis to perform skill checks as described in Finesse or Steal, you do not suffer the normal -5 skill check penalty. When using Telekinetic Tools, your mimicked tools are effectively masterwork and grant a +2 circumstance bonus on related checks. |

## `squadron-feats` vs `war` (1)

Mismatching archive file: `squadron-feats.txt` — Canonical archive file: `war.txt`

### Squad Triangulation (`squad-triangulation`)

- **Pages:** `squadron-feats` (`squadron-feats.txt`, L181) vs `war` (`war.txt`, L823, exact)
- **Token match:** recall `0.7876`, precision `1` (113 vs 89 words)
- **Changed negations:** `-only`, `-not`
- **On mismatching page only (missing from canonical):** `authors note the ability to ignore line of sight and ...`

| `squadron-feats` (L181) | `war` (L823, exact) |
|---|---|
| … In addition, you are treated as having line of sight on all members of your squadron at all times but increase the action necessary to affect creatures you cannot directly see with your Squadron feat abilities by one step.<br>**Author's Note:** The ability to ignore line of sight and targeting restrictions only extends to other squadron feat abilities, and not to other abilities. | … In addition, you are treated as having line of sight on all members of your squadron at all times but increase the action necessary to affect creatures you cannot directly see with your Squadron feat abilities by one step. |

## `symbiat` vs `mythic-spheres-3` (1)

Mismatching archive file: `symbiat.txt` — Canonical archive file: `mythic-spheres-3.txt`

### Sphere Focus (`sphere-focus`)

- **Pages:** `symbiat` (`symbiat.txt`, L235) vs `mythic-spheres-3` (`mythic-spheres-3.txt`, L237, exact)
- **Token match:** recall `0.5957`, precision `0.3457` (47 vs 81 words)
- **Changed numbers/dice/levels:** `+once`, `+first`
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `prerequisite casting class feature benefit`, `a`, `bonus`
- **On canonical page only (missing from mismatching):** `have sphere focus in you`, `an additional`, `this stacks with all other increases to saving throw dcs`

| `symbiat` (L235) | `mythic-spheres-3` (L237, exact) |
|---|---|
| ++++ Sphere Focus<br>**Prerequisite:** Casting class feature.<br>**Benefit:** Choose a sphere.<br>You gain a +1 bonus to saving throw DCs for all abilities from that sphere.<br>You may take this feat multiple times.<br>The effects do not stack.<br>Each time it is gained, apply this benefit to a different sphere. | ++++ Sphere Focus (Mythic)<br>Choose a sphere you have Sphere Focus in.<br>You gain an additional +1 to saving throw DCs for all abilities from that sphere; this stacks with all other increases to saving throw DCs.<br>You may take this mythic feat more than once; each time you do, apply its effects to a different sphere you have Sphere Focus in. … |

## `symbiat` vs `sphere-focused-feats` (1)

Mismatching archive file: `symbiat.txt` — Canonical archive file: `sphere-focused-feats.txt`

### Psionic Vitality (`psionic-vitality`)

- **Pages:** `symbiat` (`symbiat.txt`, L230) vs `sphere-focused-feats` (`sphere-focused-feats.txt`, L768, exact)
- **Token match:** recall `0.6038`, precision `1` (53 vs 32 words)
- **Changed numbers/dice/levels:** `-1d6`
- **On mismatching page only (missing from canonical):** `you may expend additional rounds of your psionics to increase ...`

| `symbiat` (L230) | `sphere-focused-feats` (L768, exact) |
|---|---|
| ++++ Psionic Vitality<br>**Prerequisites:** Life sphere, psionics class feature.<br>**Benefit:** Whenever you expend a round of your psionics, you or an ally of your choice that is affected by your psionics regains 1d6 hit points. You may expend additional rounds of your psionics to increase the amount healed by 1d6 per round expended in this manner. | ++++ Psionic Vitality<br>**Prerequisites:** Life sphere, psionics class feature.<br>**Benefit:** Whenever you expend a round of your psionics, you or an ally of your choice that is affected by your psionics regains 1d6 hit points. |

## `teamwork-feats` vs `dark` (1)

Mismatching archive file: `teamwork-feats.txt` — Canonical archive file: `dark.txt`

### Twilight Adept (`twilight-adept`)

- **Pages:** `teamwork-feats` (`teamwork-feats.txt`, L27) vs `dark` (`dark.txt`, L570, exact)
- **Token match:** recall `0.9597`, precision `0.947` (149 vs 151 words)
- **Changed numbers/dice/levels:** `+second`, `+first`
- **On mismatching page only (missing from canonical):** `you or`, `light sphere`, `pass`
- **On canonical page only (missing from mismatching):** `sphere`, `or vice versa`, `second`

| `teamwork-feats` (L27) | `dark` (L570, exact) |
|---|---|
| … **Prerequisite:** Dark or Light sphere.<br>**Benefit:** Your Dark sphere talents or abilities continue to function in areas where you or someone else with the Twilight Adept feat cast a Light sphere talent or ability.<br>Your Light sphere talents or abilities continue to function in areas where you or you or someone else with the Twilight Adept feat cast a Dark sphere talent or ability. … | … **Prerequisite:** Dark sphere or Light sphere.<br>**Benefit:** Your Dark sphere talents or abilities continue to function in areas where you or someone else with the Twilight Adept feat cast a Light sphere talent or ability.<br>Your Light sphere talents or abilities continue to function in areas where you or someone else with the Twilight Adept feat cast a Dark sphere talent or ability. … |

## `teamwork-feats` vs `death` (1)

Mismatching archive file: `teamwork-feats.txt` — Canonical archive file: `death.txt`

### Cooperative Reanimate (`cooperative-reanimate`)

- **Pages:** `teamwork-feats` (`teamwork-feats.txt`, L14) vs `death` (`death.txt`, L705, exact)
- **Token match:** recall `0.9718`, precision `0.9452` (142 vs 146 words)
- **Changed negations:** `-instead`
- **On mismatching page only (missing from canonical):** `prerequisites`, `instead of yours`
- **On canonical page only (missing from mismatching):** `prerequisite`, `are considered under your allys control and`

| `teamwork-feats` (L14) | `death` (L705, exact) |
|---|---|
| … **Prerequisites:** Death sphere.<br>**Benefit:** You may give simple commands to undead under the control of an ally who also possesses this feat; if they receive conflicting orders, they act under their controller’s orders. … | … **Prerequisite:** Death sphere.<br>**Benefit:** You may give simple commands to undead under the control of an ally who also possesses this feat; if they receive conflicting orders, they act under their controller’s orders. … |

## `teamwork-feats` vs `weather` (1)

Mismatching archive file: `teamwork-feats.txt` — Canonical archive file: `weather.txt`

### Cumulative Nimbus (`cumulative-nimbus`)

- **Pages:** `teamwork-feats` (`teamwork-feats.txt`, L21) vs `weather` (`weather.txt`, L669, exact)
- **Token match:** recall `0.9032`, precision `0.918` (62 vs 61 words)
- **Changed numbers/dice/levels:** `-one`, `5 -> +5`
- **On mismatching page only (missing from canonical):** `at least one`, `5 or higher`
- **On canonical page only (missing from mismatching):** `weather sphere any`, `talent`, `+5`

| `teamwork-feats` (L21) | `weather` (L669, exact) |
|---|---|
| … **Prerequisites:** At least one (shroud), magic skill bonus 5 or higher.<br>**Benefit:** When a creature is under the effect of shrouds produced by multiple casters with this feat, any saving throws against one of these shrouds is made against the highest DC of any such shroud.<br>Shrouds produced by casters without this feat are unaffected and other shrouds cannot use their DC. | … **Prerequisites:** Weather sphere (any (shroud) talent), magic skill bonus +5.<br>**Benefit:** When a creature is under the effect of shrouds produced by multiple casters with this feat, any saving throws against one of these shrouds is made against the highest DC of any such shroud.<br>Shrouds produced by casters without this feat are unaffected and other shrouds cannot use their DC. |

## `techniques` vs `combat-feats` (1)

Mismatching archive file: `techniques.txt` — Canonical archive file: `combat-feats.txt`

### Technique Crafting (`technique-crafting`)

- **Pages:** `techniques` (`techniques.txt`, L466) vs `combat-feats` (`combat-feats.txt`, L508, exact)
- **Token match:** recall `0.6389`, precision `1` (36 vs 23 words)
- **On mismatching page only (missing from canonical):** `special this feat may be selected in place of an ...`

| `techniques` (L466) | `combat-feats` (L508, exact) |
|---|---|
| ++++ Technique Crafting (Combat)<br>You have learned how to create elaborate and unique actions.<br>**Benefit:** You gain the ability to create techniques, as per the technique rules.<br>**Special:** This feat may be selected in place of an item creation feat. | +++ Technique Crafting (Combat) [S&P]<br>You have learned how to create elaborate and unique actions.<br>**Benefit:** You gain the ability to create techniques, as per the technique rules. |

## `technomancy` vs `casting-traditions-2` (1)

Mismatching archive file: `technomancy.txt` — Canonical archive file: `casting-traditions-2.txt`

### Qlippoth Psionics (`qlippoth-psionics`)

- **Pages:** `technomancy` (`technomancy.txt`, L966) vs `casting-traditions-2` (`casting-traditions-2.txt`, L451, equivalent)
- **Token match:** recall `0`, precision `0` (8 vs 32 words)
- **On mismatching page only (missing from canonical):** `drawbacks magical signs incompatible energies boons techno miraculous`
- **On canonical page only (missing from mismatching):** `the psionic power of the qlippoth and their progeny relies ...`

| `technomancy` (L966) | `casting-traditions-2` (L451, equivalent) |
|---|---|
| … * **Drawbacks:** Magical Signs, Incompatible Energies<br>* **Boons:** Techno-Miraculous | … ^^**Source:** Arcforge Players Compendium^^<br>The psionic power of the Qlippoth and their progeny relies heavily upon technological influences that are prone to momentarily distorting the surrounding environment.<br>These powers often demand great concentration to properly enunciate<br>**Casting Ability Modifier:** Charisma, Intelligence, or Wisdom … |

## `thaumaturge` vs `mythic-spheres-3` (1)

Mismatching archive file: `thaumaturge.txt` — Canonical archive file: `mythic-spheres-3.txt`

### Sphere Focus (`sphere-focus`)

- **Pages:** `thaumaturge` (`thaumaturge.txt`, L256) vs `mythic-spheres-3` (`mythic-spheres-3.txt`, L237, exact)
- **Token match:** recall `0.5957`, precision `0.3457` (47 vs 81 words)
- **Changed numbers/dice/levels:** `+once`, `+first`
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `prerequisite casting class feature benefit`, `a`, `bonus`
- **On canonical page only (missing from mismatching):** `have sphere focus in you`, `an additional`, `this stacks with all other increases to saving throw dcs`

| `thaumaturge` (L256) | `mythic-spheres-3` (L237, exact) |
|---|---|
| ++++ Sphere Focus<br>**Prerequisite:** Casting class feature.<br>**Benefit:** Choose a sphere.<br>You gain a +1 bonus to saving throw DCs for all abilities from that sphere.<br>You may take this feat multiple times.<br>The effects do not stack.<br>Each time it is gained, apply this benefit to a different sphere. | ++++ Sphere Focus (Mythic)<br>Choose a sphere you have Sphere Focus in.<br>You gain an additional +1 to saving throw DCs for all abilities from that sphere; this stacks with all other increases to saving throw DCs.<br>You may take this mythic feat more than once; each time you do, apply its effects to a different sphere you have Sphere Focus in. … |

## `thaumaturge` vs `sphere-focused-feats` (1)

Mismatching archive file: `thaumaturge.txt` — Canonical archive file: `sphere-focused-feats.txt`

### Totem Of The Deepest Curse (`totem-of-the-deepest-curse`)

- **Pages:** `thaumaturge` (`thaumaturge.txt`, L271) vs `sphere-focused-feats` (`sphere-focused-feats.txt`, L1166, exact)
- **Token match:** recall `0.9623`, precision `0.85` (53 vs 60 words)
- **Changed numbers/dice/levels:** `-2`
- **On mismatching page only (missing from canonical):** `2`, `points`
- **On canonical page only (missing from mismatching):** `a`, `point`, `must make a will save or they`

| `thaumaturge` (L271) | `sphere-focused-feats` (L1166, exact) |
|---|---|
| ++++ Totem Of The Deepest Curse<br>**Prerequisites:** War sphere, forbidden lore class feature.<br>**Benefit:** You must spend 2 spell points to create a totem of the deepest curse. The area of this totem is desecrated with the aberrations you commune with. Enemies within this totem suffer the effects you currently suffer from due to any backlash you have accumulated. | ++++ Totem of the Deepest Curse<br>**Prerequisites:** War sphere, forbidden lore class feature.<br>**Benefit:** You must spend a spell point to create a totem of the deepest curse. The area of this totem is desecrated with the aberrations you commune with. Enemies within this totem must make a Will save or they suffer the effects you currently suffer from due to any backlash you have accumulated. |

## `withering-witch` vs `death` (1)

Mismatching archive file: `withering-witch.txt` — Canonical archive file: `death.txt`

### Hunger (`hunger`)

- **Pages:** `withering-witch` (`withering-witch.txt`, L40) vs `death` (`death.txt`, L301, exact)
- **Token match:** recall `0.1575`, precision `0.1739` (127 vs 115 words)
- **Changed numbers/dice/levels:** `half -> 1d8`, `-0`, `-5`, `2 -> first`, `-11th`, `-+1` (+1 more)
- **Changed negations:** `+cannot`, `+not`, `+no`, `+only`
- **On mismatching page only (missing from canonical):** `the withering witch`, `corrupt`, `sphere ability or hex`
- **On canonical page only (missing from mismatching):** `you`, `spend`, `spell point to make a ghost strike`

| `withering-witch` (L40) | `death` (L301, exact) |
|---|---|
| * **Hunger:** The withering witch may corrupt a sphere ability or hex that persists over an area, such as a darkness of the Dark sphere or a totem of the War sphere.<br>The result is that the zone has a small amount of intelligence - just enough so that it can feel hunger. … | ++++ Hunger (ghost strike)<br>You may spend a spell point to make a ghost strike that saps a creature of its energy (Will negates).<br>On a failed save, the subject is fatigued and takes nonlethal damage equal to 1d8 per caster level. … |

## `wraith` vs `extra-feats` (1)

Mismatching archive file: `wraith.txt` — Canonical archive file: `extra-feats.txt`

### Extra Wraith Haunt (`extra-wraith-haunt`)

- **Pages:** `wraith` (`wraith.txt`, L574) vs `extra-feats` (`extra-feats.txt`, L113, exact)
- **Token match:** recall `0.5`, precision `0.9167` (22 vs 12 words)
- **On mismatching page only (missing from canonical):** `prerequisite`, `you may take this feat multiple times the effects stack`
- **On canonical page only (missing from mismatching):** `prerequisites`

| `wraith` (L574) | `extra-feats` (L113, exact) |
|---|---|
| ++++ Extra Wraith Haunt<br>**Prerequisite:** Wraith haunt class feature.<br>**Benefit:** You gain an additional wraith haunt. You may take this feat multiple times. The effects stack. | ++++ Extra Wraith Haunt<br>**Prerequisites:** Wraith haunt class feature.<br>**Benefit:** You gain an additional wraith haunt.<br>[[include sop-template]] |

## `wraith` vs `mythic-spheres-3` (1)

Mismatching archive file: `wraith.txt` — Canonical archive file: `mythic-spheres-3.txt`

### Sphere Focus (`sphere-focus`)

- **Pages:** `wraith` (`wraith.txt`, L579) vs `mythic-spheres-3` (`mythic-spheres-3.txt`, L237, exact)
- **Token match:** recall `0.5957`, precision `0.3457` (47 vs 81 words)
- **Changed numbers/dice/levels:** `+once`, `+first`
- **Changed negations:** `-not`
- **On mismatching page only (missing from canonical):** `prerequisite casting class feature benefit`, `a`, `bonus`
- **On canonical page only (missing from mismatching):** `have sphere focus in you`, `an additional`, `this stacks with all other increases to saving throw dcs`

| `wraith` (L579) | `mythic-spheres-3` (L237, exact) |
|---|---|
| ++++ Sphere Focus<br>**Prerequisite:** Casting class feature.<br>**Benefit:** Choose a sphere.<br>You gain a +1 bonus to saving throw DCs for all abilities from that sphere.<br>You may take this feat multiple times.<br>The effects do not stack.<br>Each time it is gained, apply this benefit to a different sphere. | ++++ Sphere Focus (Mythic)<br>Choose a sphere you have Sphere Focus in.<br>You gain an additional +1 to saving throw DCs for all abilities from that sphere; this stacks with all other increases to saving throw DCs.<br>You may take this mythic feat more than once; each time you do, apply its effects to a different sphere you have Sphere Focus in. … |

## `wrestling` vs `using-spheres-of-might` (1)

Mismatching archive file: `wrestling.txt` — Canonical archive file: `using-spheres-of-might.txt`

### Unarmed Combatants (`unarmed-combatants`)

- **Pages:** `wrestling` (`wrestling.txt`, L32) vs `using-spheres-of-might` (`using-spheres-of-might.txt`, L285, exact)
- **Token match:** recall `1`, precision `0.6797` (104 vs 153 words)
- **Changed numbers/dice/levels:** `+1`, `+3`, `+1d3`, `+1d4`, `+1d6`, `+4` (+2 more)
- **On canonical page only (missing from mismatching):** `table practitioner unarmed damage level damage small practitioner damage medium ...`

| `wrestling` (L32) | `using-spheres-of-might` (L285, exact) |
|---|---|
| … In addition, any practitioner with at least 1 talent in an unarmed sphere gains the benefits of the Improved Unarmed Strike feat. | … In addition, any practitioner with at least 1 talent in an unarmed sphere gains the benefits of the Improved Unarmed Strike feat.<br>++++ Table: Practitioner Unarmed Damage<br>\|\|~ Level \|\|~ Damage (Small Practitioner) \|\|~ Damage (Medium Practitioner) \|\|~ Damage (Large Practitioner) \|\|<br>\|\| 1-3 talents \|\| 1d3 \|\| 1d4 \|\| 1d6 \|\|<br>\|\| 4-7 talents \|\| 1d4 \|\| 1d6 \|\| 1d8 \|\|<br>\|\| 8-11 talents \|\| 1d6 \|\| 1d8 \|\| 2d6 \|\| … |
