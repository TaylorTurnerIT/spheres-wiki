import type { ExternalWikiManifest } from "@spheres-wiki/core/contracts/entryPlugin";

/**
 * Curated build-time manifest of canonical Spheres-Akashic targets hosted on
 * `https://spheres.wiki`. Allows `@spheres:[<system>:]<type>:<id>` references
 * in Akashic Markdown to resolve deterministically without duplicating content.
 */
export const SPHERES_EXTERNAL_MANIFEST: ExternalWikiManifest = {
  slug: "spheres",
  origin: "https://spheres.wiki",
  entries: [
    {
      type: "sphere",
      id: "veilweaving",
      name: "Veilweaving Sphere",
      system: "power",
      href: "/power/veilweaving/",
      aliases: ["veilweaving-sphere"],
    },
    {
      type: "class",
      id: "sphereshaper",
      name: "Sphereshaper",
      system: "power",
      href: "/power/classes/sphereshaper/",
    },
    {
      type: "class",
      id: "sphere-amplifier",
      name: "Sphere Amplifier",
      system: "power",
      href: "/power/classes/sphere-amplifier/",
    },
    {
      type: "class",
      id: "sphere-black-templar",
      name: "Sphere Black Templar",
      system: "power",
      href: "/power/classes/sphere-black-templar/",
    },
    {
      type: "class",
      id: "raveler",
      name: "Raveler",
      system: "champions",
      href: "/champions/classes/raveler/",
    },
  ],
};
