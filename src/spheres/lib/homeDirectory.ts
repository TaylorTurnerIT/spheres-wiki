/**
 * Home page directory model: the column-4 Indexes card, the Wiki & Community
 * card, and the Rules & Articles topic entry points into `/pages/`.
 */

import { systemCssKey } from "@spheres-wiki/core/lib/systems";
import { SYSTEMS } from "@/config/site";
import { buildPagesIndex, type PageTopicId } from "@/spheres/lib/pagesIndex";

export type HomeLinkIcon =
  | "archetypes"
  | "feats"
  | "magic-items"
  | "tags"
  | "prestige"
  | "community"
  | "preferences"
  | "contact"
  | "about"
  | "changes"
  | "search";

interface HomeLink {
  label: string;
  description: string;
  href: string;
  icon: HomeLinkIcon;
}

export interface HomeLinkBox {
  title: string;
  links: HomeLink[];
  cta: HomeLink;
}

/** Cross-system indexes stacked under Champions in Quick Reference column 4. */
export const HOME_INDEX_BOX: HomeLinkBox = {
  title: "Indexes",
  links: [
    {
      label: "Archetypes",
      description: "PF1e crossover archetypes",
      href: "/archetypes/",
      icon: "archetypes",
    },
    {
      label: "Feats",
      description: "Every feat, every system",
      href: "/feats/",
      icon: "feats",
    },
    {
      label: "Magic Items",
      description: "Enchanted gear & implements",
      href: "/magic-items/",
      icon: "magic-items",
    },
    {
      label: "Tags",
      description: "Browse all content tags",
      href: "/tags/",
      icon: "tags",
    },
    {
      label: "Prestige Classes",
      description: "Advanced classes by system",
      href: "/prestige-classes/",
      icon: "prestige",
    },
  ],
  cta: {
    label: "Full Search",
    description: "Filter by system, type & tag",
    href: "/search/",
    icon: "search",
  },
};

/** Site and community destinations beside the Rules & Articles card. */
export const HOME_WIKI_BOX: HomeLinkBox = {
  title: "Wiki & Community",
  links: [
    {
      label: "Community Resources",
      description: "Discords, forums & tools",
      href: "/community-resources/",
      icon: "community",
    },
    {
      label: "Content Preferences",
      description: "Filter books & publishers",
      href: "/preferences/",
      icon: "preferences",
    },
    {
      label: "Contact",
      description: "Report errata or a broken page",
      href: "/contact/",
      icon: "contact",
    },
    {
      label: "About the Wiki",
      description: "Sources, licensing & goals",
      href: "/about/",
      icon: "about",
    },
  ],
  cta: {
    label: "Recent Changes",
    description: "What is new on the wiki",
    href: "/recent-changes/",
    icon: "changes",
  },
};

export const HOME_ALL_PAGES_HREF = "/pages/";

interface HomeTopicSystem {
  system: string;
  label: string;
  cssKey: string;
  href: string;
}

export interface HomeTopic {
  id: PageTopicId;
  label: string;
  href: string;
  systems: HomeTopicSystem[];
}

/**
 * Article topics present in `/pages/`, in `TOPIC_META` order, each with deep
 * links to its per-system group. Prestige classes are excluded: the Indexes
 * card links to `/prestige-classes/` directly.
 */
export function buildHomeTopics(
  maps: Parameters<typeof buildPagesIndex>[0],
): HomeTopic[] {
  const { sections, activeTopics } = buildPagesIndex(maps);
  const systemSections = sections.filter((section) => section.system !== null);

  return activeTopics
    .filter((topic) => topic.id !== "prestige-classes")
    .map((topic) => {
      const systems = systemSections
        .filter((section) => section.topics.some((t) => t.topicId === topic.id))
        .map((section) => {
          const system = section.system as string;
          return {
            system,
            label: SYSTEMS[system].shortLabel,
            cssKey: systemCssKey(system),
            href: `${HOME_ALL_PAGES_HREF}?system=${encodeURIComponent(system)}&category=${encodeURIComponent(topic.id)}`,
          };
        });
      return {
        id: topic.id,
        label: topic.label,
        href: systems[0]?.href ?? HOME_ALL_PAGES_HREF,
        systems,
      };
    });
}

/** Format a changelog `YYYY-MM-DD` date as "6 December 2026" (UTC, build-stable). */
export function formatChangelogDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
