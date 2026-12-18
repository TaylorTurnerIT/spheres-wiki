---
id: "war"
name: "War"
icon: war
description: "You can alter a battlefield, affecting both allies and enemies with your magic."
tags: []
sectionDefinitions:
  - label: "Talents"
    categories:
      - label: "Mandate Talents"
        tiers: ["basic"]
        tags: ["mandate"]
      - label: "Momentum Talents"
        tiers: ["basic"]
        tags: ["momentum"]
      - label: "Rally Talents"
        tiers: ["basic"]
        tags: ["rally"]
      - label: "Totem Talents"
        tiers: ["basic"]
        tags: ["totem"]
      - label: "War Talents"
        tiers: ["basic"]
        excludeTags: ["mandate", "momentum", "rally", "totem"]
      - label: "Advanced War Talents"
        tiers: ["advanced"]
  - label: "Feats"
    categories:
      - label: "War Feats"
        tiers: ["feat"]
        excludeTags: ["combat", "squadron", "dual-sphere"]
      - label: "Combat Feats"
        tiers: ["feat"]
        tags: ["combat"]
      - label: "Squadron Feats"
        tiers: ["feat"]
        tags: ["squadron"]
      - label: "Dual Sphere Feats"
        tiers: ["feat"]
        tags: ["dual-sphere"]
---

The War sphere's magic is divided into four types of abilities: totems, rallies, momentum and mandates.

**Totems** allow the War caster to create an area with all allies within getting a bonus, or all enemies within getting a penalty. Totems are fixed to a specific location, unless the caster has the Totemic Aura or Totemic Presence talent which allow totems to be attached to creatures and move with them. These totems are called totemic auras. Totems that are specifically not auras are called fixed totems. Some totems require a spell point to be spent at the time of creation, some do not, and some give you the option to spend a spell point when the totem is being created to give it a greater effect.

**Rallies** are immediate actions that allow War casters to let their allies perform actions. The target of a rally must be able to perform the action, and must be either within range of one of the War caster's totems, or share a mandate with the the War caster. Some rallies can be used in response to other events, in which case the rally occurs before the triggering event completes, unless noted otherwise. Rallies that work from triggers can only be used when that trigger occurs, and can only affect those allies that the trigger applies to.

Some War talents do not provide a static benefit to allies, but instead provide a resource that allies can use. A War caster who has at least one (**Momentum**) talent can use that talent as a standard action by spending a spell point. This gives them a momentum pool. This pool lasts 1 hour per caster level, and holds a number of points of momentum equal to the war caster's caster level plus their casting ability modifier. Allies within 30 ft. of the War caster can spend points of momentum from this pool to activate any ability from any of the caster's (momentum) talents. A War caster can only have one pool of momentum, and all of their (momentum) talents draw from the same pool. Using a (momentum) talent refills the momentum pool to its maximum value (any surplus momentum generated is lost). Using momentum is not a sphere ability and does not draw attacks of opportunity. The caster level of any momentum ability used is determined by the caster level of caster when they last filled their momentum pool. Being knocked unconscious or made helpless makes the momentum pool inaccessible until the caster is conscious again.

**Mandates** are effects that exist between a pair of allies, each of whom benefits from the actions of the other. As a standard action, a War caster can create a mandate between two allies within medium range, or between themselves and one other ally in medium range. Each mandate has an objective that activates the mandate, and an advantage which gives a bonus to the other member of the mandate, allowing the two characters sharing the mandate to help each other in a unique way. This advantage sometimes takes the form of an immediate action, and other times it is a static bonus. Bonuses granted last until the end of the next turn of the ally who received the bonus. The advantage of a mandate can be triggered over and over again, though it does not stack with itself.

A War caster can concentrate to maintain a mandate, or can spend a spell point to make it last 1 minute per level. A mandate only works while the two sharing the mandate are within medium range of each other, and both are conscious and able to act. A creature can be part of multiple mandates with the same or different creatures, but can not be a member of the same mandate type talent multiple times.

[Totem]

## Mandate

Some talents are marked (mandate) and grant you ways of creating mandates, as described above.

## Momentum

Some talents are marked (momentum) and grant you methods of using a momentum pool, as described above.

[Rally]

### Momentum Talents

**Wiki Note:** As a reminder, using any Momentum talent (to create or refill a Momentum Pool) costs a Spell Point. Spending points from the pool does not cost a Spell Point.

## Player's Guide

There are a number of different ways to build an effective War caster. Each will employ totems, rallies, and mandates differently, and will require other spheres and other abilities to be most effective.

### The Channeler

Casters with strong energy channeling features such as the cleric or [soul weaver](@power:class:soul-weaver) will think about picking up choices that offer new ways to use their channeling power. The hallowed and unhallowed totems have good synergy with channel energy, and are free to cast, and the giving and taking totems are also good if the channeler can acquire the other spheres that are prerequisites. [Channel Resolve](/feats/) can also provide a powerful alternative use for their energy channeling.

### The General

The general wants to drop totems as often as possible. With the large size of totems, they don't worry about needing to get into battle, and instead concentrate their resources on getting more totems in play with talents like Call to Arms (possibly multiple times) and on moving totems with Redeployment. They are effectively force multipliers, and benefit from having as many allies as possible to enhance. When they don't, they resort to totems that weaken their enemies instead. These also increase in usefulness as the number of enemies grows. They are least useful in smaller fights, and might need to supplement their totems with rallies, mandates, and momentums.

### The Interceptor

The interceptor is a highly mobile fighter with casting ability who uses rallies to respond to events. They often possess a form of vigilance that allows them easy rallying such as the Eternal Vigilance talent, and have ways of rallying multiple allies, such as with Greater Rally. They are especially adept at rallying themselves, such as with Resounding Rally, and have extra resources to do so like [Reflexive Magic](/feats/) and have abilities that trigger from them being rallied. Interceptors are more likely to use totemic auras so they can enhance themselves and nearby allies.

### The Master

War casters make allies stronger, so it's not surprising that an effective tactic is to have an ally with you at all times who can be on the receiving end of your helpful spells. One of the best ways to do that is to have a conjured companion or to have a battle-capable companion through your class features (such as druids and hunters do). Mandates can be extremely useful to this kind of caster if they don't want to invest heavily in the War sphere or have a low caster level. The [Battlefield Strategist drawback](/power/casting-traditions/) can exchange the base totem with a mandate of your choice, and the Blood Bond talent can give you an all-day duration on your ally. With a shared mandate in place, you can target your rallies on them without a totem.

### The Vanguard

The vanguard is a melee combatant as well as a caster. Often, they are heavily armored with a high base attack bonus and a lower caster level. Many will take the Martial Magic feat. The vanguard attempts to empower themselves and nearby allies, or lay down controller effects by attaching totems to themselves with Totemic Presence. They use their swift actions to create totems while using full-round actions to attack. They will often possess several costless totems to activate when they have swift actions to spare, plus a few momentums they can prepare outside of battle.

Vanguards are the warcasters most likely to multiclass into non-caster classes, and will often have extremely limited spell points. The [Strenuous drawback](/power/casting-traditions/) can be of help with this if they are willing to sacrifice rallies, the [Totemic Stamina feat](/feats/) is suitable for some martial classes, and the [Squadron Elite drawback](/power/casting-traditions/) for the War sphere is suitable for them.
