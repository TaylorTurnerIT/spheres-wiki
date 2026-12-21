import type { PowerEdition } from "@/spheres/types";

/** The same entry in another Power edition. */
export type EditionCounterpart = {
  edition: PowerEdition;
  label: string;
  /** Root-relative route; pass through `url()` before rendering. */
  href: string;
};

/** One pill of an edition switcher. The current edition has no `href`. */
type EditionOption = {
  edition: string;
  label: string;
  href?: string;
};

/** The page's own edition, and the other editions' pages that exist. */
export type EditionInfo = {
  currentEdition: PowerEdition;
  /** Other editions of this entry, in `SWITCHER_ORDER`. */
  counterparts: EditionCounterpart[];
  /** Pills for the editions that exist, current edition included. */
  options: EditionOption[];
  hasPolishedCounterpart: boolean;
};

/** A reading-mode notice: viewing one edition while another mode is active. */
type EditionMismatchNotice = {
  /** The reading preference that makes the notice show. */
  mode: PowerEdition;
  /** The page to switch to. */
  target: EditionCounterpart;
};

/** The pill order, fixed so every edition page shows the same layout. */
export const SWITCHER_ORDER: readonly PowerEdition[] = [
  "polished",
  "ultimate",
  "original",
];

export const EDITIONS: Record<
  PowerEdition,
  { name: string; label: string; coreBook?: string }
> = {
  polished: { name: "Diamond-Polished Spheres", label: "Polished" },
  ultimate: {
    name: "Ultimate Spheres of Power",
    label: "Ultimate",
    coreBook: "ultimate-spheres-of-power",
  },
  original: {
    name: "Original Spheres of Power",
    label: "Original",
    coreBook: "spheres-of-power",
  },
};

/** Display name and pill label of an edition. */
export function editionLabels(edition: PowerEdition): {
  name: string;
  label: string;
} {
  return EDITIONS[edition];
}

/**
 * Ordered switcher pills for a page and its counterparts. Only editions that
 * exist for the entry appear: the current edition plus each counterpart.
 */
export function counterpartOptions(
  current: PowerEdition,
  counterparts: readonly EditionCounterpart[],
): EditionOption[] {
  return SWITCHER_ORDER.flatMap((edition): EditionOption[] => {
    if (edition === current) {
      return [{ edition, label: EDITIONS[edition].label }];
    }
    const counterpart = counterparts.find((c) => c.edition === edition);
    return counterpart
      ? [{ edition, label: counterpart.label, href: counterpart.href }]
      : [];
  });
}

/** Build the edition data of one page from its counterparts. */
export function makeEditionInfo(
  currentEdition: PowerEdition,
  counterparts: EditionCounterpart[],
): EditionInfo {
  const ordered = SWITCHER_ORDER.flatMap((edition) =>
    counterparts.filter((c) => c.edition === edition),
  );
  return {
    currentEdition,
    counterparts: ordered,
    options: counterpartOptions(currentEdition, ordered),
    hasPolishedCounterpart: ordered.some((c) => c.edition === "polished"),
  };
}

/**
 * The notices an edition page offers, one per reading mode that differs from
 * the page. A mode offers its own edition when a counterpart exists. Polished
 * mode on an Original page falls back to Ultimate. Polished mode on an
 * Ultimate page offers a notice only when a Polished rework exists, so
 * unchanged Ultimate pages stay quiet in the default mode.
 */
export function editionMismatchNotices(
  info: EditionInfo,
): EditionMismatchNotice[] {
  const find = (edition: PowerEdition) =>
    info.counterparts.find((c) => c.edition === edition);
  return SWITCHER_ORDER.flatMap((mode) => {
    if (mode === info.currentEdition) return [];
    const polishedFromOriginal =
      mode === "polished" && info.currentEdition === "original";
    const target = polishedFromOriginal
      ? (find("polished") ?? find("ultimate"))
      : find(mode);
    return target ? [{ mode, target }] : [];
  });
}

/** Whether a page needs edition UI: a switcher, or the Polished callout. */
export function hasEditionUi(info: EditionInfo | undefined): boolean {
  return (
    info !== undefined &&
    (info.counterparts.length > 0 || info.currentEdition === "polished")
  );
}
