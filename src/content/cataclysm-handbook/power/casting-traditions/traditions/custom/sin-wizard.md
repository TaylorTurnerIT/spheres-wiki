---
id: sin-wizard
name: Sin Wizard
magicType: arcane
cam:
  mode: fixed
  abilities: [int]
drawbacks:
  - id: material-casting
  - id: somatic-casting
    count: 2
  - id: verbal-casting
sphereDrawbacks: []
boons: []
choices:
  - id: sin-wizard-sin
    label: Chosen Sin
    min: 1
    max: 1
    options:
      - id: wrath
        label: Wrath (Draining Casting, Madness Mantra, Prepared Caster; Deathful Magic)
        grants:
          - id: prepared-caster
            kind: drawback
          - id: draining-casting
            kind: drawback
          - id: madness-mantra
            kind: drawback
          - id: deathful-magic
            kind: boon
      - id: lust
        label: Lust (Emotional Casting, Mental Focus, Prepared Caster; Draw Magic)
        grants:
          - id: prepared-caster
            kind: drawback
          - id: emotional-casting
            kind: drawback
          - id: mental-focus
            kind: drawback
          - id: draw-magic
            kind: boon
      - id: pride
        label: Pride (Center of Power, Consciousness Linked, Prepared Caster; Metamagic Expert)
        grants:
          - id: prepared-caster
            kind: drawback
          - id: center-of-power
            kind: drawback
          - id: consciousness-linked
            kind: drawback
          - id: metamagic-expert
            kind: boon
      - id: greed-focus
        label: Greed — Focus Casting (Expensive Locus, Focus Casting, Prepared Caster; Empowered Abilities)
        grants:
          - id: prepared-caster
            kind: drawback
          - id: expensive-locus
            kind: drawback
          - id: focus-casting
            kind: drawback
          - id: empowered-abilities
            kind: boon
      - id: greed-galvanized
        label: Greed — Galvanized (Expensive Locus, Galvanized, Prepared Caster; Empowered Abilities)
        grants:
          - id: prepared-caster
            kind: drawback
          - id: expensive-locus
            kind: drawback
          - id: galvanized
            kind: drawback
          - id: empowered-abilities
            kind: boon
      - id: envy
        label: Envy (Coy Caster, Unsettling Casting, Prepared Caster; Overwhelming Power)
        grants:
          - id: prepared-caster
            kind: drawback
          - id: coy-caster
            kind: drawback
          - id: unsettling-casting
            kind: drawback
          - id: overwhelming-power
            kind: boon
      - id: sloth
        label: Sloth (Charged Spells, Painful Magic; Easy Focus)
        grants:
          - id: charged-spells
            kind: drawback
          - id: painful-magic
            kind: drawback
          - id: easy-focus
            kind: boon
      - id: gluttony
        label: Gluttony (Addictive Casting, Prepared Caster; Overcharge)
        grants:
          - id: prepared-caster
            kind: drawback
          - id: addictive-casting
            kind: drawback
          - id: overcharge
            kind: boon
notes:
  - "+1 spell point per level in casting classes"
summary: "Uses Int as a prepared arcane caster whose seven sin variants add (or for Sloth, swap) drawbacks, granting a sin-matched boon and +1 SP per level."
---
Scattered among ancient tomes and strange relics are archives of an arcane tradition known as sin magic, a dangerous tradition which allows a wizard to unleash their unbridled vice upon the world. Sin magic comes in seven varieties, each tied to a deadly sin that serves as a foundation for their unique magic.

* **Wrath:** Draining Casting, Madness Mantra
* **Lust:** Emotional Casting, Mental Focus
* **Pride:** Center Of Power, Consciousness Linked
* **Greed:** Expensive Locus, Focus Casting or Galvanized Casting
* **Envy:** Coy Caster, Unsettling Casting
* **Sloth:** Charged Spells, Painful Magic (replaces Prepared Caster)
* **Gluttony:** Addictive Casting

**Boon (by Sin):**

* **Wrath:** Deathful Magic
* **Lust:** Draw Magic
* **Pride:** Metamagic Expert
* **Greed:** Empowered Abilities
* **Envy:** Overwhelming Power
* **Sloth:** Easy Focus
* **Gluttony:** Overcharge
