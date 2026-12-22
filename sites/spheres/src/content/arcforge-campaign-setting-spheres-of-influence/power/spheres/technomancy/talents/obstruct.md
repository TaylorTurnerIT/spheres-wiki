---
id: "obstruct"
name: "Obstruct"
tier: basic
tags: ["program"]
summary: "Erects a 1-round barrier against incoming sprites; an MSB check bounces them back to their previous host or destroys them if none."
---

The sprite sets up a barrier against other sprites attempting to enter for 1 round. When another sprite attempts to enter a host with a barrier, attempt an MSB check against the caster of that sprite. On a success, the sprite fails to enter the host and returns to its previous host (if the sprite did not have a previous host, it is instead destroyed)
