# Spheres of Might — Parallel LLM Markdown Quality Audit

**Date:** 2026-11-27
**Scope:** All 1,435 Markdown files under `src/content/**/might/**/*.md` (24 spheres, feats, articles, and tags), audited in 6 parallel batches.
**Result:** 110 verified findings (21 high, 43 medium, 46 low).

| Severity | Count |
| --- | ---: |
| High | 21 |
| Medium | 43 |
| Low | 46 |

## High-Severity Findings (21)

1. **`spheres-of-might/might/spheres/duelist/talents/defensive-slice.md`** (`wikidot_artifact`) — L11 has leftover inline `[Apoc]` tag and raw HTML inline source attribution `<sup>**Source:** [Spheres Apocrypha: Swashbucklers](https://www.drivethrurpg.com/product/306343/Spheres-Apocrypha-Swashbucklers?affiliate_id=549120)</sup>`.
2. **`spheres-of-might/might/spheres/trap/talents/remote-trigger.md`** (`wikidot_artifact`) — L11 has leftover inline `[Apoc]` tag and raw HTML inline source attribution `<sup>**Source:** [SA: Tricks & Traps](https://www.drivethrurpg.com/product/284083/Spheres-Apocrypha-Tricks-and-Traps?affiliate_id=549120)</sup>`.
3. **`generals-handbook/might/spheres/leadership/talents/recruit.md`** (`wikidot_artifact`) — L16 wraps an entire note paragraph in raw HTML `<sup>**Wiki Note:** ...</sup>`.
4. **`spheres-of-might/might/spheres/open-hand.md`** (`broken_markdown`) — Line 16 runs the H2 heading directly onto the preceding paragraph without a newline: "**Associated Feat:** Improved Unarmed Strike.## Unarmed Combatants", causing "## Unarmed Combatants" to render as literal text instead of a heading.
5. **`spheres-of-might/might/feats/practitioner/zodiac-tattoos.md`** (`wikidot_artifact`) — Lines 18-25 append leftover Wikidot section navigation and separators after the feat body ("----", "+ Tinker Sphere Feats [SUE]", "Tinker sphere feats and feats with the (gizmo) tag can be found on the Gizmo Feats page.", "----", "+ Tech Sphere Feats"), and line 16 retains the Wikidot reprint footnote bullet "* This feat is previously published, and is reprinted here for ease of use.".
6. **`spheres-of-might/might/spheres/beastmastery.md`** (`truncation_or_duplication`) — Lines 34-46 duplicate the Handle Animal package and Tame ability ("### Handle Animal" at line 36 and "**Tame:** ..." at lines 41-45) after "### Handle Animal" and the "[Tame]" base-ability embed already appear at lines 25-28; line 34 ("## Beastmastery Packages") also lacks a blank line after "[Defensive Rider]" on line 33.
7. **`spheres-apocrypha-the-inheritor-and-improved-atavism-heritages/might/feats/practitioner/improved-atavism.md`** (`table_issue`) — Lines 24 and 25 embed three "* " bullet items per table cell separated by "<br><br>" ("* **Fell:** ... <br><br>* **Howl:** ... <br><br>* **Tear:** ..." on line 24; "* +10 feet ... <br><br>* Your weapon attacks ... <br><br>* Whenever you make ..." on line 25); inside GFM table cells, "* " is parsed as emphasis delimiters rather than list bullets, italicizing the middle bullet and leaving a stray "*".
8. **`spheres-of-might/might/spheres/scoundrel.md`** (`truncation_or_duplication`) — Lines 20: body contains only the one-sentence intro ("Scoundrels specialize in dirty fighting, underhanded tactics, and seizing advantages wherever they can find them."), omitting the sphere's base mechanics and [Marked Target] ability referenced by scoundrel talents such as meddling-mark.md and ranged-mark.md.
9. **`spheres-apocrypha-the-inheritor-and-improved-atavism-heritages/might/spheres/berserker/talents/atavism.md`** (`table_issue`) — Line 33: cell in column 3 duplicates "Artist" from column 2 ("| Ooze | Climb or Escape Artist | Artist Slime, mold, shoggoth |"; should be "Slime, mold, shoggoth").
10. **`spheres-of-might/might/spheres/alchemy/talents/salve.md`** (`wikidot_artifact`) — Line 16 wraps the Note paragraph in raw HTML `<sup>...</sup>` tags (`<sup>**Note:** Salves can stop bleeding. ...</sup>`).
11. **`spheres-of-might/might/spheres/alchemy/talents/specialized-venom.md`** (`wikidot_artifact`) — Line 11 wraps the Clarification paragraph in raw HTML `<sup>...</sup>` tags (`<sup>**Clarification:** This is intended to work ...</sup>`).
12. **`spheres-of-might/might/spheres/alchemy/talents/controlled-rupture.md`** (`wikidot_artifact`) — Line 11 retains a stray Wikidot inline citation tag `[Apoc]` (`**Addendum [Apoc]:** ...`).
13. **`spheres-of-might/might/spheres/alchemy/talents/painful-venin.md`** (`wikidot_artifact`) — Line 12 retains a stray Wikidot inline citation tag `[Apoc]` (`**Addendum [Apoc]:** ...`).
14. **`spheres-of-might/might/spheres/scout/talents/identify-structural-hazards.md`** (`wikidot_artifact`) — Line 12 retains a stray Wikidot inline citation tag `[SUE]` (`**Addendum [SUE]**: ...`).
15. **`spheres-apocrypha-alchemy-poisons-2/might/spheres/alchemy/talents/incurable.md`** (`truncation_or_duplication`) — Line 8 has multiple consecutive spaces from PDF copy-paste (`until  the  victim  of  the  poison  attempts  another  save  to  resist  the poison`) and lacks a trailing period.
16. **`spheres-apocrypha-alchemy-poisons-2/might/spheres/alchemy/talents/habit-forming.md`** (`errant_symbol`) — Lines 8 and 12 contain multiple consecutive spaces (`highly  addictive  qualities.`, `- A  severe  addiction  increases...`), and line 12 lacks a space after a period (`Constitution.These penalties`).
17. **`arcforge-players-compendium/might/spheres/athletics/talents/companion-aethership.md`** (`wikidot_artifact`) — Line 15 has stray Wikidot superscript source abbreviation 'SoM' fused to 'armiger’s': "from an armiger’sSoM customized weapon."
18. **`spheres-apocrypha-armor-talents/might/spheres/athletics/talents/armored-drop.md`** (`wikidot_artifact`) — Line 11 retains a stray Wikidot inline citation bracket: "[Apoc: Armor Talents 2]".
19. **`spheres-of-might/might/spheres/brute/talents/hammer.md`** (`wikidot_artifact`) — Line 11 retains a stray Wikidot inline citation bracket: "[Alienist HB]".
20. **`spheres-of-might/might/spheres/athletics.md`** (`wikidot_artifact`) — Line 59 contains an errant "[Motion]" base-ability marker even though Motion is a talent tag (described at line 64) with no matching base talent file, and line 60 ("## Athletic Talent Types") lacks a preceding blank line.
21. **`spheres-of-might/might/spheres/sniper.md`** (`truncation_or_duplication`) — Line 20 states "Practitioners of the Sniper sphere gain the deadly shot ability.", but unlike barrage.md, dual-wielding.md, and lancer.md, sniper.md has no [Deadly Shot] base-ability marker and no deadly-shot.md file exists anywhere in src/content/, omitting the base ability rules that Sniper talents depend on.

## Medium-Severity Findings (43)

1. **`generals-handbook/might/spheres/leadership/talents/artificers.md`** (`wikidot_artifact`) — L26 retains leftover Wikidot inline source tag `**Addendum [SUE]**:`.
2. **`generals-handbook/might/spheres/leadership/talents/ground-team.md`** (`wikidot_artifact`) — L20 contains raw HTML superscript book tag `Rumors<sup>UI</sup>`.
3. **`generals-handbook/might/spheres/leadership/talents/magic-cohort.md`** (`wikidot_artifact`) — L27 contains raw HTML superscript book tag `Spell Attack feat<sup>CotS</sup>`.
4. **`expanded-options-3/might/spheres/barroom/talents/swaying-dodge.md`** (`wikidot_artifact`) — L15 ends with a stray trailing Wikidot horizontal rule `-----`.
5. **`expanded-options-3/might/spheres/barroom/talents/take-to-go.md`** (`wikidot_artifact`) — L13 ends with a stray trailing Wikidot horizontal rule `-----`.
6. **`spheres-apocrypha-dipsomania/might/spheres/barroom/talents/you-want-some.md`** (`wikidot_artifact`) — L12 ends with a stray trailing Wikidot horizontal rule `-----`.
7. **`spheres-apocrypha-pugilists/might/spheres/barroom/talents/stupored-drop.md`** (`wikidot_artifact`) — L11 ends with a stray trailing Wikidot horizontal rule `-----`.
8. **`generals-handbook/might/spheres/leadership.md`** (`formatting_improvement`) — L27 (`## Leadership Sphere and Wealth`) lacks a preceding blank line; L38, L48, L57, and L66 start `- **Hit Dice**` lists without blank lines after bold headings; L72 (`- **Starting Equipment**`) is missing a colon.
9. **`spheres-of-might/might/spheres/beastmastery.md`** (`wikidot_artifact`) — Lines 26 and 31 use inline bracket markers in prose ("you gain [Tame] as a bonus talent." and "you gain [Defensive Rider] as a bonus talent."); splitBodyOnMarkers() only converts standalone line-start markers, leaving literal "[Tame]" and "[Defensive Rider]" brackets in rendered text.
10. **`spheres-of-might/might/feats/practitioner/remote-hacking.md`** (`errant_symbol`) — Line 12 contains a typo and doubled word: "you musts make a craft Craft (mechanical) check".
11. **`spheres-of-might/might/feats/practitioner/undetectable-hacking.md`** (`errant_symbol`) — Line 12 contains a doubled word: "does not realize it it was subject to a hack attempt".
12. **`spheres-apocrypha-racial-martial-talents/might/spheres/equipment/talents/goblin-heritage.md`** (`errant_symbol`) — Line 7 contains a doubled word: "proficiency with the the brutal bola".
13. **`expanded-spheres-weaves-of-war/might/feats/practitioner/stance-adaptation.md`** (`wikidot_artifact`) — Line 12 uses bracketed Wikidot tag syntax "activate another [stance] talent" instead of "(stance)".
14. **`spheres-of-might/might/feats/practitioner/craft-ooze.md`** (`truncation_or_duplication`) — Line 15 references "an oozing vat (see below)", but the oozing vat item description is missing from the file; line 19 also has uneven em-dash spacing ("black market commodities— need only double").
15. **`barons-otherworldly-citadel/might/feats/practitioner/prescient-reflexes.md`** (`broken_markdown`) — Line 15 ("**Normal:** A character without this feat...") immediately follows line 14 ("**Benefit:** ...") with no blank line, merging both sections into one paragraph; line 12 ("**Prerequisites:** Wis 13") also lacks a trailing period.
16. **`arcforge-players-compendium/might/spheres/berserker/talents/breakdown-beatdown.md`** (`broken_markdown`) — Line 10: unclosed opening parenthesis in "(for example, a character would still benefit from the bonuses to AC granted by their armor, but could not activate enhancements such as determination or armor upgrades such as a forcepack." (missing ")" after "forcepack").
17. **`spheres-of-might/might/spheres/wrestling.md`** (`wikidot_artifact`) — Line 24: base-ability marker "[Snag]" is concatenated directly onto the H2 heading without a newline separator ("[Snag]## Unarmed Combatants").
18. **`catgirl-handbook/might/spheres/scoundrel/talents/catnapping.md`** (`errant_symbol`) — Line 9: typo "You quick eyes often lead your deft hands..." ("You" instead of "Your").
19. **`spheres-apocrypha-armor-talents/might/spheres/wrestling/talents/armbar.md`** (`errant_symbol`) — Line 9: missing possessive apostrophe in "...damage one of the creatures limbs;" (should be "creature's").
20. **`spheres-of-might/might/spheres/boxing.md`** (`broken_markdown`) — Line 24 concatenates `[Counter Punch]` directly onto the H2 heading without a newline or blank line (`[Counter Punch]## Unarmed Combatants`).
21. **`highlanders-handbook/might/spheres/alchemy/talents/war-paint.md`** (`broken_markdown`) — Lines 9-10 lack a blank line between `**Craft DC:** 15` and the opening paragraph (`You gain the knowledge...`), and line 28 ends with a stray horizontal rule `-----`.
22. **`barons-uncanny-gateway/might/spheres/gladiator/talents/damnatio-ad-gladium.md`** (`broken_markdown`) — Lines 10-11 lack a blank line before `**Associated Feat:** Dastardly Finish`, merging it into the previous paragraph.
23. **`barons-uncanny-gateway/might/spheres/gladiator/talents/showman-s-takedown.md`** (`broken_markdown`) — Lines 8-9 lack a blank line before `**Associated Feat:** Merciful Takedown`, merging it into the previous paragraph.
24. **`barons-otherworldly-citadel/might/spheres/gladiator/talents/mage-s-terror.md`** (`broken_markdown`) — Lines 9-10 lack a blank line between two body paragraphs (`...in Intimidate you possess.` / `When a demoralized creature...`), merging them into one paragraph.
25. **`spheres-of-might/might/spheres/alchemy/talents/poison.md`** (`wikidot_artifact`) — Lines 21-22 lack a blank line after `### Note: The Alchemy Sphere and Other Poisons`, and line 24 ends with a stray horizontal rule `---`.
26. **`spheres-of-might/might/spheres/scout/talents/somnambulance.md`** (`wikidot_artifact`) — Line 12 uses bracketed `[utility]` instead of parenthesized `(utility)` (`Only the first purchase of this talent is a [utility] talent.`).
27. **`lost-champions-mountebank/might/spheres/boxing/talents/forceful-smash.md`** (`wikidot_artifact`) — Line 3 retains the Wikidot parenthetical tag in frontmatter `name` (`name: "Forceful Smash (counter)"`), duplicating `tags: ["counter"]`.
28. **`lost-champions-mountebank/might/spheres/boxing/talents/knuckle-crusher.md`** (`wikidot_artifact`) — Line 3 retains the Wikidot parenthetical tag in frontmatter `name` (`name: "Knuckle Crusher (counter)"`), duplicating `tags: ["counter"]`.
29. **`lost-champions-mountebank/might/spheres/boxing/talents/loopy-blow.md`** (`wikidot_artifact`) — Line 3 retains the Wikidot parenthetical tag in frontmatter `name` (`name: "Loopy Blow (counter)"`), duplicating `tags: ["counter"]`.
30. **`lost-champions-necros/might/spheres/boxing/talents/elongated-step.md`** (`wikidot_artifact`) — Line 3 retains the Wikidot parenthetical tag in frontmatter `name` (`name: "Elongated Step (stance)"`), duplicating `tags: ["stance"]`.
31. **`expanded-options-2/might/spheres/athletics/talents/ace-pilot.md`** (`wikidot_artifact`) — Line 10 retains a stray Wikidot citation tag "[SUE]" and places the colon outside bolding: "**Addendum [SUE]**:".
32. **`spheres-of-might/might/spheres/brute.md`** (`broken_markdown`) — Line 24 concatenates the H2 heading directly onto the base-ability marker on the same line without a newline or blank line: "[Shove]## Unarmed Combatants".
33. **`spheres-of-might/might/spheres/shield.md`** (`broken_markdown`) — Line 21 ("## Note: Shields and Shield Bonuses") lacks a blank line separating it from the preceding paragraph on line 20.
34. **`spheres-of-might/might/spheres/athletics/talents/bomb-jump.md`** (`wikidot_artifact`) — Line 16 wraps the note in raw HTML <sup> tags ("<sup>**Wiki Note:** ...</sup>") instead of plain Markdown.
35. **`spheres-of-might/might/spheres/shield/talents/cover-ally.md`** (`wikidot_artifact`) — Line 11 wraps the note in raw HTML <sup> tags ("<sup>**Note:** ... ([Source](...))</sup>") instead of plain Markdown.
36. **`youxia-handbook/might/spheres/guardian/talents/defiant-boar.md`** (`wikidot_artifact`) — Line 11 wraps the note in raw HTML <sup> tags ("<sup>**Wiki Note:** ...</sup>") instead of plain Markdown.
37. **`diamond-spheres-hustle-and-bustle/might/spheres/barrage/talents/warning-shot.md`** (`wikidot_artifact`) — Line 11 contains a stray trailing Wikidot horizontal rule (`-----`).
38. **`spheres-of-might/might/spheres/barrage/talents/barrage.md`** (`wikidot_artifact`) — Line 15 contains a stray trailing horizontal rule (`---`). Also on line 11, `**Associated Feat:** Rapid Shot` is appended inline without a trailing period.
39. **`spheres-of-might/might/spheres/barrage/talents/stair-shot.md`** (`wikidot_artifact`) — Line 16 contains a stray trailing Wikidot horizontal rule (`----- `).
40. **`spheres-of-might/might/spheres/barrage/talents/walking-fire.md`** (`wikidot_artifact`) — Line 11 contains a stray trailing Wikidot horizontal rule (`-----`).
41. **`spheres-of-might/might/spheres/lancer/talents/cruel-vibration.md`** (`wikidot_artifact`) — Line 12 wraps the wiki note in raw HTML `<sup>` tags (`<sup>**Wiki Note:** Cruel Vibration does not affect additional damage dice from Vital Strike.</sup>`) instead of plain Markdown.
42. **`spheres-of-might/might/spheres/sniper/talents/bouncing-shot.md`** (`wikidot_artifact`) — Line 12 wraps the wiki note in raw HTML `<sup>` tags without bold formatting on the label (`<sup>Wiki Note: This ability has been clarified to mean that each bounce, including the first, imposes a cumulative -2 penalty on your attack roll.</sup>`).
43. **`lost-champions-necros/might/spheres/dual-wielding/talents/gemini-dancer.md`** (`errant_symbol`) — Line 3 frontmatter `name: "Gemini Dancer (stance)"` duplicates the `(stance)` tag in the display title even though `tags: ["stance"]` is already set on line 5.

## Low-Severity Findings (46)

1. **`spheres-of-might/might/spheres/barroom.md`** (`formatting_improvement`) — L32 (`## Improvised Weapon Damage`) lacks a blank line after `[Smash]` on L31.
2. **`spheres-apocrypha-monster-traditions/might/spheres/trap/talents/trap-door.md`** (`formatting_improvement`) — L14 (`* **Lock:** ...`) starts a bullet list immediately after L13 without a blank line.
3. **`spheres-of-might/might/spheres/barroom/talents/barroom-expert.md`** (`errant_symbol`) — L11 (`**Associated Feat:** Improvised Weapon Mastery`) is missing a trailing period.
4. **`diamond-spheres-hustle-and-bustle/might/spheres/barroom/talents/drinking-partners.md`** (`errant_symbol`) — L10 contains a double space in `base  attack bonus`.
5. **`spheres-of-might/might/spheres/beastmastery/talents/animal-companion.md`** (`wikidot_artifact`) — Line 23 uses raw HTML "<sup>**Wiki Note:** ...</sup>" instead of plain Markdown formatting.
6. **`spheres-of-might/might/spheres/equipment/talents/firearm-proficiency.md`** (`wikidot_artifact`) — Line 12 uses raw HTML "<sup>**Wiki Note:** ...</sup>" instead of plain Markdown formatting.
7. **`spheres-of-might/might/feats/practitioner/undetectable-hacking.md`** (`wikidot_artifact`) — Line 14 ends with a stray horizontal rule ("----") left over from Wikidot page splitting.
8. **`spheres-of-might/might/spheres/beastmastery/talents/defensive-rider.md`** (`wikidot_artifact`) — Line 11 ends with a stray horizontal rule ("-----") left over from Wikidot page splitting.
9. **`spheres-of-might/might/spheres/beastmastery/talents/purposeful-training.md`** (`wikidot_artifact`) — Line 16 ends with a stray horizontal rule ("-----") left over from Wikidot page splitting.
10. **`spheres-of-might/might/spheres/beastmastery/talents/wild-rider.md`** (`wikidot_artifact`) — Line 12 ends with a stray horizontal rule ("-----") left over from Wikidot page splitting.
11. **`spheres-of-might/might/spheres/beastmastery/talents/wild-speaker.md`** (`wikidot_artifact`) — Line 15 ends with a stray horizontal rule ("-----") left over from Wikidot page splitting.
12. **`youxia-handbook/might/spheres/beastmastery/talents/two-as-one.md`** (`wikidot_artifact`) — Line 11 ends with a stray horizontal rule ("-----") left over from Wikidot page splitting.
13. **`spheres-of-might/might/spheres/equipment/talents/net-fighter.md`** (`formatting_improvement`) — Line 10 ("**Associated Feats:** Net Adept, Net and Trident") lacks a blank line after line 9 and lacks a trailing period, merging it into the preceding paragraph.
14. **`youxia-handbook/might/spheres/equipment/talents/dagger-dancer.md`** (`formatting_improvement`) — Line 8 ends "**Associated Feat:** Critical Focus" without a trailing period.
15. **`arcforge-players-compendium/might/spheres/equipment/talents/rapid-recharger.md`** (`formatting_improvement`) — Line 11 has a double space before "**Associated Feat:** Efficient Recharger.".
16. **`spheres-apocrypha-the-inheritor-and-improved-atavism-heritages/might/spheres/berserker/talents/atavism.md`** (`wikidot_artifact`) — Lines 9 and 13: bare parenthetical tag token used as a noun without "talent" ("the Atavism (adrenaline) allows", "While using this (adrenaline)").
17. **`realmwalkers-handbook/might/spheres/berserker/talents/genie-s-wrath.md`** (`wikidot_artifact`) — Line 16: bare parenthetical tag token used as a noun without "talent" ("augmented with this (exertion)").
18. **`realmwalkers-handbook/might/spheres/berserker/talents/promethean.md`** (`wikidot_artifact`) — Line 11: bare parenthetical tag token used as a noun without "talent" ("granted by this (adrenaline)").
19. **`beast-tamers-handbook/might/spheres/scoundrel/talents/clever-fox-s-heist.md`** (`wikidot_artifact`) — Line 14: bare parenthetical tag token used as a noun without "talent" ("such as a (trick) causing").
20. **`expanded-spheres-barons-lost-apocrypha/might/spheres/wrestling/talents/slam-jam.md`** (`wikidot_artifact`) — Line 7: bare parenthetical tag token used as a noun without "talent" ("you may use a (slam) as a free action").
21. **`spheres-of-might/might/spheres/wrestling/talents/piledriver.md`** (`wikidot_artifact`) — Line 11: bare parenthetical tag tokens used as nouns without "talent" ("This talent is not a (slam) itself, and cannot be used together with a (slam).").
22. **`spheres-of-might/might/spheres/wrestling/talents/limb-ripper.md`** (`formatting_improvement`) — Lines 33 and 36: missing period on "ft." in "5-ft step" (line 33) and "move 5 ft as a full round action" (line 36).
23. **`diamond-spheres-hustle-and-bustle/might/spheres/wrestling/talents/aggressive-grip.md`** (`formatting_improvement`) — Line 12: colon placed outside bold formatting ("**Utility Option**:" instead of "**Utility Option:**").
24. **`expanded-spheres-weaves-of-war/might/spheres/scoundrel/talents/snatching-dash.md`** (`formatting_improvement`) — Line 7: capitalized "Sphere" ("Barroom Sphere (Take to Go), Scoundrel Sphere") and missing trailing period on Prerequisites line.
25. **`barons-otherworldly-citadel/might/spheres/fencing/talents/desperate-feint.md`** (`formatting_improvement`) — Line 8: missing trailing period on "**Prerequisites:** Fast Feint".
26. **`spheres-apocrypha-debilitating-talents-2/might/spheres/scoundrel/talents/devastating-tricks.md`** (`formatting_improvement`) — Line 8: missing trailing period on "**Prerequisites:** Sleight of Hand 10 ranks, Scoundrel sphere (Savage Tricks (trick))".
27. **`spheres-apocrypha-martial-talents-ranged/might/spheres/berserker/talents/barbaric-throw.md`** (`formatting_improvement`) — Line 8: missing trailing period on "**Associated Feats:** Throw Anything, Two-Handed Thrower".
28. **`highlanders-handbook/might/spheres/scoundrel/talents/steal-confidence.md`** (`formatting_improvement`) — Line 8: missing trailing period on "**Associated Feat:** Sly Draw".
29. **`highlanders-handbook/might/spheres/scoundrel/talents/subtle-poisoner.md`** (`formatting_improvement`) — Line 10: missing trailing period on "**Associated Feat:** Subtle Poisoner".
30. **`spheres-of-might/might/tags/monster.md`** (`formatting_improvement`) — Line 6: redundant "system: might" frontmatter field (inferred from path).
31. **`spheres-of-might/might/tags/practitioner.md`** (`formatting_improvement`) — Line 7: redundant "system: might" frontmatter field (inferred from path).
32. **`beast-tamers-handbook/might/spheres/alchemy/talents/virulent-basilisk-s-cloak.md`** (`wikidot_artifact`) — Line 17 ends with a stray horizontal rule `-----`.
33. **`highlanders-handbook/might/spheres/alchemy/talents/witchbane.md`** (`wikidot_artifact`) — Line 11 ends with a stray horizontal rule `-----`.
34. **`spheres-apocrypha-alchemical-poisons/might/spheres/alchemy/talents/witch-doctor-s-curse.md`** (`wikidot_artifact`) — Line 15 ends with a stray horizontal rule `-----`.
35. **`spheres-apocrypha-alchemy-poisons-2/might/spheres/alchemy/talents/catalyzed-poison.md`** (`formatting_improvement`) — Line 9 contains double spaces from PDF copy-paste (`Instead of causing  fatigue`, `The poison is still  treated as`).
36. **`spheres-apocrypha-alchemy-poisons-2/might/spheres/alchemy/talents/concentration-aid.md`** (`formatting_improvement`) — Line 9 contains double spaces from PDF copy-paste (`those  subjected to it`, `Perception checks  for 1 minute`).
37. **`spheres-of-might/might/spheres/scout/talents/lurker.md`** (`errant_symbol`) — Line 15 has a misplaced period in `et. al`, and line 11 uses a left single curly quote in `sphere‘s`.
38. **`barons-uncanny-gateway/might/spheres/brute/talents/reel-in.md`** (`formatting_improvement`) — Line 9 ("**Associated Feats:** Balor Whip, Improved Balor Whip") has no blank line before it (merging into line 8) and lacks a trailing period.
39. **`expanded-spheres-barons-lost-apocrypha/might/spheres/athletics/talents/stable-positioning.md`** (`formatting_improvement`) — Line 9 ends with "**Associated Feat:** Nimble Striker" without a trailing period.
40. **`expanded-spheres-barons-lost-apocrypha/might/spheres/athletics/talents/earthswimmer.md`** (`formatting_improvement`) — Line 9 ("**Prerequisites:** Athletics Sphere (swim package, terrain glide), Swim 5 ranks") lacks a trailing period; line 11 uses Unicode "½" instead of "1/2".
41. **`expanded-spheres-barons-lost-apocrypha/might/spheres/athletics/talents/stoneswimmer.md`** (`formatting_improvement`) — Line 9 ("**Prerequisites:** Athletics Sphere (swim package, earthswimmer, terrain glide), Swim 10 ranks") lacks a trailing period.
42. **`expanded-spheres-barons-lost-apocrypha/might/spheres/athletics/talents/surface-strider.md`** (`formatting_improvement`) — Line 9 ("**Prerequisites:** Athletics sphere") lacks a trailing period.
43. **`expanded-spheres-weaves-of-war/might/spheres/brute/talents/momentous-force.md`** (`formatting_improvement`) — Line 7 ("**Prerequisites:** Brute Sphere (Quick Force), base attack bonus +10") lacks a trailing period.
44. **`spheres-of-might/might/spheres/athletics/talents/rope-swing.md`** (`formatting_improvement`) — Line 30 uses an unbolded "Example:" label while other callout labels in the file ("**Flail Group Weapon:**", "**Errata:**") are bolded.
45. **`spheres-of-might/might/spheres/dual-wielding/talents/dual-attack.md`** (`formatting_improvement`) — Line 9 ends with `**Associated Feat:** Two-Weapon Fighting` inline at the end of the paragraph without a trailing period.
46. **`card-casting-3-volatile-variance/might/spheres/dual-wielding/talents/underhanded-blades.md`** (`formatting_improvement`) — Line 7 `**Prerequisites:** Dual Wielding sphere` is missing a trailing period.

