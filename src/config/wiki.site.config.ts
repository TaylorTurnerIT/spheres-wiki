import { defineWikiSiteConfig } from "@spheres-wiki/core/contracts/wikiConfig";
import {
  HEADER_NAV,
  SITE_ORIGIN,
  SITE_TITLE,
  SYSTEM_DEFAULT,
  SYSTEMS,
} from "./site";

export const wikiSiteConfig = defineWikiSiteConfig({
  title: SITE_TITLE,
  origin: SITE_ORIGIN,
  defaultDescription:
    "Fast, searchable reference wiki for Drop Dead Studios' Spheres of Power, Spheres of Might, Spheres of Guile, and Champions of the Spheres.",
  searchPlaceholder: "Search spheres, classes, talents…",
  headerNav: HEADER_NAV,
  systems: SYSTEMS,
  defaultSystem: SYSTEM_DEFAULT,
  networkSites: [
    {
      id: "spheres",
      label: "Spheres Wiki",
      origin: SITE_ORIGIN,
      accentColor: SYSTEMS.power.color,
    },
  ],
  footerDisclaimer: "Not affiliated with Drop Dead Studios.",
  publisherOrder: [
    "Drop Dead Studios",
    "Diamond Recreational Studios",
    "Studio M—",
    "Lost Spheres Publishing",
  ],
  legalTitleAliases: {
    "crimson-dancers-handbook": ["The Crimson Dancer"],
    "inventors-handbook": ["The Inventor's Handbook"],
    "pathfinder-core-rulebook": ["Pathfinder RPG Core Rulebook"],
    "spheres-apocrypha-alchemy-poisons-2": [
      "Spheres Apocrypha: Alchemical Poisons 2",
    ],
    "spheres-apocrypha-radiant-and-righteous": [
      "Spheres Apocrypha: Radiant and Righteous",
    ],
  },
  excludedCorePublishers: ["Paizo"],
  affiliateId: "549120",
  ogImageAlt:
    "Spheres Wiki — Reference for Spheres of Power, Might, Guile, and Champions",
});
