/**
 * Pure scenario registry, assertion evaluators, and report formatter for the
 * deterministic CI flash & layout-shift invariant gate (`check-flash-invariants.mjs`).
 *
 * Every scenario uses CDP `Fetch.enable` resource hold-and-release barriers or
 * synchronous View Transition lifecycle hooks—never wall-clock sleeps or
 * bandwidth-jitter timing races.
 */

const DESKTOP_VIEWPORT = { width: 1440, height: 900, isMobile: false };
const MOBILE_VIEWPORT = { width: 390, height: 844, isMobile: true };

const SEEDED_RECENT_PAGES = [
  {
    path: "/power/alteration/",
    title: "Alteration",
    system: "power",
    cssKey: "power",
    kind: "sphere",
    pinned: true,
    visitedAt: 1700000006000,
  },
  {
    path: "/power/classes/shifter/",
    title: "Shifter",
    system: "power",
    cssKey: "power",
    kind: "class",
    pinned: false,
    visitedAt: 1700000005000,
  },
  {
    path: "/might/athletics/",
    title: "Athletics",
    system: "might",
    cssKey: "might",
    kind: "sphere",
    pinned: false,
    visitedAt: 1700000004000,
  },
  {
    path: "/power/destruction/",
    title: "Destruction",
    system: "power",
    cssKey: "power",
    kind: "sphere",
    pinned: false,
    visitedAt: 1700000003000,
  },
  {
    path: "/feats/",
    title: "Feats",
    kind: "hub",
    pinned: false,
    visitedAt: 1700000002000,
  },
  {
    path: "/guile/fencing/",
    title: "Fencing",
    system: "guile",
    cssKey: "guile",
    kind: "sphere",
    pinned: false,
    visitedAt: 1700000001000,
  },
];

const CUSTOM_DARK_THEME_PAYLOAD = {
  version: 1,
  name: "CI Custom Dark",
  polarity: "dark",
  tokens: {
    "--clr-bg": "#14161e",
    "--clr-surface": "#1c202b",
    "--clr-surface-2": "#252a38",
    "--clr-border": "#363e52",
    "--clr-control-border": "#48526b",
    "--clr-text": "#e7ebf5",
    "--clr-text-strong": "#f7f9ff",
    "--clr-muted": "#9aa6c2",
    "--clr-brand": "#e5b869",
    "--clr-active": "#5eb6ff",
    "--clr-cta": "#5eb6ff",
    "--clr-power": "#5eb6ff",
    "--clr-might": "#f28e50",
    "--clr-guile": "#c48aff",
    "--clr-champ": "#6fd47a",
    "--clr-tag-rules": "#7ac7c4",
  },
  heroLogoVars: {
    "--hero-p-bezel": "#00598a",
    "--hero-p-bezel-edge": "#4783ac",
    "--hero-p-disc-0": "#007bc4",
    "--hero-p-disc-65": "#006eb1",
    "--hero-p-disc-100": "#005082",
    "--hero-p-glow-ring": "#8cd2ff",
    "--hero-p-inner-wash": "#0072b9",
    "--hero-p-ring-0": "#008eda",
    "--hero-p-ring-50": "#61c3ff",
    "--hero-p-ring-100": "#bde5ff",
    "--hero-p-orb": "#55c2ff",
    "--hero-m-disc-65": "#a05421",
    "--hero-g-disc-65": "#613689",
    "--hero-c-disc-65": "#57845a",
  },
};

const JS_BARRIER_PATTERNS = [
  "*/_astro/*.js*",
  "*recent-jump-strip*.css*",
  "*theme-picker-modal*.css*",
];
const FONT_BARRIER_PATTERNS = ["*.woff2*"];
const IMAGE_BARRIER_PATTERNS = ["*.webp*", "*.png*"];

/** @type {readonly object[]} */
export const FLASH_BARRIER_SCENARIOS = [
  {
    id: "home-js-fresh-desktop",
    route: "/",
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "light",
    barrier: "js",
    patterns: JS_BARRIER_PATTERNS,
    landmarks: [".hero-section", ".section-group-header", ".home-ref-grid"],
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
    maxPixelDiffPct: 0,
  },
  {
    id: "home-js-returning-recent-mobile",
    route: "/",
    viewport: MOBILE_VIEWPORT,
    colorScheme: "light",
    barrier: "js",
    patterns: JS_BARRIER_PATTERNS,
    localStorage: {
      "spheres-wiki-recent-pages": JSON.stringify(SEEDED_RECENT_PAGES),
    },
    landmarks: [".hero-section", ".section-group-header", ".home-ref-grid"],
    waitSelectors: ["#hero-recent-jump.is-visible"],
    expectRecentVisibleAfter: true,
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
  },
  {
    id: "home-js-returning-dark-prefs-desktop",
    route: "/",
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "light",
    barrier: "js",
    patterns: JS_BARRIER_PATTERNS,
    localStorage: {
      "spheres-wiki-theme": "dark-night",
      "spheres-wiki-recent-pages": JSON.stringify(SEEDED_RECENT_PAGES),
      "pref:hidden-publishers": JSON.stringify([
        "diamond-recreational-studios",
        "lost-spheres-publishing",
      ]),
      "pref:show-april-fools": "false",
      "pref:show-unverified-imports": "true",
    },
    landmarks: [
      ".hero-section",
      ".section-group-header",
      ".home-ref-grid",
      ".home-split",
      ".home-store",
    ],
    waitSelectors: ["#hero-recent-jump.is-visible"],
    checkFilteredTokens: [
      "pub:diamond-recreational-studios",
      "pub:lost-spheres-publishing",
      "april-fools",
    ],
    expectDarkSphereCount: 1,
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
  },
  {
    id: "home-js-custom-dark-desktop",
    route: "/",
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "light",
    barrier: "js",
    patterns: JS_BARRIER_PATTERNS,
    localStorage: {
      "spheres-wiki-theme": "custom",
      "spheres-wiki-custom-theme": JSON.stringify(CUSTOM_DARK_THEME_PAYLOAD),
    },
    landmarks: [".hero-section", ".section-group-header", ".home-ref-grid"],
    checkHeroVar: "--hero-p-disc-65",
    expectedHeroVarValue: "#006eb1",
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
  },
  {
    id: "home-fonts-mobile",
    route: "/",
    viewport: MOBILE_VIEWPORT,
    colorScheme: "light",
    barrier: "fonts",
    patterns: FONT_BARRIER_PATTERNS,
    landmarks: [".hero-section", ".section-group-header", ".home-ref-grid"],
    checkSingleLineSelectors: [".section-group-label"],
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0.002,
  },
  {
    id: "home-fonts-desktop",
    route: "/",
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "light",
    barrier: "fonts",
    patterns: FONT_BARRIER_PATTERNS,
    landmarks: [".hero-section", ".section-group-header", ".home-ref-grid"],
    checkSingleLineSelectors: [".section-group-label"],
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0.002,
  },
  {
    id: "home-images-desktop",
    route: "/",
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "light",
    barrier: "images",
    patterns: IMAGE_BARRIER_PATTERNS,
    landmarks: [".hero-section", ".section-group-header", ".home-ref-grid"],
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
  },
  {
    id: "power-js-returning-prefs-desktop",
    route: "/power/",
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "light",
    barrier: "js",
    patterns: JS_BARRIER_PATTERNS,
    localStorage: {
      "spheres-wiki-theme": "dark-night",
      "pref:hidden-publishers": JSON.stringify([
        "diamond-recreational-studios",
        "lost-spheres-publishing",
      ]),
      "pref:show-april-fools": "false",
    },
    landmarks: [".system-collage-banner", ".sphere-grid"],
    checkFilteredTokens: [
      "pub:diamond-recreational-studios",
      "pub:lost-spheres-publishing",
      "april-fools",
    ],
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
  },
  {
    id: "alteration-js-compact-desktop",
    route: "/power/alteration/",
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "light",
    barrier: "js",
    patterns: JS_BARRIER_PATTERNS,
    localStorage: {
      "pref:sphere-card-view": "compact",
    },
    landmarks: [".sphere-overview", ".sphere-overview .entry-description"],
    waitSelectors: ['[data-sphere-ready="true"]'],
    expectCompactPreviewVisiblePreJs: true,
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
  },
  {
    id: "alteration-js-compact-cookie-only-mobile",
    route: "/power/alteration/",
    viewport: MOBILE_VIEWPORT,
    colorScheme: "light",
    barrier: "js",
    patterns: JS_BARRIER_PATTERNS,
    cookies: [
      { name: "sw_ui", value: encodeURIComponent('{"cardView":"compact"}') },
    ],
    landmarks: [".sphere-overview", ".sphere-overview .entry-description"],
    waitSelectors: ['[data-sphere-ready="true"]'],
    expectCompactPreviewVisiblePreJs: true,
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
  },
  {
    id: "alteration-hash-legacy-scroll-no-blackout",
    route: "/power/alteration/#size-change",
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "dark",
    barrier: "js",
    patterns: JS_BARRIER_PATTERNS,
    sessionStorage: {
      "scroll-y:/power/alteration/": "900",
    },
    landmarks: ["#size-change"],
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
  },
  {
    id: "search-js-returning-recent-desktop",
    route: "/search/",
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "light",
    barrier: "js",
    patterns: JS_BARRIER_PATTERNS,
    localStorage: {
      "spheres-wiki-recent-pages": JSON.stringify(SEEDED_RECENT_PAGES),
    },
    landmarks: [".sp-status-row", "#sp-results"],
    waitSelectors: ["#search-recent-jump.is-visible"],
    expectRecentVisibleAfter: true,
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
  },
  {
    id: "search-js-returning-recent-mobile",
    route: "/search/",
    viewport: MOBILE_VIEWPORT,
    colorScheme: "light",
    barrier: "js",
    patterns: JS_BARRIER_PATTERNS,
    localStorage: {
      "spheres-wiki-recent-pages": JSON.stringify(SEEDED_RECENT_PAGES),
    },
    landmarks: [".sp-status-row", "#sp-results"],
    waitSelectors: ["#search-recent-jump.is-visible"],
    expectRecentVisibleAfter: true,
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
  },
  {
    id: "traditions-hash-tab-no-wrong-flash",
    route: "/power/casting-traditions/#general-drawbacks",
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "light",
    barrier: "js",
    patterns: JS_BARRIER_PATTERNS,
    landmarks: [".article-header"],
    waitSelectors: ['[data-tabs-ready="true"]'],
    expectInitialTabHiddenPreJs: true,
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
  },
  {
    id: "store-images-desktop",
    route: "/store/",
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "light",
    barrier: "images",
    patterns: IMAGE_BARRIER_PATTERNS,
    landmarks: [".home-store-core-row", ".store-arrivals"],
    maxRectDeltaPx: 1,
    maxUnfilteredCls: 0,
  },
];

export const FLASH_VT_SCENARIOS = [
  {
    id: "vt-cold-entry-power-to-home-mobile",
    startRoute: "/power/",
    hops: [{ to: "/" }],
    viewport: MOBILE_VIEWPORT,
    colorScheme: "light",
    localStorage: {
      "spheres-wiki-recent-pages": JSON.stringify(SEEDED_RECENT_PAGES),
    },
    expectRecentVisibleAtSwap: true,
    maxSwapToSettleDeltaPx: 1,
    maxPostSwapCls: 0,
  },
  {
    id: "vt-cold-entry-power-to-home-slow-prepare-mobile",
    startRoute: "/power/",
    hops: [{ to: "/" }],
    viewport: MOBILE_VIEWPORT,
    colorScheme: "light",
    localStorage: {
      "spheres-wiki-recent-pages": JSON.stringify(SEEDED_RECENT_PAGES),
    },
    delayPattern: "*recentJumpStrip*",
    delayMs: 260,
    maxSwapToSettleDeltaPx: 1,
    maxPostSwapCls: 0,
  },
  {
    id: "vt-returning-dark-prefs-and-detail-desktop",
    startRoute: "/power/",
    hops: [
      { to: "/", expectHeaderSearchHiddenAtSwap: true },
      { to: "/power/alteration/" },
      { to: "/power/alteration/size-change/" },
      { to: "/power/classes/shifter/" },
    ],
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "light",
    localStorage: {
      "spheres-wiki-theme": "dark-night",
      "spheres-wiki-recent-pages": JSON.stringify(SEEDED_RECENT_PAGES),
      "pref:hidden-publishers": JSON.stringify([
        "diamond-recreational-studios",
        "lost-spheres-publishing",
      ]),
      "pref:show-april-fools": "false",
      "pref:sphere-card-view": "compact",
    },
    expectDarkBg: true,
    maxSwapToSettleDeltaPx: 1,
    maxPostSwapCls: 0,
  },
  {
    id: "vt-dark-hash-home-to-contact",
    startRoute: "/",
    hops: [{ to: "/contact/#drs-discord" }],
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "dark",
    expectDarkBg: true,
    maxSwapToSettleDeltaPx: 1,
    maxPostSwapCls: 0,
  },
  {
    id: "vt-back-forward-scrolled-alteration",
    startRoute: "/power/alteration/",
    scrollBeforeHopY: 900,
    hops: [{ to: "/feats/" }, { action: "back" }],
    viewport: DESKTOP_VIEWPORT,
    colorScheme: "light",
    maxSwapToSettleDeltaPx: 1,
    maxPostSwapCls: 0,
  },
];

export const FLASH_EAGER_IMAGE_ROUTES = [
  { id: "eager-home-desktop", route: "/", viewport: DESKTOP_VIEWPORT },
  { id: "eager-power-desktop", route: "/power/", viewport: DESKTOP_VIEWPORT },
  { id: "eager-store-desktop", route: "/store/", viewport: DESKTOP_VIEWPORT },
  {
    id: "eager-alteration-desktop",
    route: "/power/alteration/",
    viewport: DESKTOP_VIEWPORT,
  },
  {
    id: "eager-detail-desktop",
    route: "/power/alteration/size-change/",
    viewport: DESKTOP_VIEWPORT,
  },
];

function pushFailure(failures, id, check, message, actual, limit) {
  failures.push({ id, check, message, actual, limit });
}

function checkLandmarkDeltas(failures, scenario, stateA, stateB) {
  const limit = scenario.maxRectDeltaPx ?? 1;
  for (const selector of scenario.landmarks ?? []) {
    const a = stateA.landmarks?.[selector];
    const b = stateB.landmarks?.[selector];
    if (!a || !b) continue;
    const dy = Math.abs(b.top - a.top);
    const dx = Math.abs(b.left - a.left);
    if (dy > limit || dx > limit) {
      pushFailure(
        failures,
        scenario.id,
        `landmark:${selector}`,
        `${scenario.id}: ${selector} moved (dx=${dx.toFixed(1)}px, dy=${dy.toFixed(1)}px > ${limit}px)`,
        { dx, dy },
        limit,
      );
    }
  }
}

function checkVisibilityRules(failures, scenario, stateA) {
  if (
    scenario.checkFilteredTokens?.length &&
    (stateA.visibleFilteredCount ?? 0) > 0
  ) {
    pushFailure(
      failures,
      scenario.id,
      "preJsFilteredVisibility",
      `${scenario.id}: ${stateA.visibleFilteredCount} filtered entries painted visible pre-JS`,
      stateA.visibleFilteredCount,
      0,
    );
  }
  if (
    typeof scenario.expectDarkSphereCount === "number" &&
    stateA.visibleDarkSphereCount !== scenario.expectDarkSphereCount
  ) {
    pushFailure(
      failures,
      scenario.id,
      "darkSphereCount",
      `${scenario.id}: expected ${scenario.expectDarkSphereCount} Dark sphere link pre-JS, got ${stateA.visibleDarkSphereCount}`,
      stateA.visibleDarkSphereCount,
      scenario.expectDarkSphereCount,
    );
  }
  if (
    scenario.expectCompactPreviewVisiblePreJs &&
    stateA.firstPreviewDisplay === "none"
  ) {
    pushFailure(
      failures,
      scenario.id,
      "compactPreviewPreJs",
      `${scenario.id}: compact .entry-card-preview was display:none before JS hydration`,
      stateA.firstPreviewDisplay,
      "!= none",
    );
  }
  if (
    scenario.expectInitialTabHiddenPreJs &&
    stateA.activeTabPanelVisible === true
  ) {
    pushFailure(
      failures,
      scenario.id,
      "hashTabInitialHidden",
      `${scenario.id}: default tab panel painted visible before hash tab activation`,
      true,
      false,
    );
  }
}

function checkHeroAndRecentRules(failures, scenario, stateA, stateB) {
  if (
    scenario.checkHeroVar &&
    stateA.heroVarValue !== scenario.expectedHeroVarValue
  ) {
    pushFailure(
      failures,
      scenario.id,
      "customHeroVarPreJs",
      `${scenario.id}: ${scenario.checkHeroVar} was "${stateA.heroVarValue}" pre-JS (expected "${scenario.expectedHeroVarValue}")`,
      stateA.heroVarValue,
      scenario.expectedHeroVarValue,
    );
  }
  if (scenario.checkHeroVar && stateA.heroVarValue !== stateB.heroVarValue) {
    pushFailure(
      failures,
      scenario.id,
      "customHeroVarStable",
      `${scenario.id}: ${scenario.checkHeroVar} changed "${stateA.heroVarValue}" -> "${stateB.heroVarValue}"`,
      { before: stateA.heroVarValue, after: stateB.heroVarValue },
      "equal",
    );
  }
  if (scenario.expectRecentVisibleAfter && stateB.recentStripOpacity !== "1") {
    pushFailure(
      failures,
      scenario.id,
      "recentStripVisibleAfter",
      `${scenario.id}: recent strip opacity after hydration was "${stateB.recentStripOpacity}"`,
      stateB.recentStripOpacity,
      "1",
    );
  }
}

function checkLineCountRules(failures, scenario, stateA, stateB) {
  for (const sel of scenario.checkSingleLineSelectors ?? []) {
    const aLines = stateA.lineCounts?.[sel] ?? 0;
    const bLines = stateB.lineCounts?.[sel] ?? 0;
    if (aLines !== bLines || aLines !== 1) {
      pushFailure(
        failures,
        scenario.id,
        `lineCount:${sel}`,
        `${scenario.id}: ${sel} line count changed ${aLines} -> ${bLines} (expected 1 -> 1)`,
        { before: aLines, after: bLines },
        1,
      );
    }
  }
}

function checkBarrierSpecificRules(failures, scenario, result) {
  const { stateA, stateB } = result;
  checkVisibilityRules(failures, scenario, stateA);
  checkHeroAndRecentRules(failures, scenario, stateA, stateB);
  checkLineCountRules(failures, scenario, stateA, stateB);
}

/**
 * Evaluate one CDP resource-barrier measurement against its scenario assertions.
 *
 * @public
 */
export function evaluateBarrierResult(scenario, result) {
  const failures = [];
  const { stateA, stateB } = result;
  if (stateA.rootOpacity !== "1") {
    pushFailure(
      failures,
      scenario.id,
      "rootOpacity",
      `${scenario.id}: root opacity was "${stateA.rootOpacity}" pre-JS (blackout flash)`,
      stateA.rootOpacity,
      "1",
    );
  }
  const clsLimit = scenario.maxUnfilteredCls ?? 0;
  if ((result.unfilteredCls ?? 0) > clsLimit) {
    const srcNote = (result.shiftEntries ?? [])
      .slice(0, 2)
      .map((e) => `[${(e.sources ?? []).join(", ")}]`)
      .join(" ");
    pushFailure(
      failures,
      scenario.id,
      "unfilteredCls",
      `${scenario.id}: unfiltered CLS ${result.unfilteredCls.toFixed(6)} exceeds ${clsLimit}${srcNote ? ` ${srcNote}` : ""}`,
      result.unfilteredCls,
      clsLimit,
    );
  }
  if (
    typeof scenario.maxPixelDiffPct === "number" &&
    typeof result.pixelDiffPct === "number" &&
    result.pixelDiffPct > scenario.maxPixelDiffPct
  ) {
    pushFailure(
      failures,
      scenario.id,
      "pixelDiffPct",
      `${scenario.id}: pixel diff ${result.pixelDiffPct.toFixed(4)}% exceeds ${scenario.maxPixelDiffPct}%`,
      result.pixelDiffPct,
      scenario.maxPixelDiffPct,
    );
  }
  if ((result.missingWaitSelectors?.length ?? 0) > 0) {
    pushFailure(
      failures,
      scenario.id,
      "missingWaitSelectors",
      `${scenario.id}: required post-hydration selector(s) never appeared: ${result.missingWaitSelectors.join(", ")}`,
      result.missingWaitSelectors,
      [],
    );
  }
  if ((result.consoleErrors ?? 0) > 0 || (result.pageErrors ?? 0) > 0) {
    pushFailure(
      failures,
      scenario.id,
      "runtimeErrors",
      `${scenario.id}: consoleErrors=${result.consoleErrors} pageErrors=${result.pageErrors}`,
      { consoleErrors: result.consoleErrors, pageErrors: result.pageErrors },
      0,
    );
  }
  checkLandmarkDeltas(failures, scenario, stateA, stateB);
  checkBarrierSpecificRules(failures, scenario, result);
  return failures;
}

/**
 * Evaluate one View Transition hop measurement.
 *
 * @public
 */
export function evaluateVtHopResult(scenario, hopResult) {
  const failures = [];
  const id = `${scenario.id} (${hopResult.label})`;
  if (hopResult.afterSwap.rootOpacity !== "1") {
    pushFailure(
      failures,
      id,
      "swapRootOpacity",
      `${id}: html opacity at astro:after-swap was "${hopResult.afterSwap.rootOpacity}"`,
      hopResult.afterSwap.rootOpacity,
      "1",
    );
  }
  if (hopResult.plusLighterAnimations > 0) {
    pushFailure(
      failures,
      id,
      "plusLighterBlend",
      `${id}: found ${hopResult.plusLighterAnimations} ::view-transition animation(s) using plus-lighter`,
      hopResult.plusLighterAnimations,
      0,
    );
  }
  if (hopResult.namedTransitionPseudoCount > 0) {
    pushFailure(
      failures,
      id,
      "namedTransitionPseudos",
      `${id}: found ${hopResult.namedTransitionPseudoCount} unexpected named ::view-transition pseudo-element(s): ${hopResult.namedTransitionNames.join(", ")}`,
      hopResult.namedTransitionNames,
      0,
    );
  }
  if (hopResult.afterSwap.incompleteViewportImages > 0) {
    pushFailure(
      failures,
      id,
      "incompleteViewportImages",
      `${id}: ${hopResult.afterSwap.incompleteViewportImages} viewport eager image(s) incomplete at astro:after-swap`,
      hopResult.afterSwap.incompleteViewportImages,
      0,
    );
  }
  const clsLimit = scenario.maxPostSwapCls ?? 0;
  if ((hopResult.postSwapCls ?? 0) > clsLimit) {
    pushFailure(
      failures,
      id,
      "postSwapCls",
      `${id}: post-swap unfiltered CLS ${hopResult.postSwapCls.toFixed(6)} exceeds ${clsLimit}`,
      hopResult.postSwapCls,
      clsLimit,
    );
  }
  const rectLimit = scenario.maxSwapToSettleDeltaPx ?? 1;
  if ((hopResult.maxLandmarkDeltaPx ?? 0) > rectLimit) {
    pushFailure(
      failures,
      id,
      "swapToSettleRect",
      `${id}: landmark shifted ${hopResult.maxLandmarkDeltaPx.toFixed(1)}px between astro:after-swap and settled page-load`,
      hopResult.maxLandmarkDeltaPx,
      rectLimit,
    );
  }
  if (scenario.expectDarkBg && hopResult.afterSwap.bodyLuminance > 100) {
    pushFailure(
      failures,
      id,
      "darkBgPolarity",
      `${id}: dark-mode body luminance at astro:after-swap was ${hopResult.afterSwap.bodyLuminance.toFixed(1)} (> 100)`,
      hopResult.afterSwap.bodyLuminance,
      "<= 100",
    );
  }
  if (
    hopResult.expectHeaderSearchHiddenAtSwap &&
    hopResult.afterSwap.headerSearchOpacity !== "0"
  ) {
    pushFailure(
      failures,
      id,
      "headerSearchFadeLeak",
      `${id}: .header-search-anchor opacity at astro:after-swap was "${hopResult.afterSwap.headerSearchOpacity}" (expected "0")`,
      hopResult.afterSwap.headerSearchOpacity,
      "0",
    );
  }
  if (
    scenario.expectRecentVisibleAtSwap &&
    hopResult.to === "/" &&
    hopResult.afterSwap.recentStripOpacity !== "1"
  ) {
    pushFailure(
      failures,
      id,
      "recentStripVisibleAtSwap",
      `${id}: #hero-recent-jump opacity at astro:after-swap was "${hopResult.afterSwap.recentStripOpacity}" (expected "1")`,
      hopResult.afterSwap.recentStripOpacity,
      "1",
    );
  }
  return failures;
}

/**
 * Evaluate above-the-fold eager image checks on cold loads and VT hops.
 *
 * @public
 */
export function evaluateEagerImageResult(entry) {
  const failures = [];
  if ((entry.lazyViewportImages?.length ?? 0) > 0) {
    pushFailure(
      failures,
      entry.id,
      "lazyViewportImages",
      `${entry.id}: ${entry.lazyViewportImages.length} above-the-fold image(s) use loading="lazy": ${entry.lazyViewportImages.join(", ")}`,
      entry.lazyViewportImages,
      0,
    );
  }
  if ((entry.asyncViewportImages?.length ?? 0) > 0) {
    pushFailure(
      failures,
      entry.id,
      "asyncViewportImages",
      `${entry.id}: ${entry.asyncViewportImages.length} above-the-fold image(s) use decoding="async": ${entry.asyncViewportImages.join(", ")}`,
      entry.asyncViewportImages,
      0,
    );
  }
  if ((entry.postSwapImageFetches?.length ?? 0) > 0) {
    pushFailure(
      failures,
      entry.id,
      "postSwapImageFetches",
      `${entry.id}: ${entry.postSwapImageFetches.length} above-the-fold image(s) fetched after astro:before-swap: ${entry.postSwapImageFetches.join(", ")}`,
      entry.postSwapImageFetches,
      0,
    );
  }
  return failures;
}

/**
 * Aggregate all three deterministic flash gates into a single pass/fail report.
 *
 * @public
 */
export function evaluateFlashAudit({
  barrierResults = [],
  vtResults = [],
  eagerResults = [],
}) {
  const failures = [];
  for (const { scenario, result } of barrierResults) {
    failures.push(...evaluateBarrierResult(scenario, result));
  }
  for (const { scenario, hopResults } of vtResults) {
    for (const hopResult of hopResults) {
      failures.push(...evaluateVtHopResult(scenario, hopResult));
    }
  }
  for (const entry of eagerResults) {
    failures.push(...evaluateEagerImageResult(entry));
  }
  return {
    passed: failures.length === 0,
    totalChecks:
      barrierResults.length +
      vtResults.reduce((acc, item) => acc + item.hopResults.length, 0) +
      eagerResults.length,
    failures,
  };
}

/**
 * Format a compact Markdown summary of deterministic flash invariant results.
 *
 * @public
 */
export function formatFlashAuditMarkdown({
  barrierResults = [],
  vtResults = [],
  eagerResults = [],
  evaluation,
}) {
  const lines = [
    `## Deterministic Flash Invariant Gate — ${evaluation.passed ? "PASS" : "FAIL"}`,
    "",
    `- Scenarios checked: \`${evaluation.totalChecks}\` · Failures: \`${evaluation.failures.length}\``,
    "",
    "### Gate 1: CDP Resource Hold/Release Barriers",
    "| Scenario | Barrier | Root Opacity | Unfiltered CLS | Max Rect Δ | Pixel Diff |",
    "|---|---|---:|---:|---:|---:|",
  ];
  for (const { scenario, result } of barrierResults) {
    const px =
      typeof result.pixelDiffPct === "number"
        ? `${result.pixelDiffPct.toFixed(3)}%`
        : "—";
    lines.push(
      `| \`${scenario.id}\` | \`${scenario.barrier}\` | \`${result.stateA.rootOpacity}\` | ${result.unfilteredCls.toFixed(6)} | ${result.maxLandmarkDeltaPx.toFixed(1)}px | ${px} |`,
    );
  }
  lines.push(
    "",
    "### Gate 2: Synchronous View Transition Lifecycle & Blend Contracts",
    "| Scenario | Hop | Swap Opacity | `plus-lighter` | Named Pseudos | Post-Swap CLS | Swap→Settle Δ |",
    "|---|---|---:|---:|---:|---:|---:|",
  );
  for (const { scenario, hopResults } of vtResults) {
    for (const hop of hopResults) {
      lines.push(
        `| \`${scenario.id}\` | \`${hop.label}\` | \`${hop.afterSwap.rootOpacity}\` | ${hop.plusLighterAnimations} | ${hop.namedTransitionPseudoCount} | ${hop.postSwapCls.toFixed(6)} | ${hop.maxLandmarkDeltaPx.toFixed(1)}px |`,
      );
    }
  }
  lines.push(
    "",
    "### Gate 3: Above-the-Fold Eager Image & `srcset` Preload",
    "| Check | Lazy Viewport Imgs | Async Viewport Imgs | Post-Swap Fetches |",
    "|---|---:|---:|---:|",
  );
  for (const entry of eagerResults) {
    lines.push(
      `| \`${entry.id}\` | ${entry.lazyViewportImages?.length ?? 0} | ${entry.asyncViewportImages?.length ?? 0} | ${entry.postSwapImageFetches?.length ?? 0} |`,
    );
  }
  if (evaluation.failures.length > 0) {
    lines.push("", "### Failures");
    for (const f of evaluation.failures) {
      lines.push(`- \`${f.id}\` [${f.check}]: ${f.message}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}
