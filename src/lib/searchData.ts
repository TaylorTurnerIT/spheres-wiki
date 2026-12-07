// src/lib/searchData.ts
// Metadata dictionary and helpers for the header search bar and quick-search panel.

export const CLASS_SUBTITLES: Record<string, string> = {
  shifter: "Alteration specialist",
  armorist: "Equipment specialist",
  elementalist: "Destruction specialist",
  eliciter: "Mind & charm specialist",
  "fey-adept": "Illusion & shadow specialist",
  hedgewitch: "Traditions specialist",
  incanter: "Pure spherecaster",
  mageknight: "Gish combat specialist",
  "soul-weaver": "Life & death specialist",
  symbiat: "Telekinesis & enhancement specialist",
  thaumaturge: "Risk & reward caster",
  wraith: "Incorporeal darkness specialist",
  "crimson-dancer": "Champion of blood & steel",
  armiger: "Customized-weapon martial specialist",
  blacksmith: "Gear maintenance & thunderous-blow warrior",
  commander: "Battlefield tactics & Warleader specialist",
  conscript: "Pure martial toolkit practitioner",
  scholar: "Alchemy, Scout & knack specialist",
  sentinel: "Heavy-armored Guardian tank",
  striker: "Tension-fueled unarmed combatant",
  technician: "Traps, gadgets & inventions specialist",
  courser: "Wilderness tracker & survivalist",
  envoy: "Social Virtuoso & Dispiriting Words specialist",
  professional: "Trade & Professional Method specialist",
  prodigy: "Sequence-combo martial & magic hybrid",
  sage: "Unarmored ki & esoteric combatant",
  troubadour: "Persona-shifting champion & actor",
  advisor: "Synergy, leadership & Tailored Advice specialist",
  agent: "Covert Ploy & Discerning Strike operative",
  bravo: "Moxie, dodge-pool & Whim swashbuckler",
  conduit: "Quasi-casting Font & Wonder operative",
  dissident: "Dual-polarity Strife & Nuance champion",
  dragoon: "Draconic bond & Legendary Drake champion",
  genius: "Flexible Training & Eureka operative",
  kingking: "Royal court & Kingdom-ruling prestige class",
  mastermind: "Conspiracy, schemes & Mastermind Trick operative",
  mountebank: "Veiled magic, trickery & social champion",
  necros: "Undead Fleshcraft & Corpse Puppet champion",
  raveler: "Akashic Ravel & weaving champion",
  reaper: "Monster-hunting Cult & Favored Prey champion",
  theorist: "Hypothesis Dice, Models & Postulates specialist",
  "aeronaut-captain": "Airship crew leadership prestige class",
  "ascendant-vanguard": "Paths of Ascension squadron prestige class",
  bokor: "Vancian & spherecasting hybrid prestige class",
  cyborg: "Personalized cyberware Tinker prestige class",
  "forest-lord": "Nature & Cryptwoods prestige class",
  "renowned-warrior": "Legacy & martial leadership prestige class",
  superintelligence: "Silvermind host-transfer Tinker prestige class",
  tempestarii: "Weather & airship-storm prestige class",
  "waking-sleeper": "Conditioned recall combat prestige class",
};

const SPHERE_SYSTEM_SUBTITLES: Array<[string, string]> = [
  ["power", "Magic sphere"],
  ["might", "Combat sphere"],
  ["guile", "Skill sphere"],
  ["champ", "Champion sphere"],
];

export function getSphereSubtitle(system?: string): string {
  const sysKey = (system || "").toLowerCase();
  return (
    SPHERE_SYSTEM_SUBTITLES.find(([key]) => sysKey.includes(key))?.[1] ??
    "Sphere"
  );
}
