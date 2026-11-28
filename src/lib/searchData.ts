// src/lib/searchData.ts
// Metadata dictionary and helpers for the header search bar and quick-search panel.

const SPHERE_TALENT_COUNTS: Record<string, number> = {
  alchemy: 92,
  alteration: 67,
  artifice: 74,
  athletics: 89,
  barrage: 28,
  barroom: 60,
  bear: 28,
  beastmastery: 52,
  berserker: 45,
  blood: 50,
  bluster: 53,
  "body-control": 58,
  boxing: 41,
  brute: 45,
  communication: 63,
  conjuration: 98,
  creation: 57,
  dark: 71,
  death: 72,
  destruction: 99,
  divination: 71,
  "dual-wielding": 38,
  duelist: 50,
  enhancement: 51,
  equipment: 135,
  faction: 48,
  "fallen-fey": 65,
  fate: 93,
  fencing: 45,
  gladiator: 70,
  guardian: 43,
  herbalism: 56,
  illusion: 53,
  infiltration: 43,
  investigation: 44,
  lancer: 28,
  leadership: 49,
  life: 53,
  light: 62,
  mana: 86,
  mind: 66,
  nature: 62,
  navigation: 63,
  occultism: 38,
  "open-hand": 45,
  performance: 70,
  protection: 96,
  scoundrel: 49,
  scout: 42,
  shield: 23,
  sniper: 32,
  spellhacking: 61,
  study: 41,
  subterfuge: 48,
  survivalism: 68,
  technomancy: 34,
  telekinesis: 48,
  time: 49,
  tinker: 60,
  trap: 54,
  veilweaving: 42,
  vocation: 134,
  war: 99,
  warleader: 56,
  warp: 68,
  weather: 86,
  wrestling: 46,
};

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

export function getSphereTalentCount(
  sphereSlugOrName: string,
): number | undefined {
  const slug = sphereSlugOrName.toLowerCase().replace(/[\s_]+/g, "-");
  return SPHERE_TALENT_COUNTS[slug];
}

// fallow-ignore-next-line complexity
export function getSphereSubtitle(
  system?: string,
  talentCount?: number,
): string {
  const sysKey = (system || "").toLowerCase();
  let sphereLabel = "Sphere";
  if (sysKey.includes("power")) sphereLabel = "Magic sphere";
  else if (sysKey.includes("might")) sphereLabel = "Combat sphere";
  else if (sysKey.includes("guile")) sphereLabel = "Skill sphere";
  else if (sysKey.includes("champ")) sphereLabel = "Champion sphere";

  if (talentCount !== undefined && talentCount > 0) {
    return `${sphereLabel} · ${talentCount} talents`;
  }
  return sphereLabel;
}
