import { hasOwnKey, ownGet } from "@spheres-wiki/core/lib/asyncState";
import { systemCssKey } from "@spheres-wiki/core/lib/systems";
import { isPrestigeClass } from "@spheres-wiki/pf1e/lib/classProgression";
import { SYSTEMS } from "@/config/site";
import { getCanonicalArticleHref } from "@/spheres/lib/articleRoutes";
import { isDisplayableSourceBook } from "@/spheres/lib/bookCuration";
import {
  classifyEntryProvenance,
  compactProvenance,
} from "@/spheres/lib/contentPreferences";
import { supersededByPolishedChecker } from "@/spheres/lib/editionCounterparts";
import type { ArticleEntry, BookMeta, ClassEntry } from "@/spheres/types";

type PageIndexKind = "article" | "prestige-class";

export type PageTopicId =
  | "getting-started"
  | "rules"
  | "wild-magic"
  | "equipment"
  | "class-options"
  | "bestiary"
  | "prestige-classes"
  | "example-builds"
  | "other";

export interface PageIndexEntry {
  id: string;
  name: string;
  system: string;
  cssKey: string;
  kind: PageIndexKind;
  topicId: PageTopicId;
  topicLabel: string;
  href: string;
  sourceBook: string;
  bookTitle: string;
  provenance?: string;
  searchText: string;
}

interface PageTopicGroup {
  topicId: PageTopicId;
  label: string;
  entries: PageIndexEntry[];
}

interface PageSystemSection {
  id: string;
  system: string | null;
  label: string;
  cssKey: string;
  topics: PageTopicGroup[];
}

export interface PagesIndexResult {
  entries: PageIndexEntry[];
  sections: PageSystemSection[];
  activeTopics: Array<{ id: PageTopicId; label: string }>;
}

const EXCLUDED_ARTICLE_IDS = new Set(["bb-code-profile-template"]);

const EXCLUDED_POWER_ARTICLE_IDS = new Set([
  "rules",
  "standard-traditions",
  "custom-traditions",
  "general-drawbacks",
  "sphere-drawbacks",
  "boons",
]);

export const TOPIC_META: ReadonlyArray<{ id: PageTopicId; label: string }> = [
  { id: "getting-started", label: "Getting Started & Traditions" },
  { id: "rules", label: "Rules & Subsystems" },
  { id: "wild-magic", label: "Wild Magic Tables" },
  { id: "equipment", label: "Equipment & Magic Items" },
  { id: "class-options", label: "Class Options, Feats & Companions" },
  { id: "bestiary", label: "Bestiary & Templates" },
  { id: "prestige-classes", label: "Prestige Classes" },
  { id: "example-builds", label: "Example Builds" },
  { id: "other", label: "Other Articles" },
];

const TOPIC_LABELS = new Map(
  TOPIC_META.map((topic) => [topic.id, topic.label]),
);

const TOPIC_RULES: ReadonlyArray<{
  topicId: PageTopicId;
  patterns: RegExp[];
}> = [
  {
    topicId: "example-builds",
    patterns: [
      /^(?:assassin-sample-character|the-(?:bear-caller|blaster|classic-mage|culinary-specialist|edgewitch|green-witch|ice-knight|macgyver|master-of-illusions|master-of-many-forms|master-thief|merry-rider|mind-mage|mountain|shy-librarian|sniper|unbreakable|veterinarian|walking-hill|wandering-sage|waterlord))$/,
    ],
  },
  {
    topicId: "wild-magic",
    patterns: [/^wild-magic/],
  },
  {
    topicId: "getting-started",
    patterns: [
      /^(?:using-|how-to-build-|about-|advanced-talents-explanation$|casting-traditions(?:-sop)?$|.*-traditions$|character-roles$|tricks-and-strategies$)/,
    ],
  },
  {
    topicId: "equipment",
    patterns: [
      /(?:^weapons(?:-part-\d+)?$|^armor$|^equipment$|gear$|items(?:-2)?$|^apparatuses$|^charms$|^compounds$|^implements$|^scrolls$|^wands$|^spell-engines$|^special-materials$|^stimulants$|^card-sleeves$|^wiki-weapons$|^practitioner-weapons$|^mastering-gizmos$|^summoning-orbs$)/,
    ],
  },
  {
    topicId: "bestiary",
    patterns: [
      /(?:bestiary|templates(?:-part-\d+)?$|^ai-and-mechanoids$|^silvermind$|^half-aberration$)/,
    ],
  },
  {
    topicId: "class-options",
    patterns: [
      /(?:fcbs$|class-features$|talents$|rage-powers$|^alchemist-|cleric-domains$|^ki-powers$|^magus-arcana$|^witch-hexes$|blade-skills$|masterpieces$|racial|traits$|associated-feats-skills$|stamina-uses-for-feats$|^aquatic$|^bestial$|^beast-of-omen$|^shadow-familiar$|companion|familiars|^warpriest-blessings$|skill-unlocks$)/,
    ],
  },
  {
    topicId: "rules",
    patterns: [
      /(?:rules|mythic|^the-eminent$|^spellcrafting$|^rituals$|^incantations$|^spellzones$|^inventioneering$|^tinker-packages$|^using-tinker-sphere$|^origins(?:-part-\d+)?$|^spheres-of-origin(?:-part-\d+)?$|^dominion$|^organizations$|^oaths$|^virtues$|^techniques$|^accrual$|^aristeia$|^strain$|^reliance$|^running-the-tech-sphere$|^tech-sphere-drones$|^tech-technological-options$|^tech$|^damage-types$|^card-casting-variants$|^recharge-sphere-magic$|^starfinder-conversion$|^developing-fantastic-nations$|^fallen-fey-setting-application$|^vehicles-as-mounts$|^beastmastery-and-taming|^martial-sphere-drawbacks$)/,
    ],
  },
];

/** Classify a live Spheres article into a deterministic index topic bucket. */
export function classifyArticleTopic(id: string, _name = ""): PageTopicId {
  for (const rule of TOPIC_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(id))) {
      return rule.topicId;
    }
  }
  return "other";
}

function isLiveSystem(system: string | undefined): system is string {
  return Boolean(system && hasOwnKey(SYSTEMS, system));
}

function isIncludedArticle(article: ArticleEntry): boolean {
  if (!isLiveSystem(article.system)) return false;
  if (EXCLUDED_ARTICLE_IDS.has(article.id)) return false;
  if (
    article.system === "power" &&
    EXCLUDED_POWER_ARTICLE_IDS.has(article.id)
  ) {
    return false;
  }
  return true;
}

function resolveBookTitle(
  sourceBook: string,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
): string {
  if (sourceBook.startsWith("__")) return "";
  const book = bookMetaMap.get(sourceBook);
  if (book && !isDisplayableSourceBook(book)) return "";
  return book?.title ?? sourceBook;
}

function buildSearchText(
  name: string,
  bookTitle: string,
  topicLabel: string,
  system: string,
  kind: PageIndexKind,
): string {
  const systemLabel = ownGet(SYSTEMS, system)?.label ?? system;
  const kindLabel = kind === "prestige-class" ? "prestige class" : "article";
  return [name, bookTitle, topicLabel, systemLabel, kind, kindLabel]
    .join(" ")
    .toLowerCase();
}

function toArticleIndexEntry(
  article: ArticleEntry,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  supersededByPolished: boolean,
): PageIndexEntry {
  const system = article.system as string;
  const topicId = classifyArticleTopic(article.id, article.name);
  const topicLabel = TOPIC_LABELS.get(topicId) ?? "Other Articles";
  const href =
    getCanonicalArticleHref(system, article.id) ??
    `/${system}/articles/${article.id}/`;
  const bookTitle = resolveBookTitle(article.sourceBook, bookMetaMap);
  const provenance = compactProvenance(
    classifyEntryProvenance(
      bookMetaMap.get(article.sourceBook),
      article.edition,
      system,
      { supersededByPolished },
    ),
  );

  return {
    id: article.id,
    name: article.name,
    system,
    cssKey: systemCssKey(system),
    kind: "article",
    topicId,
    topicLabel,
    href,
    sourceBook: article.sourceBook,
    bookTitle,
    ...(provenance ? { provenance } : {}),
    searchText: buildSearchText(
      article.name,
      bookTitle,
      topicLabel,
      system,
      "article",
    ),
  };
}

function toPrestigeIndexEntry(
  cls: ClassEntry,
  bookMetaMap: ReadonlyMap<string, BookMeta>,
  supersededByPolished: boolean,
): PageIndexEntry {
  const topicId: PageTopicId = "prestige-classes";
  const topicLabel = TOPIC_LABELS.get(topicId) ?? "Prestige Classes";
  const bookTitle = resolveBookTitle(cls.sourceBook, bookMetaMap);
  const provenance = compactProvenance(
    classifyEntryProvenance(
      bookMetaMap.get(cls.sourceBook),
      cls.edition,
      cls.system,
      { supersededByPolished },
    ),
  );

  return {
    id: cls.id,
    name: cls.name,
    system: cls.system,
    cssKey: systemCssKey(cls.system),
    kind: "prestige-class",
    topicId,
    topicLabel,
    href: `/${cls.system}/classes/${cls.id}/`,
    sourceBook: cls.sourceBook,
    bookTitle,
    ...(provenance ? { provenance } : {}),
    searchText: buildSearchText(
      cls.name,
      bookTitle,
      topicLabel,
      cls.system,
      "prestige-class",
    ),
  };
}

function groupEntriesByTopic(entries: PageIndexEntry[]): PageTopicGroup[] {
  const byTopic = new Map<PageTopicId, PageIndexEntry[]>();
  for (const entry of entries) {
    const bucket = byTopic.get(entry.topicId);
    if (bucket) bucket.push(entry);
    else byTopic.set(entry.topicId, [entry]);
  }

  return TOPIC_META.flatMap((topic) => {
    const groupEntries = byTopic.get(topic.id);
    if (!groupEntries || groupEntries.length === 0) return [];
    groupEntries.sort((a, b) => a.name.localeCompare(b.name));
    return [{ topicId: topic.id, label: topic.label, entries: groupEntries }];
  });
}

function buildSystemSection(
  system: string,
  articleEntries: PageIndexEntry[],
): PageSystemSection {
  const systemEntries = articleEntries.filter(
    (entry) => entry.system === system,
  );
  return {
    id: system,
    system,
    label: ownGet(SYSTEMS, system)?.label ?? system,
    cssKey: systemCssKey(system),
    topics: groupEntriesByTopic(systemEntries),
  };
}

function buildPrestigeSection(
  prestigeEntries: PageIndexEntry[],
): PageSystemSection {
  const sorted = [...prestigeEntries].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  return {
    id: "prestige-classes",
    system: null,
    label: "Prestige Classes",
    cssKey: "",
    topics:
      sorted.length > 0
        ? [
            {
              topicId: "prestige-classes",
              label: "Prestige Classes",
              entries: sorted,
            },
          ]
        : [],
  };
}

/** Build the grouped, sorted `/pages/` index model for live articles and prestige classes. */
export function buildPagesIndex(maps: {
  articleMap: ReadonlyMap<string, ArticleEntry>;
  classMap: ReadonlyMap<string, ClassEntry>;
  bookMetaMap: ReadonlyMap<string, BookMeta>;
}): PagesIndexResult {
  const articleSuperseded = supersededByPolishedChecker(
    maps.articleMap.values(),
    maps.bookMetaMap,
  );
  const classSuperseded = supersededByPolishedChecker(
    maps.classMap.values(),
    maps.bookMetaMap,
  );
  const articleEntries = [...maps.articleMap.values()]
    .filter(isIncludedArticle)
    .map((article) =>
      toArticleIndexEntry(
        article,
        maps.bookMetaMap,
        articleSuperseded(article),
      ),
    );

  const prestigeEntries = [...maps.classMap.values()]
    .filter((cls) => isLiveSystem(cls.system) && isPrestigeClass(cls))
    .map((cls) =>
      toPrestigeIndexEntry(cls, maps.bookMetaMap, classSuperseded(cls)),
    );

  const entries = [...articleEntries, ...prestigeEntries].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  const sections = [
    ...Object.keys(SYSTEMS).map((system) =>
      buildSystemSection(system, articleEntries),
    ),
    buildPrestigeSection(prestigeEntries),
  ];

  const presentTopics = new Set(entries.map((entry) => entry.topicId));
  const activeTopics = TOPIC_META.filter((topic) =>
    presentTopics.has(topic.id),
  );

  return {
    entries,
    sections,
    activeTopics,
  };
}
