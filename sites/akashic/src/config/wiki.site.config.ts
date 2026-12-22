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
    "Fast, searchable Pathfinder 1e reference wiki for Akashic Mysteries: veils, chakra binds, essence, veilweaving classes, constellations, and feats.",
  searchPlaceholder: "Search veils, chakras, classes, feats…",
  headerNav: HEADER_NAV,
  systems: SYSTEMS,
  defaultSystem: SYSTEM_DEFAULT,
  networkSites: [
    {
      id: "akashic",
      label: "Akashic Mysteries",
      origin: SITE_ORIGIN,
      accentColor: SYSTEM_DEFAULT.color,
    },
    {
      id: "spheres",
      label: "Spheres Wiki",
      origin: "https://spheres.wiki",
      accentColor: "#990000",
    },
  ],
  networkLabel: "Spheres Network",
  footerDisclaimer:
    "Independent fan-maintained PF1e reference, not affiliated with Dreamscarred Press, Studio M—, Lost Spheres Publishing, or Paizo.",
  publisherOrder: [
    "Dreamscarred Press",
    "Lost Spheres Publishing",
    "Studio M—",
    "Azoth Games",
    "Legendary Games",
    "Moonhand Press",
  ],
  excludedCorePublishers: ["Paizo"],
  affiliateId: "549120",
  ogImageAlt:
    "Akashic Mysteries Wiki — Pathfinder 1e Veilweaving & Essence Reference",
});
